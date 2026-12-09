import { Router } from 'express';
import { z } from 'zod';
import { activeAccount, assert, checkPublicText, dateRange, db, propertyInclude, publicUser, settings, today } from '../core.js';
import { accountEmail, accountPassword, actor, hashPassword } from './auth.js';
import { blockingReservations, expire, free, lockProperty, push } from './booking.js';
import { types } from './catalog.js';
import { assertPhoto, assertVideo, uploadPath } from './assets.js';
import { cancellationPolicies } from './refund.js';

export const management = Router();
management.get('/admin/audit',async(req,res)=>{
  await actor(req,'ADMIN');
  const {resourceId,before}=z.object({
    resourceId:z.string().trim().min(1).max(120).optional(),
    before:z.string().trim().min(1).max(120).optional()
  }).parse(req.query);
  const entries=await db.adminAudit.findMany({
    where:{resourceId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:26,
    ...(before?{cursor:{id:before},skip:1}:{})
  });
  const page=entries.slice(0,25);
  res.json({entries:page,next:entries.length>25?page.at(-1)?.id:null});
});
const text = z.string().trim().min(2).max(120);
const photo=z.string().refine(path=>/^\/images\/stay-[1-3]\.webp$/.test(path)||uploadPath.test(path),'Choose a supported property photo');
const reasonText=z.string().trim().min(3).max(300);
const managedRoles:('CUSTOMER'|'OWNER')[]=['CUSTOMER','OWNER'];
const accountFields={...publicUser,phone:true,suspendedAt:true,deletedAt:true} as const;
const phone=z.string().regex(/^(?:\+20|0)1[0125]\d{8}$/);
const hostingAccount={...activeAccount,OR:[{role:'OWNER' as const},{role:'CUSTOMER' as const,verified:true,hostApplication:{status:'APPROVED' as const}}]};
const editableByOwner=['DRAFT','REJECTED','UNPUBLISHED'] as const;
const video=z.string().regex(uploadPath).nullable().optional();
const listing = z.object({
  name:text,nameAr:text,description:z.string().trim().min(10).max(2000),descriptionAr:z.string().trim().min(10).max(2000),
  compoundId:text,type:z.enum(types),capacity:z.number().int().min(1).max(30),
  bedrooms:z.number().int().min(0).max(20),bathrooms:z.number().int().min(1).max(20),
  nightly:z.number().int().min(100).max(70000000),amenities:z.array(text).max(20),
  minNights:z.number().int().min(1).max(30).optional(),maxNights:z.number().int().min(1).max(30).optional(),
  cancellationPolicy:z.enum(cancellationPolicies).default('MODERATE'),
  image:photo.default('/images/stay-1.webp'),gallery:z.array(photo).max(7).default([]),video,
  sizeSqm:z.number().int().min(1).max(100000).nullable().optional(),condition:z.enum(['Any group','Families only']).optional()
});
management.get('/owner/listing-progress',async(req,res)=>{
  const owner=await actor(req,'OWNER');
  res.json(await db.listingProgress.findUnique({where:{ownerId:owner.id}}));
});
management.put('/owner/listing-progress',async(req,res)=>{
  const owner=await actor(req,'OWNER');
  const data=z.object({
    key:z.uuid(),propertyId:z.string().max(100).nullable(),step:z.number().int().min(0).max(5),
    values:z.partialRecord(z.enum(['name','nameAr','description','descriptionAr','type','compoundId','capacity','bedrooms','bathrooms','nightly','minNights','maxNights','amenities','image','cancellationPolicy','sizeSqm','condition']),z.string().max(2400)),
    photos:z.array(photo).max(8),video
  }).parse(req.body);
  if(data.propertyId)assert(await db.property.findFirst({where:{id:data.propertyId,ownerId:owner.id,status:{in:[...editableByOwner]}}}),404,'Editable listing not found');
  await Promise.all([...data.photos.map(path=>assertPhoto(path,owner.id)),assertVideo(data.video,owner.id)]);
  res.json(await db.listingProgress.upsert({where:{ownerId:owner.id},create:{...data,ownerId:owner.id},update:data}));
});
management.delete('/owner/listing-progress/:key',async(req,res)=>{
  const owner=await actor(req,'OWNER');
  await db.listingProgress.deleteMany({where:{ownerId:owner.id,key:req.params.key}});
  res.json({ok:true});
});
management.get('/owner/properties',async (req,res) => {
  const user = await actor(req,'OWNER');
  res.json(await db.property.findMany({where:{ownerId:user.id,status:req.query.archived==='true'?'ARCHIVED':{not:'ARCHIVED'}},include:{...propertyInclude,blackouts:true},orderBy:{createdAt:'desc'}}));
});
management.post('/owner/properties',async (req,res) => {
  const user = await actor(req,'OWNER');
  const {creationKey,...data} = listing.extend({creationKey:z.uuid().optional()}).parse(req.body);
  if(creationKey){
    const existing=await db.property.findUnique({where:{ownerId_creationKey:{ownerId:user.id,creationKey}}});
    if(existing){res.status(200).json(existing);return;}
  }
  assert((data.minNights??1)<=(data.maxNights??30),400,'Minimum stay cannot exceed maximum stay');
  await Promise.all([data.image,...(data.gallery??[])].map(image=>assertPhoto(image,user.id)));
  await assertVideo(data.video,user.id);
  checkPublicText(data.name,data.nameAr,data.description,data.descriptionAr,...data.amenities);
  assert(await db.compound.findFirst({where:{id:data.compoundId,destination:{enabled:true}}}),400,'Choose a compound in an available destination');
  const saved=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const existing=creationKey?await tx.property.findUnique({where:{ownerId_creationKey:{ownerId:user.id,creationKey}}}):null;
    if(existing)return {property:existing,created:false};
    const property=await tx.property.create({data:{...data,ownerId:user.id,creationKey}});
    if(creationKey)await tx.listingProgress.deleteMany({where:{ownerId:user.id,key:creationKey}});
    return {property,created:true};
  });
  res.status(saved.created?201:200).json(saved.property);
});
const listingChanges=listing.partial().extend({image:photo.optional(),gallery:z.array(photo).max(7).optional(),cancellationPolicy:z.enum(cancellationPolicies).optional()});
async function validateListing(data:z.infer<typeof listingChanges>,ownerId:string) {
  if(data.minNights!==undefined||data.maxNights!==undefined){
    assert(data.minNights!==undefined&&data.maxNights!==undefined&&data.minNights<=data.maxNights,400,'Provide both stay limits with the minimum at or below the maximum');
  }
  await Promise.all([data.image,...(data.gallery??[])].map(image=>assertPhoto(image,ownerId)));
  await assertVideo(data.video,ownerId);
  checkPublicText(data.name??'',data.nameAr??'',data.description??'',data.descriptionAr??'',...(data.amenities??[]));
}
management.patch(['/owner/properties/:id','/admin/properties/:id'],async(req,res)=>{
  const adminRoute=req.path.startsWith('/admin/');
  const user=await actor(req,adminRoute?'ADMIN':'OWNER');
  const {reason,...data}=listingChanges.extend({reason:adminRoute?reasonText:reasonText.optional()}).parse(req.body);
  const id=z.string().min(1).max(100).parse(req.params.id);
  await db.$transaction(async tx=>{
    await lockProperty(tx,id);
    const property=await tx.property.findFirst({where:{id,...(adminRoute?{}:{ownerId:user.id})}});
    assert(property,404,'Listing not found');
    assert(adminRoute?property.status!=='ARCHIVED':editableByOwner.some(status=>status===property.status),409,'Unpublish the listing before editing it');
    await validateListing(data,property.ownerId);
    if(data.compoundId&&data.compoundId!==property.compoundId){
      assert(!await tx.booking.findFirst({where:{propertyId:id},select:{id:true}}),409,'Location cannot change after a booking has been recorded');
      assert(await tx.compound.findFirst({where:{id:data.compoundId,destination:{enabled:true}}}),400,'Choose a compound in an available destination');
    }
    if(data.capacity!==undefined)assert(!await tx.booking.findFirst({
      where:{propertyId:id,guests:{gt:data.capacity},...blockingReservations()},select:{id:true}
    }),409,'Guest capacity would conflict with an existing reservation');
    const updated=await tx.property.update({where:{id},data:{
      ...data,...(!adminRoute&&property.status==='UNPUBLISHED'?{status:'DRAFT',verified:false}:{})
    }});
    if(adminRoute)await tx.adminAudit.create({data:{actorId:user.id,resourceId:id,action:'PROPERTY_UPDATED',reason,
      details:{fields:Object.keys(data),before:{nightly:property.nightly,capacity:property.capacity,compoundId:property.compoundId},
        after:{nightly:updated.nightly,capacity:updated.capacity,compoundId:updated.compoundId}}}});
  });
  res.json({ok:true});
});
management.post('/admin/properties',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {ownerEmail,reason,...data}=listing.extend({ownerEmail:accountEmail,reason:reasonText}).parse(req.body);
  const owner=await db.user.findFirst({where:{email:ownerEmail,...hostingAccount},select:{id:true}});
  assert(owner,404,'Eligible owner account not found');
  await validateListing({...data,minNights:data.minNights??1,maxNights:data.maxNights??30},owner.id);
  assert(await db.compound.findFirst({where:{id:data.compoundId,destination:{enabled:true}}}),400,'Choose a compound in an available destination');
  const property=await db.$transaction(async tx=>{
    const saved=await tx.property.create({data:{...data,ownerId:owner.id}});
    await tx.adminAudit.create({data:{actorId:admin.id,resourceId:saved.id,action:'PROPERTY_CREATED',reason,details:{ownerId:owner.id,status:saved.status}}});
    return saved;
  });
  res.status(201).json(property);
});
management.post('/owner/properties/:id/duplicate',async (req,res)=>{
  const user=await actor(req,'OWNER');
  const property=await db.property.findFirst({where:{id:req.params.id,ownerId:user.id,status:{not:'ARCHIVED'}},select:{
    name:true,nameAr:true,description:true,descriptionAr:true,type:true,condition:true,compoundId:true,
    capacity:true,bedrooms:true,bathrooms:true,nightly:true,minNights:true,maxNights:true,image:true,gallery:true,video:true,sizeSqm:true,amenities:true,cancellationPolicy:true
  }});
  assert(property,404,'Listing not found');
  res.status(201).json(await db.property.create({data:{...property,ownerId:user.id}}));
});
management.post(['/owner/properties/:id/archive','/admin/properties/:id/archive','/owner/properties/:id/restore','/admin/properties/:id/restore'],async(req,res)=>{
  const adminRoute=req.path.startsWith('/admin/');
  const user=await actor(req,adminRoute?'ADMIN':'OWNER');
  const reason=adminRoute?z.object({reason:reasonText}).parse(req.body).reason:undefined;
  const restoring=req.path.endsWith('/restore');
  const id=z.string().min(1).max(100).parse(req.params.id);
  await db.$transaction(async tx=>{
    await lockProperty(tx,id);
    const property=await tx.property.findFirst({where:{id,...(adminRoute?{}:{ownerId:user.id})},select:{status:true}});
    assert(property,404,'Listing not found');
    if(restoring)assert(property.status==='ARCHIVED',409,'Only deleted listings can be restored');
    else {
      if(property.status==='ARCHIVED')return;
      assert(!await tx.booking.findFirst({where:{propertyId:id,...blockingReservations()},select:{id:true}}),
        409,'Resolve active bookings before deleting this listing');
    }
    const status=restoring?'DRAFT':'ARCHIVED';
    await tx.property.update({where:{id},data:{status,...(restoring?{verified:false}:{})}});
    if(adminRoute)await tx.adminAudit.create({data:{actorId:user.id,resourceId:id,
      action:restoring?'PROPERTY_RESTORED':'PROPERTY_DELETED',reason,details:{from:property.status,to:status}}});
  });
  res.json({ok:true});
});
management.put('/owner/properties/:id/publication',async(req,res)=>{
  const owner=await actor(req,'OWNER');
  const {published}=z.object({published:z.boolean()}).parse(req.body);
  assert(!published||owner.verified,403,'Complete owner verification first');
  const id=req.params.id;
  await db.$transaction(async tx=>{
    await lockProperty(tx,id);
    const property=await tx.property.findFirst({where:{id,ownerId:owner.id},select:{status:true}});
    assert(property,404,'Listing not found');
    const changed=await tx.property.updateMany({
      where:{id,status:published?'UNPUBLISHED':'PUBLISHED',...(published?{verified:true,owner:activeAccount,compound:{destination:{enabled:true}}}:{})},
      data:{status:published?'PUBLISHED':'UNPUBLISHED'}
    });
    assert(changed.count,409,'Listing is not eligible for this publication change');
  });
  res.json({ok:true});
});
management.post('/owner/properties/:id/submit',async (req,res) => {
  const user = await actor(req,'OWNER');
  assert(user.verified,403,'Complete owner verification first');
  const id=req.params.id;
  const admins=await db.$transaction(async tx=>{
    const result=await tx.property.updateMany({where:{id,ownerId:user.id,status:{in:['DRAFT','REJECTED']},compound:{destination:{enabled:true}}},data:{status:'REVIEW'}});
    assert(result.count,409,'This listing cannot be submitted');
    const recipients=await tx.user.findMany({where:{role:'ADMIN'},select:{id:true}});
    await tx.notification.createMany({data:recipients.map(({id:userId})=>({
      userId,category:'PROPERTY',propertyId:id,message:'A property is ready for review.',messageAr:'هناك عقار جاهز للمراجعة.'
    }))});
    return recipients;
  });
  admins.forEach(admin=>push(admin.id));
  res.json({ok:true});
});
management.post('/owner/properties/:id/blackouts',async (req,res) => {
  const user = await actor(req,'OWNER');
  const id = req.params.id;
  const dates = dateRange.parse(req.body);
  assert(dates.checkIn>=today(),400,'Choose current or future dates');
  const checkIn=new Date(dates.checkIn),checkOut=new Date(dates.checkOut);
  const blackout=await db.$transaction(async tx => {
    await lockProperty(tx,id);
    assert(await tx.property.findFirst({where:{id,ownerId:user.id,status:{not:'ARCHIVED'}}}),404,'Listing not found');
    await expire(tx,id);
    await free(tx,id,checkIn,checkOut);
    return tx.blackout.create({data:{propertyId:id,checkIn,checkOut}});
  });
  res.status(201).json(blackout);
});
management.delete('/owner/blackouts/:id',async (req,res) => {
  const user=await actor(req,'OWNER');
  const removed=await db.blackout.deleteMany({where:{id:req.params.id,property:{ownerId:user.id,status:{not:'ARCHIVED'}}}});
  assert(removed.count,404,'Calendar block not found');
  res.json({ok:true});
});
management.get('/admin/overview',async (req,res) => {
  await actor(req,'ADMIN');
  const [customers,owners,properties,bookings,deposit,commission,pending] = await Promise.all([
    db.user.count({where:{role:'CUSTOMER',deletedAt:null}}),db.user.count({where:hostingAccount}),
    db.property.count({where:{status:'PUBLISHED',owner:activeAccount}}),db.booking.groupBy({by:['status'],_count:{_all:true}}),
    db.payment.aggregate({where:{state:'CAPTURED'},_sum:{amount:true}}),
    db.ledger.aggregate({where:{account:{in:['platform_commission','platform_commission_refund']}},_sum:{amount:true}}),
    db.property.count({where:{status:'REVIEW'}})
  ]);
  res.json({customers,owners,properties,bookings,deposit:deposit._sum.amount??0,commission:-(commission._sum.amount??0),pending});
});
management.get('/admin/properties',async (req,res) => {
  await actor(req,'ADMIN');
  const {page,q,archived}=z.object({
    page:z.coerce.number().int().min(0).max(10000).optional(),
    q:z.string().trim().max(100).default(''),archived:z.enum(['true','false']).optional()
  }).parse(req.query);
  const status=archived==='true'?'ARCHIVED' as const:{not:'ARCHIVED' as const};
  const match={contains:q,mode:'insensitive' as const};
  const items=await db.property.findMany({
    where:{status,OR:q?[{id:q},{name:match},{nameAr:match}]:undefined},
    include:propertyInclude,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:page===undefined?undefined:page*25,
    take:page===undefined?100:26
  });
  res.json(page===undefined?items:{items:items.slice(0,25),more:items.length>25});
});
management.get('/managed-properties/:id',async(req,res)=>{
  const user=await actor(req);
  assert(user.role==='OWNER'||user.role==='ADMIN',403,'Property management access is restricted');
  const property=await db.property.findFirst({
    where:{id:req.params.id,...(user.role==='OWNER'?{ownerId:user.id}:{})},
    include:{...propertyInclude,owner:{select:{name:true}}}
  });
  assert(property,404,'Property unavailable');
  res.json(property);
});
management.get('/admin/reservations',async(req,res)=>{
  await actor(req,'ADMIN');
  const {page,q,status}=z.object({
    page:z.coerce.number().int().min(0).max(10000).default(0),q:z.string().trim().max(100).default(''),
    status:z.enum(['PENDING','REJECTED','AWAITING_PAYMENT','CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED','CANCELLED','EXPIRED']).optional()
  }).parse(req.query);
  const match={contains:q,mode:'insensitive' as const};
  const where={status,OR:q?[{id:q},{property:{name:match}},{property:{nameAr:match}}]:undefined};
  const pageSize=20;
  const [total,reservations]=await db.$transaction([
    db.booking.count({where}),
    db.booking.findMany({where,include:{property:{include:{compound:true}},payments:{include:{refund:true}}},
      orderBy:[{createdAt:'desc'},{id:'desc'}],skip:page*pageSize,take:pageSize})
  ]);
  res.json({total,reservations,pageSize});
});
management.get('/inventory/:id',async(req,res)=>{
  const user=await actor(req);
  assert(user.role==='OWNER'||user.role==='ADMIN',403,'Inventory access is restricted');
  const {checkIn,checkOut}=dateRange.parse(req.query);
  const overlap={checkIn:{lt:new Date(checkOut)},checkOut:{gt:new Date(checkIn)}};
  const inventory=await db.property.findFirst({
    where:{id:req.params.id,ownerId:user.role==='OWNER'?user.id:undefined},
    select:{
      blackouts:{where:overlap,select:{checkIn:true,checkOut:true}},
      bookings:{where:{...overlap,OR:[
        {status:{in:['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED']}},
        {status:'AWAITING_PAYMENT',deadline:{gt:new Date()}}
      ]},select:{id:true,checkIn:true,checkOut:true,status:true}}
    }
  });
  assert(inventory,404,'Listing not found');
  res.json(inventory);
});
management.post('/admin/properties/:id/moderate',async (req,res) => {
  const admin=await actor(req,'ADMIN');
  const {publish,reason} = z.object({publish:z.boolean(),reason:reasonText}).parse(req.body);
  const id=req.params.id;
  const ownerId=await db.$transaction(async tx=>{
    await lockProperty(tx,id);
    const current=await tx.property.findUnique({where:{id},select:{status:true}});
    const result=await tx.property.updateMany({where:{id,status:{in:['REVIEW','DRAFT']},...(publish?{owner:{...activeAccount,verified:true},compound:{destination:{enabled:true}}}:{})},data:{status:publish?'PUBLISHED':'REJECTED',verified:publish}});
    assert(result.count,409,'Listing is no longer eligible for this decision');
    const {ownerId}=await tx.property.findUniqueOrThrow({where:{id},select:{ownerId:true}});
    await tx.adminAudit.create({data:{actorId:admin.id,action:publish?'PROPERTY_PUBLISHED':'PROPERTY_REJECTED',resourceId:id,reason,details:{from:current?.status,to:publish?'PUBLISHED':'REJECTED'}}});
    await tx.notification.create({data:{
      userId:ownerId,category:'PROPERTY',propertyId:id,message:publish?'Your property was published.':'Your property submission was rejected. '+reason,
      messageAr:publish?'تم نشر عقارك.':'تم رفض طلب نشر عقارك. '+reason
    }});
    return ownerId;
  });
  push(ownerId);
  res.json({ok:true});
});
management.put('/admin/properties/:id/publication',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {published,reason}=z.object({published:z.boolean(),reason:z.string().trim().min(3).max(300)}).parse(req.body);
  const id=req.params.id;
  const from=published?'SUSPENDED':'PUBLISHED';
  const to=published?'PUBLISHED':'SUSPENDED';
  const ownerId=await db.$transaction(async tx=>{
    await lockProperty(tx,id);
    const changed=await tx.property.updateMany({
      where:{id,status:from,...(published?{owner:activeAccount,compound:{destination:{enabled:true}}}:{})},data:{status:to}
    });
    assert(changed.count,409,'Listing is not eligible for this publication change');
    const {ownerId}=await tx.property.findUniqueOrThrow({where:{id},select:{ownerId:true}});
    await tx.adminAudit.create({data:{actorId:admin.id,action:published?'PROPERTY_REPUBLISHED':'PROPERTY_SUSPENDED',resourceId:id,reason,details:{from,to}}});
    await tx.notification.create({data:{userId:ownerId,category:'PROPERTY',propertyId:id,
      message:published?'Your property was republished.':'Your property was suspended.',
      messageAr:published?'تمت إعادة نشر عقارك.':'تم تعليق عقارك.'
    }});
    return ownerId;
  });
  push(ownerId);
  res.json({ok:true});
});
management.get('/admin/users',async (req,res) => {
  await actor(req,'ADMIN');
  const select=accountFields;
  if(req.query.page===undefined){
    res.json(await db.user.findMany({where:{deletedAt:null},select,orderBy:{createdAt:'desc'},take:100}));
    return;
  }
  const data=z.object({
    page:z.coerce.number().int().min(0).max(10000),
    q:z.string().trim().max(100).default(''),
    role:z.enum(['CUSTOMER','OWNER','ADMIN']).optional(),
    sort:z.enum(['name','email']).default('name')
  }).parse(req.query);
  const match={contains:data.q,mode:'insensitive' as const};
  const where={deletedAt:req.query.deleted==='true'?{not:null}:null,role:data.role,OR:data.q?[{name:match},{email:match}]:undefined};
  const pageSize=12;
  const [total,accounts]=await db.$transaction([
    db.user.count({where}),
    db.user.findMany({where,select,orderBy:[{[data.sort]:'asc'},{id:'asc'}],skip:data.page*pageSize,take:pageSize})
  ]);
  res.json({total,accounts,pageSize});
});
management.get('/admin/users/:id/activity',async(req,res)=>{
  await actor(req,'ADMIN');
  const id=req.params.id;
  const account=await db.user.findFirst({where:{id,role:{in:['CUSTOMER','OWNER']}},select:{
    id:true,hostApplication:{select:{status:true}},identityReview:{select:{status:true}},
    properties:{select:{id:true,name:true,nameAr:true,status:true},orderBy:{createdAt:'desc'},take:30}
  }});
  assert(account,404,'Account not found');
  const select={id:true,status:true,checkIn:true,checkOut:true,total:true,
    property:{select:{name:true,nameAr:true}},
    payments:{select:{provider:true,state:true,amount:true,refund:{select:{state:true,amount:true}},payout:{select:{amount:true}}}},
    review:{select:{stars:true,comment:true}}
  } as const;
  const [travel,hosting]=await db.$transaction([
    db.booking.findMany({where:{customerId:id},select,orderBy:{createdAt:'desc'},take:30}),
    db.booking.findMany({where:{property:{ownerId:id}},select,orderBy:{createdAt:'desc'},take:30})
  ]);
  res.json({...account,travel,hosting});
});
management.put('/admin/users/:id/status',async (req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {suspended,reason}=z.object({suspended:z.boolean(),reason:z.string().trim().min(3).max(300)}).parse(req.body);
  const id=req.params.id;
  await db.$transaction(async tx=>{
    const changed=await tx.user.updateMany({
      where:{id,role:{in:managedRoles},deletedAt:null,suspendedAt:suspended?null:{not:null}},
      data:{suspendedAt:suspended?new Date():null}
    });
    assert(changed.count,409,'This account is not eligible for the requested change');
    if(suspended)await tx.session.deleteMany({where:{userId:id}});
    await tx.adminAudit.create({data:{actorId:admin.id,action:suspended?'ACCOUNT_SUSPENDED':'ACCOUNT_REACTIVATED',resourceId:id,reason,details:{suspended}}});
    await tx.notification.create({data:{
      userId:id,message:suspended?'Your account was suspended.':'Your account was reactivated.',
      messageAr:suspended?'تم تعليق حسابك.':'تمت إعادة تفعيل حسابك.'
    }});
  });
  push(id);
  res.json({ok:true});
});
management.post('/admin/users',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {password,reason,...data}=z.object({
    name:z.string().trim().min(2).max(100),email:accountEmail,phone:phone.optional(),
    role:z.enum(['CUSTOMER','OWNER']),password:accountPassword,reason:reasonText
  }).parse(req.body);
  const hash=await hashPassword(password);
  const account=await db.$transaction(async tx=>{
    const saved=await tx.user.create({data:{...data,password:hash},select:accountFields});
    await tx.adminAudit.create({data:{actorId:admin.id,resourceId:saved.id,action:'ACCOUNT_CREATED',reason,details:{role:saved.role}}});
    return saved;
  });
  res.status(201).json(account);
});
management.patch('/admin/users/:id/profile',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {reason,...data}=z.object({name:z.string().trim().min(2).max(100).optional(),phone:phone.nullable().optional(),reason:reasonText}).parse(req.body);
  assert(Object.keys(data).length,400,'Provide profile changes');
  const id=req.params.id;
  await db.$transaction(async tx=>{
    const changed=await tx.user.updateMany({where:{id,role:{in:managedRoles},deletedAt:null},data});
    assert(changed.count,404,'Account is not eligible for profile editing');
    await tx.adminAudit.create({data:{actorId:admin.id,action:'ACCOUNT_PROFILE_EDITED',resourceId:id,reason,details:{fields:Object.keys(data)}}});
  });
  res.json({ok:true});
});
management.put('/admin/users/:id/deletion',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {deleted,reason}=z.object({deleted:z.boolean(),reason:reasonText}).parse(req.body);
  const id=req.params.id;
  await db.$transaction(async tx=>{
    const changed=await tx.user.updateMany({
      where:{id,role:{in:managedRoles},deletedAt:deleted?null:{not:null}},
      data:{deletedAt:deleted?new Date():null}
    });
    assert(changed.count,409,'This account is not eligible for the requested change');
    if(deleted){
      assert(!await tx.booking.findFirst({where:{AND:[blockingReservations(),{OR:[{customerId:id},{property:{ownerId:id}}]}]},select:{id:true}}),
        409,'Resolve active bookings before deleting this account');
      await tx.session.deleteMany({where:{userId:id}});
    }
    await tx.adminAudit.create({data:{actorId:admin.id,resourceId:id,action:deleted?'ACCOUNT_DELETED':'ACCOUNT_RESTORED',reason,details:{deleted}}});
  });
  res.json({ok:true});
});
management.get('/admin/reviews',async(req,res)=>{
  await actor(req,'ADMIN');
  const page=z.coerce.number().int().min(0).max(10000).default(0).parse(req.query.page);
  const items=await db.review.findMany({where:{removedAt:req.query.removed==='true'?{not:null}:null},include:{
    property:{select:{name:true,nameAr:true}}
  },orderBy:{id:'desc'},skip:page*25,take:26});
  res.json({items:items.slice(0,25),more:items.length>25});
});
management.put('/admin/reviews/:id/moderation',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {removed,reason}=z.object({removed:z.boolean(),reason:reasonText}).parse(req.body);
  const id=req.params.id;
  await db.$transaction(async tx=>{
    const changed=await tx.review.updateMany({where:{id,removedAt:removed?null:{not:null}},data:{removedAt:removed?new Date():null}});
    assert(changed.count,409,'Review is not eligible for this decision');
    await tx.adminAudit.create({data:{actorId:admin.id,resourceId:id,action:removed?'REVIEW_REMOVED':'REVIEW_RESTORED',reason,details:{removed}}});
  });
  res.json({ok:true});
});
management.get('/admin/finances',async (req,res) => {
  await actor(req,'ADMIN');
  res.json(await db.payment.findMany({include:{entries:true,refund:true,booking:{select:{commission:true,total:true,checkedInAt:true,property:{select:{name:true}}}}},orderBy:{createdAt:'desc'},take:100}));
});

management.get('/admin/settings',async (req,res) => {
  await actor(req,'ADMIN');
  res.json(await settings());
});
management.put('/admin/settings',async (req,res) => {
  await actor(req,'ADMIN');
  const data=z.object({ownerApprovalHours:z.number().int().min(1).max(72),paymentHoldHours:z.number().int().min(1).max(48),budgetTolerance:z.number().int().min(0).max(10)}).parse(req.body);
  res.json(await db.platformSettings.update({where:{id:'marketplace'},data}));
});
