import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { app } from '../src/app.js';
import { cairoMidnight, db, quote, today } from '../src/core.js';
import { captureDevelopmentDeliveries } from '../src/modules/operations.js';
import { purgeStaleIdentityDocuments } from '../src/modules/verification.js';
import { expire } from '../src/modules/booking.js';

const password=process.env.DEMO_ACCOUNT_PASSWORD;
if (!password) throw new Error('Set DEMO_ACCOUNT_PASSWORD in .env before testing');
const owner=request.agent(app), customer=request.agent(app), admin=request.agent(app);
const propertyIds:string[]=[];
const day=(offset:number)=>new Date(Date.now()+86400000*offset).toISOString().slice(0,10);
const requestStay=(propertyId:string,checkIn=day(30),checkOut=day(33),requestKey=randomUUID())=>({propertyId,checkIn,checkOut,requestKey,guests:2});
const action=(agent:typeof owner,id:string,operation:string)=>agent.post('/api/bookings/'+id+'/action').send({action:operation});
async function listing(image?:string) {
  const result=await owner.post('/api/owner/properties').send({
    name:'Integration Beach House',nameAr:'بيت شاطئي للاختبار',description:'Coastal property for integration testing.',
    descriptionAr:'عقار ساحلي لأغراض الاختبار',compoundId:'north-coast-1',type:'Beach house',capacity:6,bedrooms:3,bathrooms:2,nightly:430000,amenities:['Pool'],image
  }).expect(201);
  const id=result.body.id as string;
  propertyIds.push(id);
  await owner.post('/api/owner/properties/'+id+'/submit').send({}).expect(200);
  await customer.post('/api/admin/properties/'+id+'/moderate').send({publish:true}).expect(403);
  await admin.post('/api/admin/properties/'+id+'/moderate').send({publish:true}).expect(200);
  return id;
}
beforeAll(async()=>{
  if(process.env.DEMO_MODE!=='true')throw new Error('Use a seeded development database for integration tests.');
  await owner.post('/api/auth/login').send({email:'owner@mentors.test',password}).expect(200);
  await customer.post('/api/auth/login').send({email:'customer@mentors.test',password}).expect(200);
  await admin.post('/api/auth/login').send({email:'admin@mentors.test',password}).expect(200);
});
afterAll(async()=>{
  try{
    await db.$transaction([
      db.ledger.deleteMany({where:{payment:{booking:{propertyId:{in:propertyIds}}}}}),
      db.refund.deleteMany({where:{payment:{booking:{propertyId:{in:propertyIds}}}}}),
      db.payment.deleteMany({where:{booking:{propertyId:{in:propertyIds}}}}),
      db.blackout.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.review.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.booking.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.property.deleteMany({where:{id:{in:propertyIds}}})
    ]);
    await Promise.all([owner,customer,admin].map(agent=>agent.post('/api/auth/logout').send({})));
  }finally{await db.$disconnect();}
});
describe('booking and inventory',()=>{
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
    await customer.post('/api/bookings/'+stay.id+'/review').send({stars:5,comment:'Lovely coast and a smooth stay.'}).expect(201);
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
