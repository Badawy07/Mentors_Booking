import { Router } from 'express';
import { z } from 'zod';
import { assert, checkPublicText, dateRange, db, propertyInclude, publicUser, settings, today } from '../core.js';
import { actor } from './auth.js';
import { expire, free, lockProperty } from './booking.js';
import { types } from './catalog.js';
import { assertPhoto, uploadPath } from './assets.js';
import { cancellationPolicies } from './refund.js';

export const management = Router();
const text = z.string().trim().min(2).max(120);
const photo=z.string().refine(path=>/^\/images\/stay-[1-3]\.webp$/.test(path)||uploadPath.test(path),'Choose a supported property photo');
const listing = z.object({
  name:text,nameAr:text,description:z.string().trim().min(10).max(2000),descriptionAr:z.string().trim().min(10).max(2000),
  compoundId:text,type:z.enum(types),capacity:z.number().int().min(1).max(30),
  bedrooms:z.number().int().min(0).max(20),bathrooms:z.number().int().min(1).max(20),
  nightly:z.number().int().min(100).max(70000000),amenities:z.array(text).max(20),
  cancellationPolicy:z.enum(cancellationPolicies).default('MODERATE'),
  image:photo.default('/images/stay-1.webp'),gallery:z.array(photo).max(7).default([])
});
management.get('/owner/properties',async (req,res) => {
  const user = await actor(req,'OWNER');
  res.json(await db.property.findMany({where:{ownerId:user.id},include:{...propertyInclude,blackouts:true},orderBy:{createdAt:'desc'}}));
});
management.post('/owner/properties',async (req,res) => {
  const user = await actor(req,'OWNER');
  const data = listing.parse(req.body);
  await Promise.all([data.image,...(data.gallery??[])].map(image=>assertPhoto(image,user.id)));
  checkPublicText(data.name,data.nameAr,data.description,data.descriptionAr,...data.amenities);
  assert(await db.compound.findUnique({where:{id:data.compoundId}}),400,'Choose an existing compound');
  res.status(201).json(await db.property.create({data:{...data,ownerId:user.id}}));
});
management.patch('/owner/properties/:id',async (req,res) => {
  const user = await actor(req,'OWNER');
  const data = listing.partial().omit({compoundId:true}).parse(req.body);
  if (!Object.hasOwn(req.body,'image')) delete data.image;
  if (!Object.hasOwn(req.body,'gallery')) delete data.gallery;
  if (!Object.hasOwn(req.body,'cancellationPolicy')) delete data.cancellationPolicy;
  await Promise.all([data.image,...(data.gallery??[])].map(image=>assertPhoto(image,user.id)));
  checkPublicText(data.name??'',data.nameAr??'',data.description??'',data.descriptionAr??'',...(data.amenities??[]));
  const update = await db.property.updateMany({where:{id:req.params.id,ownerId:user.id,status:{in:['DRAFT','REJECTED']}},data});
  assert(update.count,409,'Only your draft or rejected listings can be edited');
  res.json({ok:true});
});
management.post('/owner/properties/:id/submit',async (req,res) => {
  const user = await actor(req,'OWNER');
  assert(user.verified,403,'Complete owner verification first');
  const result = await db.property.updateMany({where:{id:req.params.id,ownerId:user.id,status:{in:['DRAFT','REJECTED']}},data:{status:'REVIEW'}});
  assert(result.count,409,'This listing cannot be submitted');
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
    assert(await tx.property.findFirst({where:{id,ownerId:user.id}}),404,'Listing not found');
    await expire(tx,id);
    await free(tx,id,checkIn,checkOut);
    return tx.blackout.create({data:{propertyId:id,checkIn,checkOut}});
  });
  res.status(201).json(blackout);
});
management.delete('/owner/blackouts/:id',async (req,res) => {
  const user=await actor(req,'OWNER');
  const removed=await db.blackout.deleteMany({where:{id:req.params.id,property:{ownerId:user.id}}});
  assert(removed.count,404,'Calendar block not found');
  res.json({ok:true});
});
management.get('/admin/overview',async (req,res) => {
  await actor(req,'ADMIN');
  const [customers,owners,properties,bookings,deposit,commission,pending] = await Promise.all([
    db.user.count({where:{role:'CUSTOMER'}}),db.user.count({where:{role:'OWNER'}}),
    db.property.count({where:{status:'PUBLISHED'}}),db.booking.groupBy({by:['status'],_count:{_all:true}}),
    db.payment.aggregate({where:{state:'CAPTURED'},_sum:{amount:true}}),
    db.ledger.aggregate({where:{account:{in:['platform_commission','platform_commission_refund']}},_sum:{amount:true}}),
    db.property.count({where:{status:'REVIEW'}})
  ]);
  res.json({customers,owners,properties,bookings,deposit:deposit._sum.amount??0,commission:-(commission._sum.amount??0),pending});
});
management.get('/admin/properties',async (req,res) => {
  await actor(req,'ADMIN');
  res.json(await db.property.findMany({include:propertyInclude,orderBy:{createdAt:'desc'},take:100}));
});
management.post('/admin/properties/:id/moderate',async (req,res) => {
  await actor(req,'ADMIN');
  const {publish} = z.object({publish:z.boolean()}).parse(req.body);
  const result=await db.property.updateMany({where:{id:req.params.id,status:'REVIEW'},data:{status:publish?'PUBLISHED':'REJECTED',verified:publish}});
  assert(result.count,409,'Listing is no longer under review');
  res.json({ok:true});
});
management.get('/admin/users',async (req,res) => {
  await actor(req,'ADMIN');
  res.json(await db.user.findMany({select:publicUser,orderBy:{createdAt:'desc'},take:100}));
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
