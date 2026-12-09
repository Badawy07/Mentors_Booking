import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { app } from '../src/app.js';
import { cairoMidnight, db, quote, today } from '../src/core.js';
import { captureDevelopmentDeliveries } from '../src/modules/operations.js';
import { purgeStaleIdentityDocuments } from '../src/modules/verification.js';
import { expire, sendBookingReminders } from '../src/modules/booking.js';
import { hashPassword } from '../src/modules/auth.js';

const password=randomUUID();
const owner=request.agent(app), customer=request.agent(app), admin=request.agent(app);
const accounts=[
  {agent:owner,role:'OWNER',email:`booking-owner-${randomUUID()}@mentors.test`},
  {agent:customer,role:'CUSTOMER',email:`booking-customer-${randomUUID()}@mentors.test`},
  {agent:admin,role:'ADMIN',email:`booking-admin-${randomUUID()}@mentors.test`},
] as const;
let accountIds:string[]=[];
const propertyIds:string[]=[];
const destinationIds:string[]=[];
const day=(offset:number)=>new Date(Date.now()+86400000*offset).toISOString().slice(0,10);
const requestStay=(propertyId:string,checkIn=day(30),checkOut=day(33),requestKey=randomUUID())=>({propertyId,checkIn,checkOut,requestKey,guests:2});
const action=(agent:typeof owner,id:string,operation:string)=>agent.post('/api/bookings/'+id+'/action').send({action:operation});
async function listing(image?:string,compoundId='north-coast-1') {
  const result=await owner.post('/api/owner/properties').send({
    name:'Integration Beach House',nameAr:'بيت شاطئي للاختبار',description:'Coastal property for integration testing.',
    descriptionAr:'عقار ساحلي لأغراض الاختبار',compoundId,type:'Beach house',capacity:6,bedrooms:3,bathrooms:2,nightly:430000,amenities:['Pool'],image
  }).expect(201);
  const id=result.body.id as string;
  propertyIds.push(id);
  await owner.post('/api/owner/properties/'+id+'/submit').send({}).expect(200);
  await customer.post('/api/admin/properties/'+id+'/moderate').send({publish:true}).expect(403);
  await admin.post('/api/admin/properties/'+id+'/moderate').send({publish:true,reason:'Listing meets publication requirements'}).expect(200);
  return id;
}
beforeAll(async()=>{
  if(process.env.DEMO_MODE!=='true')throw new Error('Use a seeded development database for integration tests.');
  const hash=await hashPassword(password);
  const created=await db.user.createManyAndReturn({
    data:accounts.map(({role,email})=>({role,email,name:'Booking Integration',password:hash,verified:true})),
    select:{id:true}
  });
  accountIds=created.map(({id})=>id);
  for(const {agent,email} of accounts) await agent.post('/api/auth/login').send({email,password}).expect(200);
});
afterAll(async()=>{
  try{
    const bookingIds=(await db.booking.findMany({where:{propertyId:{in:propertyIds}},select:{id:true}})).map(booking=>booking.id);
    await db.$transaction([
      db.ledger.deleteMany({where:{payment:{booking:{propertyId:{in:propertyIds}}}}}),
      db.refund.deleteMany({where:{payment:{booking:{propertyId:{in:propertyIds}}}}}),
      db.payment.deleteMany({where:{booking:{propertyId:{in:propertyIds}}}}),
      db.blackout.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.notification.deleteMany({where:{OR:[{propertyId:{in:propertyIds}},{bookingId:{in:bookingIds}}]}}),
      db.adminAudit.deleteMany({where:{actorId:{in:accountIds}}}),
      db.review.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.booking.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.property.deleteMany({where:{id:{in:propertyIds}}}),
      db.compound.deleteMany({where:{destinationId:{in:destinationIds}}}),
      db.destination.deleteMany({where:{id:{in:destinationIds}}})
    ]);
    await Promise.all([owner,customer,admin].map(agent=>agent.post('/api/auth/logout').send({})));
    await db.$transaction([
      db.mediaAsset.deleteMany({where:{ownerId:{in:accountIds}}}),
      db.identityAudit.deleteMany({where:{actorId:{in:accountIds}}}),
      db.user.deleteMany({where:{id:{in:accountIds}}})
    ]);
  }finally{await db.$disconnect();}
});
describe('booking and inventory',()=>{
  it('revokes an outstanding mode handoff on logout while preserving the other portal session',async()=>{
    const browser=request.agent(app);
    await browser.post('/api/auth/login?portal=OWNER').send({email:accounts[0].email,password}).expect(200);
    await browser.post('/api/auth/login?portal=CUSTOMER').send({email:accounts[0].email,password}).expect(200);
    const handoff=await browser.post('/api/auth/switch?portal=OWNER').send({target:'CUSTOMER'}).expect(200);
    await browser.post('/api/auth/logout?portal=OWNER').send({}).expect(200);
    await browser.post('/api/auth/switch/redeem?portal=CUSTOMER').send(handoff.body).expect(401);
    expect((await browser.get('/api/auth/me?portal=CUSTOMER').expect(200)).body).toMatchObject({role:'CUSTOMER',email:accounts[0].email});
  });
  it('combines Arabic listing text, normalized amenities and a bounded nightly price range',async()=>{
    const id=await listing();
    const search=await request(app).get('/api/properties').query({q:'عقار ساحلي',amenities:' Pool, ',minBudget:4000,budget:4500,strict:'true'}).expect(200);
    expect(search.body.properties).toEqual(expect.arrayContaining([expect.objectContaining({id})]));
    await request(app).get('/api/properties').query({minBudget:4500,budget:4000}).expect(400);
  });
  it('audits listing suspension and republication without changing confirmed bookings',async()=>{
    const id=await listing();
    const reservation=await customer.post('/api/bookings').send(requestStay(id)).expect(201);
    await action(owner,reservation.body.id,'approve').expect(200);
    await action(customer,reservation.body.id,'pay').expect(200);
    const endpoint='/api/admin/properties/'+id+'/publication';
    await owner.put(endpoint).send({published:false,reason:'Moderation review'}).expect(403);
    const before=await db.booking.findUniqueOrThrow({where:{id:reservation.body.id}});
    await admin.put(endpoint).send({published:false,reason:'Moderation review'}).expect(200);
    await request(app).get('/api/properties/'+id).expect(404);
    await customer.post('/api/bookings').send(requestStay(id,day(35),day(37))).expect(404);
    expect(await db.booking.findUniqueOrThrow({where:{id:before.id}})).toEqual(before);
    await admin.put(endpoint).send({published:true,reason:'Review completed'}).expect(200);
    await request(app).get('/api/properties/'+id).expect(200);
    expect(await db.adminAudit.findFirst({where:{resourceId:id,action:'PROPERTY_SUSPENDED'}})).toMatchObject({
      reason:'Moderation review',details:{from:'PUBLISHED',to:'SUSPENDED'}
    });
    const overview=(await admin.get('/api/admin/overview').expect(200)).body;
    expect(overview.bookings.find((row:{status:string})=>row.status==='CONFIRMED')._count._all).toBe(await db.booking.count({where:{status:'CONFIRMED'}}));
    await owner.get('/api/admin/reservations').expect(403);
    const monitored=await admin.get('/api/admin/reservations').query({q:before.id,status:'CONFIRMED'}).expect(200);
    expect(monitored.body).toMatchObject({total:1,reservations:[{id:before.id,payments:[{state:'CAPTURED'}]}]});
    const activity='/api/admin/users/'+before.customerId+'/activity';
    await owner.get(activity).expect(403);
    const account=(await admin.get(activity).expect(200)).body;
    expect(account).not.toHaveProperty('password');
    expect(account.travel).toEqual(expect.arrayContaining([expect.objectContaining({id:before.id})]));
  });
  it('routes property reports through private support and audits their resolution',async()=>{
    const id=await listing();
    const report=await customer.post('/api/support').send({propertyId:id,subject:'Property report',description:'The photos need an administrative review.'}).expect(201);
    try{
      expect((await owner.get('/api/support').expect(200)).body).not.toEqual(expect.arrayContaining([expect.objectContaining({id:report.body.id})]));
      await owner.post('/api/support/'+report.body.id+'/resolve').send({resolution:'Reviewed'}).expect(403);
      await admin.post('/api/support/'+report.body.id+'/resolve').send({resolution:'Reviewed'}).expect(200);
      expect(await db.adminAudit.findFirst({where:{resourceId:id,action:'PROPERTY_REPORT_RESOLVED'}})).toMatchObject({details:{ticketId:report.body.id}});
    }finally{
      await db.notification.deleteMany({where:{id:{startsWith:'support:'+report.body.id+':'}}});
      await db.supportTicket.delete({where:{id:report.body.id}});
    }
  });
  it('recovers owner-only wizard progress and saves a listing once across retries',async()=>{
    const key=randomUUID();
    const values={name:'Recoverable listing',nameAr:'عقار قابل للاستعادة'};
    const endpoint='/api/owner/listing-progress';
    const uploaded=await owner.post('/api/media').set('Content-Type','image/png')
      .send(await sharp({create:{width:24,height:24,channels:3,background:'red'}}).png().toBuffer()).expect(201);
    const photos=[uploaded.body.url,'/images/stay-2.webp'];
    await owner.put(endpoint).send({key,propertyId:null,step:4,values,photos,video:null}).expect(200);
    await customer.get(endpoint).expect(403);
    const another=request.agent(app);
    const email='progress-owner-'+randomUUID()+'@mentors.test';
    await another.post('/api/auth/register').send({name:'Other owner',email,password,role:'OWNER'}).expect(201);
    try{
      await another.post('/api/auth/login').send({email,password}).expect(200);
      expect((await another.get(endpoint).expect(200)).body).toBeNull();
      await another.put(endpoint).send({key,propertyId:null,step:4,values,photos}).expect(400);
      expect((await owner.get(endpoint).expect(200)).body).toMatchObject({key,step:4,values,photos});
      const data={...values,description:'Recoverable coastal property with a private yard.',descriptionAr:'عقار ساحلي مع حديقة خاصة.',
        compoundId:'north-coast-1',type:'Villa',capacity:5,bedrooms:2,bathrooms:2,nightly:380000,amenities:[],
        image:photos[0],gallery:photos.slice(1),sizeSqm:120,condition:'Families only',creationKey:key};
      const first=await owner.post('/api/owner/properties').send(data).expect(201);
      propertyIds.push(first.body.id);
      const retry=await owner.post('/api/owner/properties').send(data).expect(200);
      expect(retry.body).toMatchObject({id:first.body.id,image:photos[0],gallery:photos.slice(1),sizeSqm:120,status:'DRAFT'});
      expect((await owner.get(endpoint).expect(200)).body).toBeNull();
    }finally{
      await owner.delete(endpoint+'/'+key).expect(200);
      await db.user.delete({where:{email}});
    }
  });
  it('rejects invalid or unauthorized videos without creating media records',async()=>{
    await customer.post('/api/media/video').set('Content-Type','video/mp4').send(Buffer.from('bad video')).expect(403);
    const before=await db.mediaAsset.count({where:{mimeType:'video/mp4',ownerId:{in:accountIds}}});
    await owner.post('/api/media/video').set('Content-Type','video/mp4').send(Buffer.from('not an MP4 file')).expect(415);
    expect(await db.mediaAsset.count({where:{mimeType:'video/mp4',ownerId:{in:accountIds}}})).toBe(before);
  });
  it.skipIf(!process.env.TEST_MP4_PATH)('validates a real MP4 and streams protected byte ranges',async()=>{
    const video=await readFile(process.env.TEST_MP4_PATH!);
    const uploaded=await owner.post('/api/media/video').set('Content-Type','video/mp4').send(video).expect(201);
    const url=uploaded.body.url as string;
    await request(app).get(url).expect(401);
    await customer.get(url).expect(404);
    await owner.get(url).set('Range','bytes=0-15').expect(206)
      .expect('Content-Type',/video\/mp4/).expect('Content-Range',`bytes 0-15/${video.length}`);
  });
  it('activates hosting without changing customer identity and redeems scoped switches once',async()=>{
    const email='host-test-'+randomUUID()+'@mentors.test';
    const account=await db.user.create({data:{email,name:'Same account test',password:await hashPassword(password),verified:true}});
    const guest=request.agent(app);
    const source='/api/auth/switch?portal=CUSTOMER';
    const destination='/api/auth/switch/redeem?portal=OWNER';
    try{
      await guest.post('/api/auth/login?portal=CUSTOMER').send({email,password}).expect(200);
      const propertyId=await listing();
      await guest.put('/api/favorites/'+propertyId+'?portal=CUSTOMER').send({saved:true}).expect(200);
      const reservation=await guest.post('/api/bookings?portal=CUSTOMER').send(requestStay(propertyId)).expect(201);
      await guest.get('/api/owner/properties?portal=CUSTOMER').expect(403);
      await guest.post(source).send({target:'OWNER'}).expect(403);
      await guest.post(source).send({target:'ADMIN'}).expect(400);
      const image=(await sharp({create:{width:32,height:32,channels:3,background:'white'}}).png().toBuffer()).toString('base64');
      await guest.post('/api/verification/host/me?portal=CUSTOMER').send({authorization:image}).expect(201);
      await guest.get('/api/verification/host/reviews/'+account.id+'/authorization?portal=CUSTOMER').expect(403);
      await admin.post('/api/verification/host/reviews/'+account.id).send({status:'APPROVED'}).expect(200);
      const {body:{token}}=await guest.post(source).send({target:'OWNER'}).expect(200);
      await guest.post('/api/auth/switch/redeem?portal=ADMIN').send({token}).expect(403);
      const switched=await guest.post(destination).send({token}).expect(200);
      expect(switched.body).toMatchObject({id:account.id,role:'OWNER',accountRole:'CUSTOMER'});
      expect(switched.body).not.toHaveProperty('password');
      await guest.post(destination).send({token}).expect(401);
      await guest.get('/api/owner/properties?portal=OWNER').expect(200);
      await guest.get('/api/admin/users?portal=OWNER').expect(403);
      const back=await guest.post('/api/auth/switch?portal=OWNER').send({target:'CUSTOMER'}).expect(200);
      await guest.post('/api/auth/switch/redeem?portal=CUSTOMER').send(back.body).expect(200);
      expect(await db.user.findUniqueOrThrow({where:{id:account.id}})).toEqual(account);
      expect((await guest.get('/api/bookings?portal=CUSTOMER').expect(200)).body).toEqual(expect.arrayContaining([expect.objectContaining({id:reservation.body.id,status:'PENDING'})]));
      expect((await guest.get('/api/favorites?portal=CUSTOMER').expect(200)).body).toEqual(expect.arrayContaining([expect.objectContaining({id:propertyId})]));
      await admin.put('/api/admin/users/'+account.id+'/status').send({suspended:true,reason:'Test suspension'}).expect(200);
      await guest.get('/api/owner/properties?portal=OWNER').expect(401);
    }finally{
      await db.notification.deleteMany({where:{id:{startsWith:'host:'+account.id+':'}}});
      await db.identityAudit.deleteMany({where:{subjectId:account.id}});
      const ids=(await db.booking.findMany({where:{customerId:account.id},select:{id:true}})).map(item=>item.id);
      await db.notification.deleteMany({where:{bookingId:{in:ids}}});
      await db.booking.deleteMany({where:{customerId:account.id}});
      await db.user.delete({where:{id:account.id}});
    }
  });
  it('keeps paid listings public and reports only date ranges and occupancy types',async()=>{
    const propertyId=await listing();
    const first=await customer.post('/api/bookings').send(requestStay(propertyId,day(30),day(33))).expect(201);
    await action(owner,first.body.id,'approve').expect(200);
    await action(customer,first.body.id,'pay').expect(200);
    const endpoint='/api/properties/'+propertyId;
    await request(app).get(endpoint).expect(200);
    expect((await request(app).get('/api/properties').expect(200)).body.properties).toEqual(
      expect.arrayContaining([expect.objectContaining({id:propertyId,status:'PUBLISHED'})])
    );
    await owner.post('/api/owner/properties/'+propertyId+'/blackouts').send({checkIn:day(36),checkOut:day(38)}).expect(201);
    const span={checkIn:day(30),checkOut:day(39)};
    const publicRange=(await request(app).get(endpoint+'/availability').query(span).expect(200)).body;
    expect(publicRange).toEqual([
      {checkIn:day(36)+'T00:00:00.000Z',checkOut:day(38)+'T00:00:00.000Z',kind:'BLOCKED'},
      {checkIn:day(30)+'T00:00:00.000Z',checkOut:day(33)+'T00:00:00.000Z',kind:'RESERVED'}
    ]);
    const inventory='/api/inventory/'+propertyId;
    await customer.get(inventory).query(span).expect(403);
    await owner.get(inventory).query(span).expect(200);
    await admin.get(inventory).query(span).expect(200);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(32),day(34))).expect(409);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(36),day(38))).expect(409);
    const adjacent=await customer.post('/api/bookings').send(requestStay(propertyId,day(33),day(35))).expect(201);
    await action(owner,adjacent.body.id,'approve').expect(200);
    await action(customer,adjacent.body.id,'cancel').expect(200);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(33),day(35))).expect(201);
    await db.booking.update({where:{id:first.body.id},data:{status:'COMPLETED'}});
    expect((await request(app).get(endpoint).expect(200)).body.status).toBe('PUBLISHED');
  });
  it('delivers scoped booking notifications and never duplicates retries or reminder runs',async()=>{
    const propertyId=await listing();
    const input=requestStay(propertyId);
    const created=await customer.post('/api/bookings').send(input).expect(201);
    const id=created.body.id as string;
    await customer.post('/api/bookings').send(input).expect(200);
    const history=async(agent:typeof owner)=>(await agent.get('/api/notifications').expect(200)).body;
    const customerNotices=await history(customer);
    const ownerNotices=await history(owner);
    const adminNotices=await history(admin);
    const matches=(items:{bookingId:string;message:string}[],message:string)=>items.filter(item=>item.bookingId===id&&item.message===message);
    expect(matches(customerNotices,'Your booking request was submitted.')).toHaveLength(1);
    expect(matches(ownerNotices,'You have a new booking request.')).toHaveLength(1);
    expect(matches(adminNotices,'A new booking request was submitted.')).toHaveLength(1);
    expect(matches(customerNotices,'You have a new booking request.')).toHaveLength(0);
    await request(app).get('/api/notifications').expect(401);
    await action(owner,id,'approve').expect(200);
    expect(matches(await history(customer),'Your stay is held. Pay the deposit to confirm.')).toHaveLength(1);
    await action(customer,id,'pay').expect(200);
    await action(customer,id,'pay').expect(200);
    expect(matches(await history(customer),'Your sandbox deposit was recorded and your booking is confirmed.')).toHaveLength(1);
    await db.booking.update({where:{id},data:{checkIn:new Date(today()),checkOut:new Date(+new Date(today())+86400000)}});
    await sendBookingReminders();
    await sendBookingReminders();
    for(const agent of [owner,customer]){
      const items=await history(agent);
      expect(matches(items,'Check-in is coming up.')).toHaveLength(1);
      expect(matches(items,'Check-out is coming up.')).toHaveLength(1);
    }
  });
  it('restricts audited profile edits to administrators and preserves credentials',async()=>{
    const account=await db.user.findUniqueOrThrow({where:{email:accounts[0].email}});
    const privileged=await db.user.findUniqueOrThrow({where:{email:accounts[2].email}});
    const endpoint='/api/admin/users/'+account.id+'/profile';
    const changes={name:'Updated integration owner',reason:'Correct spelling'};
    await owner.patch(endpoint).send(changes).expect(403);
    await admin.patch(endpoint).send({...changes,reason:''}).expect(400);
    await admin.patch('/api/admin/users/'+privileged.id+'/profile').send(changes).expect(404);
    await admin.patch(endpoint).send({...changes,email:'ignored@mentors.test',role:'ADMIN'}).expect(200);
    expect(await db.user.findUniqueOrThrow({where:{id:account.id}})).toMatchObject({
      name:changes.name,email:account.email,password:account.password,role:account.role
    });
    expect(await db.adminAudit.findFirst({where:{actorId:privileged.id,action:'ACCOUNT_PROFILE_EDITED',resourceId:account.id}})).toMatchObject({reason:changes.reason});
  });
  it('filters listings and validates booking requests against their stay limits',async()=>{
    const propertyId=await listing();
    await db.property.update({where:{id:propertyId},data:{minNights:2,maxNights:4}});
    const short=requestStay(propertyId,day(30),day(31));
    const results=await request(app).get('/api/properties').query({checkIn:short.checkIn,checkOut:short.checkOut}).expect(200);
    expect(results.body.properties.some((property:{id:string})=>property.id===propertyId)).toBe(false);
    await customer.post('/api/bookings').send(short).expect(400);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(30),day(35))).expect(400);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(30),day(32))).expect(201);
    const duplicate=await owner.post('/api/owner/properties/'+propertyId+'/duplicate').send({}).expect(201);
    propertyIds.push(duplicate.body.id);
    expect(duplicate.body).toMatchObject({minNights:2,maxNights:4});
  });
  it('publishes homepage content through an audited administrator endpoint',async()=>{
    const previous=await db.homepageContent.findUnique({where:{id:'homepage'}});
    const content={
      headline:'Integration coast '+randomUUID().replace(/\d/g,digit=>String.fromCharCode(97+Number(digit))),headlineAr:'ساحل مصر',
      description:'Browse the marketplace for your next coastal stay.',descriptionAr:'تصفح المنصة لحجز إقامتك الساحلية.',
      image:'/images/hero.webp',
      sections:{backgroundImage:'/images/north.webp',featuredProperties:[],featuredDestinations:['north-coast'],
        order:['promotions','stays'],promotions:[{kind:'ANNOUNCEMENT',title:'A coastal update',titleAr:'تحديث ساحلي',body:'See the newest coastal stays.',bodyAr:'تصفح أحدث الإقامات الساحلية.'}]}
    };
    await owner.put('/api/admin/homepage').send(content).expect(403);
    await admin.put('/api/admin/homepage').send({...content,image:'https://example.test/hero.webp'}).expect(400);
    try{
      await admin.put('/api/admin/homepage').send(content).expect(200);
      const published=await request(app).get('/api/homepage').expect(200);
      expect(published.body).toMatchObject(content);
      const administrator=await db.user.findUniqueOrThrow({where:{email:accounts[2].email},select:{id:true}});
      expect(await db.adminAudit.findFirst({where:{resourceId:'homepage',action:'HOMEPAGE_SAVED',actorId:administrator.id}})).not.toBeNull();
      await owner.get('/api/admin/audit').expect(403);
      const audit=await admin.get('/api/admin/audit').query({resourceId:'homepage'}).expect(200);
      expect(audit.body.entries).toEqual(expect.arrayContaining([expect.objectContaining({actorId:administrator.id,resourceId:'homepage',action:'HOMEPAGE_SAVED'})]));
    } finally {
      const where={id:'homepage',headline:content.headline};
      if(previous)await db.homepageContent.updateMany({where,data:{...previous,sections:previous.sections??Prisma.DbNull}});
      else await db.homepageContent.deleteMany({where});
    }
  });
  it('isolates notification reads and preserves bookings across destination and listing changes',async()=>{
    const destination='integration-'+randomUUID();
    const compound=destination+'-compound';
    destinationIds.push(destination);
    const details={name:'Test coast',nameAr:'ساحل للاختبار',image:'/images/north.webp',description:'Coastal destination for integration testing.'};
    await customer.put('/api/admin/destinations/'+destination).send(details).expect(403);
    await admin.put('/api/admin/destinations/'+destination).send(details).expect(200);
    await admin.put('/api/admin/compounds/'+compound).send({name:'Test resort',nameAr:'منتجع للاختبار',destinationId:destination}).expect(200);
    const propertyId=await listing(undefined,compound);
    const notice=await db.notification.findFirstOrThrow({where:{propertyId,category:'PROPERTY',user:{email:accounts[0].email}}});
    await customer.post('/api/notifications/'+notice.id+'/read').send({}).expect(200);
    expect(await db.notification.findUnique({where:{id:notice.id}})).toMatchObject({readAt:null});
    await owner.post('/api/notifications/'+notice.id+'/read').send({}).expect(200);
    expect((await db.notification.findUniqueOrThrow({where:{id:notice.id}})).readAt).toBeInstanceOf(Date);
    const reservation=await customer.post('/api/bookings').send(requestStay(propertyId)).expect(201);
    await owner.post('/api/owner/properties/'+propertyId+'/archive').send({}).expect(409);
    const copied=await owner.post('/api/owner/properties/'+propertyId+'/duplicate').send({}).expect(201);
    propertyIds.push(copied.body.id);
    expect(copied.body).toMatchObject({status:'DRAFT',compoundId:compound});
    await admin.put('/api/admin/destinations/'+destination).send({...details,enabled:false}).expect(200);
    await request(app).get('/api/properties/'+propertyId).expect(404);
    await customer.post('/api/bookings').send(requestStay(propertyId,day(37),day(38))).expect(404);
    await action(owner,reservation.body.id,'approve').expect(200);
    await action(customer,reservation.body.id,'pay').expect(200);
    await owner.post('/api/owner/properties/'+copied.body.id+'/archive').send({}).expect(200);
    expect((await db.property.findUniqueOrThrow({where:{id:copied.body.id}})).status).toBe('ARCHIVED');
    expect(await db.adminAudit.count({where:{resourceId:propertyId,action:'PROPERTY_PUBLISHED'}})).toBe(1);
  });
  it('revokes suspended accounts and audits the administrator decision',async()=>{
    const email='suspension-'+randomUUID()+'@mentors.test';
    const account=await db.user.create({data:{name:'Suspension test',email,password:await hashPassword(password)}});
    const session=request.agent(app);
    const endpoint='/api/admin/users/'+account.id+'/status';
    const change={suspended:true,reason:'Integration test suspension'};
    try{
      await session.post('/api/auth/login').send({email,password}).expect(200);
      await owner.put(endpoint).send(change).expect(403);
      await admin.put(endpoint).send(change).expect(200);
      await session.get('/api/notifications').expect(401);
      await session.post('/api/auth/login').send({email,password}).expect(401);
      const privileged=await db.user.findUniqueOrThrow({where:{email:accounts[2].email}});
      await admin.put('/api/admin/users/'+privileged.id+'/status').send(change).expect(409);
      await admin.put(endpoint).send({suspended:false,reason:'Integration test reactivation'}).expect(200);
      await session.post('/api/auth/login').send({email,password}).expect(200);
      expect(await db.adminAudit.count({where:{resourceId:account.id,actorId:privileged.id}})).toBe(2);
    } finally {
      await db.user.delete({where:{id:account.id}});
    }
  });
  it('quotes integer deposits and commissions and observes Cairo DST',()=>{
    expect(quote(500000,2)).toEqual({nightly:500000,total:1000000,deposit:200000,commission:50000});
    expect(new Date(cairoMidnight('2027-07-01')).toISOString()).toBe('2027-06-30T21:00:00.000Z');
    expect(new Date(cairoMidnight('2027-01-01')).toISOString()).toBe('2026-12-31T22:00:00.000Z');
  });
  it('validates access, date ranges and same-origin mutation requirements',async()=>{
    await request(app).get('/api/admin/overview').expect(401);
    await customer.get('/api/admin/overview').expect(403);
    await owner.get('/api/admin/finances').expect(403);
    await request(app).post('/api/auth/register').send({role:'ADMIN',email:'invalid@mentors.test',password,name:'Invalid test'}).expect(400);
    await owner.post('/api/auth/demo-verify').set('Sec-Fetch-Site','cross-site').send({}).expect(403);
    await request(app).get('/api/properties?checkIn=2027-01-20&checkOut=2027-01-19').expect(400);
  });
  it('moderates listings, deduplicates requests, serializes approval and captures once',async()=>{
    const propertyId=await listing();
    const input=requestStay(propertyId);
    const first=await customer.post('/api/bookings').send(input).expect(201);
    await request(app).get('/api/bookings/'+first.body.id).expect(401);
    const guestDetails=await customer.get('/api/bookings/'+first.body.id).expect(200);
    expect(guestDetails.body).not.toHaveProperty('customer');
    const ownerDetails=await owner.get('/api/bookings/'+first.body.id).expect(200);
    expect(ownerDetails.body.customer).toEqual({name:'Booking Integration'});
    await admin.get('/api/bookings/'+first.body.id).expect(200);
    await customer.get('/api/managed-properties/'+propertyId).expect(403);
    await owner.get('/api/managed-properties/'+propertyId).expect(200);
    await admin.get('/api/managed-properties/'+propertyId).expect(200);
    const duplicate=await customer.post('/api/bookings').send(input).expect(200);
    expect(duplicate.body.id).toBe(first.body.id);
    const second=await customer.post('/api/bookings').send(requestStay(propertyId)).expect(201);
    const approves=await Promise.all([first,second].map(r=>action(owner,r.body.id,'approve')));
    expect(approves.map(r=>r.status).sort()).toEqual([200,409]);
    const approved=approves.find(r=>r.status===200)!.body;
    expect(approved.status).toBe('AWAITING_PAYMENT');
    const conflicting=approved.id===first.body.id?second.body.id:first.body.id;
    await expect(db.booking.update({where:{id:conflicting},data:{status:'CONFIRMED'}})).rejects.toThrow();
    expect((await db.booking.findUniqueOrThrow({where:{id:conflicting}})).status).toBe('PENDING');
    await action(owner,approved.id,'pay').expect(403);
    const captures=await Promise.all([action(customer,approved.id,'pay'),action(customer,approved.id,'pay')]);
    expect(captures.map(r=>r.status)).toEqual([200,200]);
    expect(captures.map(r=>r.body.status)).toEqual(['CONFIRMED','CONFIRMED']);
    const payments=await db.payment.findMany({where:{bookingId:approved.id},include:{entries:true}});
    expect(payments).toHaveLength(1);
    expect(payments[0].amount).toBe(258000);
    expect(payments[0].entries).toHaveLength(3);
    expect(payments[0].entries.reduce((sum,e)=>sum+e.amount,0)).toBe(0);
    await owner.post('/api/owner/properties/'+propertyId+'/blackouts').send(input).expect(409);
    const planner=await customer.put('/api/bookings/'+approved.id+'/itinerary').send({}).expect(200);
    expect(planner.body).toHaveLength(9);
    expect(new Set(planner.body.map((item:{day:string})=>item.day)).size).toBe(3);
    const next=await customer.post('/api/bookings').send(requestStay(propertyId,day(33),day(35))).expect(201);
    await action(owner,next.body.id,'approve').expect(200);
    const found=await request(app).get('/api/properties').query({checkIn:input.checkIn,checkOut:input.checkOut}).expect(200);
    expect(found.body.properties.some((p:{id:string})=>p.id===propertyId)).toBe(false);
  });
  it('restricts property lifecycle changes and preserves confirmed reservations',async()=>{
    const id=await listing();
    const archive='/api/owner/properties/'+id+'/archive';
    const publication='/api/owner/properties/'+id+'/publication';
    await customer.put(publication).send({published:false}).expect(403);
    const first=await customer.post('/api/bookings').send(requestStay(id)).expect(201);
    await action(owner,first.body.id,'approve').expect(200);
    await action(customer,first.body.id,'pay').expect(200);
    await owner.post(archive).send({}).expect(409);
    await owner.put(publication).send({published:false}).expect(200);
    await request(app).get('/api/properties/'+id).expect(404);
    await customer.post('/api/bookings').send(requestStay(id,day(40),day(42))).expect(404);
    await admin.patch('/api/admin/properties/'+id).send({capacity:1,reason:'Capacity correction'}).expect(409);
    await admin.put('/api/admin/users/'+accountIds[0]+'/deletion').send({deleted:true,reason:'Account closure request'}).expect(409);
    await owner.put(publication).send({published:true}).expect(200);
    await request(app).get('/api/properties/'+id).expect(200);
    await admin.post('/api/bookings/'+first.body.id+'/cancellation').send({reason:'Guest requested cancellation'}).expect(200);
    await owner.post(archive).send({}).expect(200);
    expect((await owner.get('/api/owner/properties').expect(200)).body.some((property:{id:string})=>property.id===id)).toBe(false);
    await owner.post('/api/owner/properties/'+id+'/restore').send({}).expect(200);
    expect((await db.property.findUniqueOrThrow({where:{id}})).status).toBe('DRAFT');
    const archivedBooking=await admin.get('/api/bookings/'+first.body.id).expect(200);
    expect(archivedBooking.body.audit.some((item:{action:string})=>item.action==='BOOKING_CANCELLED')).toBe(true);
    expect(archivedBooking.body.events.map((item:{status:string})=>item.status)).toEqual(['PENDING','AWAITING_PAYMENT','CONFIRMED','CANCELLED']);
    expect(archivedBooking.body.customer).toMatchObject({email:accounts[1].email});
    expect(archivedBooking.body.customer).not.toHaveProperty('password');
    const rejectable=await customer.post('/api/bookings').send(requestStay(await listing(),day(43),day(45))).expect(201);
    await action(admin,rejectable.body.id,'approve').expect(403);
    await action(admin,rejectable.body.id,'reject').expect(400);
    await admin.post('/api/bookings/'+rejectable.body.id+'/action').send({action:'reject',reason:'Request cannot be accommodated'}).expect(200);
    expect(await db.adminAudit.count({where:{resourceId:rejectable.body.id,action:'BOOKING_REJECTED'}})).toBe(1);
  });
  it('provisions and manages accounts and properties with ownership checks and audit reasons',async()=>{
    const email='managed-owner-'+randomUUID()+'@mentors.test';
    const reason='Authorized operations request';
    const newcomer=request.agent(app);
    const account={email,name:'Managed Owner',role:'OWNER',password,reason};
    await owner.post('/api/admin/users').send(account).expect(403);
    await admin.post('/api/admin/users').send({...account,role:'ADMIN'}).expect(400);
    const created=await admin.post('/api/admin/users').send(account).expect(201);
    const id=created.body.id as string;
    accountIds.push(id);
    expect(created.body).not.toHaveProperty('password');
    await newcomer.post('/api/auth/login').send({email,password}).expect(200);
    const provisioned=await admin.post('/api/admin/properties').send({
      ownerEmail:email,reason,name:'Managed Beach House',nameAr:'بيت شاطئي',description:'Property created by an administrator.',
      descriptionAr:'عقار أنشأه مسؤول المنصة',compoundId:'north-coast-1',type:'Beach house',capacity:4,bedrooms:2,bathrooms:2,nightly:400000,amenities:['Pool']
    }).expect(201);
    const propertyId=provisioned.body.id as string;
    propertyIds.push(propertyId);
    const ownerPath='/api/owner/properties/'+propertyId,adminPath='/api/admin/properties/'+propertyId;
    await owner.patch(ownerPath).send({nightly:900000}).expect(404);
    await owner.get('/api/managed-properties/'+propertyId).expect(404);
    await owner.post(ownerPath+'/archive').send({}).expect(404);
    await newcomer.patch(ownerPath).send({nightly:425000}).expect(200);
    await owner.patch(adminPath).send({nightly:450000,reason}).expect(403);
    await admin.patch(adminPath).send({nightly:450000}).expect(400);
    await admin.patch(adminPath).send({nightly:450000,reason}).expect(200);
    await admin.post(adminPath+'/archive').send({reason}).expect(200);
    await admin.post(adminPath+'/restore').send({reason}).expect(200);
    const latest=await newcomer.get('/api/managed-properties/'+propertyId).expect(200);
    expect(latest.body).toMatchObject({nightly:450000,status:'DRAFT',verified:false});
    await admin.patch('/api/admin/users/'+id+'/profile').send({name:'Updated Owner',phone:'01012345678',reason}).expect(200);
    await admin.put('/api/admin/users/'+id+'/status').send({suspended:true,reason}).expect(200);
    expect((await newcomer.get('/api/auth/me').expect(200)).body).toBeNull();
    await admin.put('/api/admin/users/'+id+'/deletion').send({deleted:true,reason}).expect(200);
    await admin.put('/api/admin/users/'+id+'/status').send({suspended:false,reason}).expect(409);
    const deleted=await admin.get('/api/admin/users?page=0&deleted=true&q='+email).expect(200);
    expect(deleted.body.accounts).toEqual([expect.objectContaining({id,name:'Updated Owner'})]);
    await admin.put('/api/admin/users/'+id+'/deletion').send({deleted:false,reason}).expect(200);
    await newcomer.post('/api/auth/login').send({email,password}).expect(401);
    await admin.put('/api/admin/users/'+id+'/status').send({suspended:false,reason}).expect(200);
    await newcomer.post('/api/auth/login').send({email,password}).expect(200);
    const entries=await db.adminAudit.findMany({where:{resourceId:{in:[id,propertyId]}}});
    expect(entries.map(entry=>entry.action)).toEqual(expect.arrayContaining([
      'ACCOUNT_CREATED','ACCOUNT_PROFILE_EDITED','ACCOUNT_SUSPENDED','ACCOUNT_DELETED','ACCOUNT_RESTORED',
      'ACCOUNT_REACTIVATED','PROPERTY_CREATED','PROPERTY_UPDATED','PROPERTY_DELETED','PROPERTY_RESTORED'
    ]));
    expect(entries.every(entry=>entry.reason===reason&&entry.actorId===accountIds[2])).toBe(true);
  });
  it('expires holds, rejects late captures and releases dates',async()=>{
    const propertyId=await listing();
    const hold=await customer.post('/api/bookings').send(requestStay(propertyId)).expect(201);
    await action(owner,hold.body.id,'approve').expect(200);
    await db.booking.update({where:{id:hold.body.id},data:{deadline:new Date(Date.now()-1000)}});
    await expire();
    expect((await db.booking.findUniqueOrThrow({where:{id:hold.body.id}})).status).toBe('EXPIRED');
    await action(customer,hold.body.id,'pay').expect(409);
    expect(await db.payment.count({where:{bookingId:hold.body.id}})).toBe(0);
    await customer.post('/api/bookings').send(requestStay(propertyId)).expect(201);
  });
  it('posts one balanced sandbox refund when cancellation is retried',async()=>{
    const propertyId = await listing();
    const hold = await customer.post('/api/bookings').send(requestStay(propertyId,day(10),day(12))).expect(201);
    await action(owner,hold.body.id,'approve').expect(200);
    await action(customer,hold.body.id,'pay').expect(200);
    const cancel=()=>customer.post('/api/bookings/'+hold.body.id+'/cancellation').send({reason:'Development travel plans changed'});
    const results = await Promise.all([cancel(),cancel()]);
    expect(results.map(r=>r.status)).toEqual([200,200]);
    const payment=await db.payment.findUniqueOrThrow({where:{bookingId:hold.body.id},include:{refund:true,entries:true}});
    expect(payment.refund?.amount).toBe(86000);
    expect(payment.entries.reduce((sum,e)=>sum+e.amount,0)).toBe(0);
    expect(await db.bookingEvent.count({where:{bookingId:hold.body.id,status:'CANCELLED'}})).toBe(1);
  });
  it('registers and verifies accounts and protects private support cases',async()=>{
    const email='integration-'+randomUUID()+'@mentors.test';
    const guest=request.agent(app);
    const registration=await guest.post('/api/auth/register').send({email,password,name:'Integration guest',phone:'01012345678'}).expect(201);
    const id=registration.body.id as string;
    try {
      expect(registration.body.verified).toBe(false);
      await guest.post('/api/auth/login').send({email,password}).expect(200);
      const sample=await sharp({create:{width:32,height:32,channels:3,background:'navy'}}).png().toBuffer();
      await guest.post('/api/verification/me').send({legalName:'Integration Guest',identity:sample.toString('base64')}).expect(201);
      await guest.post('/api/verification/me').send({legalName:'Integration Guest',identity:sample.toString('base64')}).expect(409);
      await guest.get('/api/verification/reviews/'+id+'/identity').expect(403);
      await owner.post('/api/verification/reviews/'+id).send({status:'APPROVED'}).expect(403);
      await admin.get('/api/verification/reviews/'+id+'/identity').expect('Content-Type',/image\/webp/).expect(200);
      const encrypted=await db.identityReview.findUniqueOrThrow({where:{userId:id}});
      expect(Buffer.from(encrypted.identity!).subarray(0,4).toString()).not.toBe('RIFF');
      await admin.post('/api/verification/reviews/'+id).send({status:'APPROVED'}).expect(200);
      await admin.get('/api/verification/reviews/'+id+'/identity').expect(404);
      const verified=await guest.get('/api/auth/me').expect(200);
      expect(verified.body.verified).toBe(true);
      expect(await db.identityAudit.count({where:{subjectId:id}})).toBe(3);
      const ticket=await guest.post('/api/support').send({subject:'Arrival question',description:'Where do I find the arrival details?'}).expect(201);
      const other=await owner.get('/api/support').expect(200);
      expect(other.body.some((value:{id:string})=>value.id===ticket.body.id)).toBe(false);
      await owner.post('/api/support/'+ticket.body.id+'/resolve').send({resolution:'Invalid action'}).expect(403);
      await admin.post('/api/support/'+ticket.body.id+'/resolve').send({resolution:'Arrival information is shared after confirmation.'}).expect(200);
      const tickets=await guest.get('/api/support').expect(200);
      expect(tickets.body[0].resolution).toContain('after confirmation');
    } finally{
      await guest.post('/api/auth/logout').send({});
      await db.supportTicket.deleteMany({where:{requesterId:id}});
      await db.notification.deleteMany({where:{userId:id}});
      await db.identityAudit.deleteMany({where:{subjectId:id}});
      await db.user.delete({where:{id}});
    }
  });
  it('requires owner proof and purges stale private submissions',async()=>{
    const email='integration-owner-'+randomUUID()+'@mentors.test';
    const applicant=request.agent(app);
    const response=await applicant.post('/api/auth/register').send({email,password,name:'Integration Owner',role:'OWNER'}).expect(201);
    const id=response.body.id as string;
    try{
      await applicant.post('/api/auth/login').send({email,password}).expect(200);
      const photo=(await sharp({create:{width:32,height:32,channels:3,background:'white'}}).png().toBuffer()).toString('base64');
      const data={legalName:'Integration Owner',identity:photo};
      await applicant.post('/api/verification/me').send(data).expect(400);
      await applicant.post('/api/verification/me').send({...data,authorization:photo}).expect(201);
      await db.identityReview.update({where:{userId:id},data:{updatedAt:new Date(Date.now()-100*86400000)}});
      await purgeStaleIdentityDocuments();
      await admin.get('/api/verification/reviews/'+id+'/authorization').expect(404);
      const stale=await applicant.get('/api/verification/me').expect(200);
      expect(stale.body.status).toBe('RESUBMISSION_REQUIRED');
      expect(await db.identityAudit.count({where:{subjectId:id,action:'RETENTION_PURGE'}})).toBe(1);
      await applicant.post('/api/verification/me').send({...data,authorization:photo}).expect(201);
      await admin.post('/api/verification/reviews/'+id).send({status:'REJECTED',note:'Proof could not be verified'}).expect(200);
      const identity=await db.identityReview.findUniqueOrThrow({where:{userId:id}});
      expect(identity.authorization).toBeNull();
      expect(identity.identity).toBeNull();
    }finally{
      await db.identityAudit.deleteMany({where:{subjectId:id}});
      await db.user.delete({where:{id}});
    }
  });
  it('moderates uploaded photos and rejects invalid images and access',async()=>{
    const sample=await sharp({create:{width:32,height:32,channels:3,background:'white'}}).withExif({IFD0:{Artist:'private metadata'}}).jpeg().toBuffer();
    await customer.post('/api/media').type('image/jpeg').send(sample).expect(403);
    await owner.post('/api/media').type('image/jpeg').send(Buffer.from('invalid image')).expect(422);
    const {body:{url}}=await owner.post('/api/media').type('image/jpeg').send(sample).expect(201);
    try{
      await customer.get(url).expect(404);
      const original=await owner.get(url).expect(200);
      expect((await sharp(original.body).metadata()).exif).toBeUndefined();
      await listing(url);
      await request(app).get(url).expect('Content-Type',/image\/webp/).expect(200);
    }finally{await db.mediaAsset.delete({where:{id:url.split('/').at(-1)}});}
  });
  it('requires guest-confirmed check-in and settles payout exactly once',async()=>{
    const propertyId=await listing();
    const {body:stay}=await customer.post('/api/bookings').send(requestStay(propertyId)).expect(201);
    await action(owner,stay.id,'approve').expect(200);
    const paid=await action(customer,stay.id,'pay').expect(200);
    const paymentId=paid.body.payments[0].id;
    const settle=()=>admin.post('/api/payouts/'+paymentId+'/simulate').send({});
    await settle().expect(409);
    // Advance only this fixture to its check-in day.
    await db.booking.update({where:{id:stay.id},data:{checkIn:new Date(today()),checkOut:new Date(day(3))}});
    await action(owner,stay.id,'checkin').expect(403);
    await action(customer,stay.id,'checkin').expect(200);
    const results=await Promise.all([settle(),settle()]);
    expect(results.map(r=>r.status)).toEqual([200,200]);
    expect(await db.sandboxPayout.count({where:{paymentId}})).toBe(1);
    expect(results[0].body.amount).toBe(stay.deposit-stay.commission);
    const ledger=await db.ledger.findMany({where:{paymentId}});
    expect(ledger.reduce((sum,row)=>sum+row.amount,0)).toBe(0);
    await action(owner,stay.id,'checkout').expect(200);
    await action(owner,stay.id,'complete').expect(200);
    const review=await customer.post('/api/bookings/'+stay.id+'/review').send({stars:5,comment:'Lovely coast and a smooth stay.'}).expect(201);
    const reviewNotice=await db.notification.findFirstOrThrow({where:{bookingId:stay.id,category:'REVIEW',user:{email:accounts[0].email}}});
    const details=await owner.get('/api/bookings/'+reviewNotice.bookingId).expect(200);
    expect(details.body.review).toMatchObject({id:review.body.id,stars:5,comment:'Lovely coast and a smooth stay.'});
    const moderation='/api/admin/reviews/'+review.body.id+'/moderation';
    await owner.put(moderation).send({removed:true,reason:'Inappropriate content'}).expect(403);
    await admin.put(moderation).send({removed:true,reason:'Inappropriate content'}).expect(200);
    const publicProperty=await request(app).get('/api/properties/'+propertyId).expect(200);
    expect(publicProperty.body.reviews.some((item:{id:string})=>item.id===review.body.id)).toBe(false);
    expect(await db.review.findUnique({where:{id:review.body.id}})).toMatchObject({removedAt:expect.any(Date)});
    await admin.put(moderation).send({removed:false,reason:'Moderation review complete'}).expect(200);
    expect(await db.adminAudit.count({where:{resourceId:review.body.id,action:'REVIEW_REMOVED'}})).toBe(1);
    await customer.post('/api/bookings/'+stay.id+'/review').send({stars:5,comment:'Duplicate review'}).expect(409);
    const notice=await db.notification.findFirstOrThrow({where:{message:'Your sandbox payout was recorded.'},orderBy:{createdAt:'desc'}});
    await Promise.all([captureDevelopmentDeliveries(),captureDevelopmentDeliveries()]);
    // The background worker drains bounded batches. The test drains the same queue.
    for(let i=0;i<20&&await db.developmentDelivery.count({where:{notificationId:notice.id}})<3;i++)await captureDevelopmentDeliveries();
    const captured=await db.developmentDelivery.findMany({where:{notificationId:notice.id}});
    expect(captured.map(row=>row.channel).sort()).toEqual(['email','push','sms']);
    const inbox=await customer.get('/api/development/deliveries').expect(200);
    expect(inbox.body.some((row:{notificationId:string})=>row.notificationId===notice.id)).toBe(false);
  });
  it('returns budget alternatives separately from exact matches',async()=>{
    const result=await request(app).get('/api/properties').query({budget:2450,destination:'ain-sokhna'}).expect(200);
    expect(result.body.properties).toHaveLength(0);
    expect(result.body.alternatives.length).toBeGreaterThan(0);
    const strict = await request(app).get('/api/properties').query({budget:2450,destination:'ain-sokhna',strict:true}).expect(200);
    expect(strict.body.alternatives).toHaveLength(0);
    expect(result.body.alternatives.every((p:{nightly:number})=>p.nightly>245000&&p.nightly<=269500)).toBe(true);
  });
});
