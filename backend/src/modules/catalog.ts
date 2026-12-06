import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { assert, dateRange, db, propertyInclude, settings, today } from '../core.js';
import { actor } from './auth.js';

export const types = ['Chalet','Villa','Apartment','Duplex','Penthouse','Studio','Beach house'] as const;
const filter = z.object({
  destination: z.string().max(80).optional(), compound: z.string().max(80).optional(),
  guests: z.coerce.number().int().min(1).max(30).optional(), budget: z.coerce.number().int().positive().max(1000000).optional(),
  type: z.enum(types).optional(), checkIn: z.iso.date().optional(), checkOut: z.iso.date().optional(),
  minBudget:z.coerce.number().int().min(1).max(1000000).optional(),
  totalBudget:z.coerce.number().int().min(1).max(30000000).optional(),
  bedrooms:z.coerce.number().int().min(0).max(20).optional(),
  bathrooms:z.coerce.number().int().min(1).max(20).optional(),
  amenities:z.string().max(250).optional(),
  verified:z.enum(['true','false']).optional(),
  strict:z.enum(['true','false']).optional(),
  sort: z.enum(['low','high','recent']).default('recent'), q: z.string().trim().max(100).optional()
});

export const catalog = Router();
catalog.get('/destinations', async (_req,res) => res.json(await db.destination.findMany({include:{compounds:true},orderBy:{name:'desc'}})));
catalog.get('/experiences', async (req,res) => {
  const data = z.object({destination:z.string().optional(), kind:z.enum(['restaurant','event','activity']).optional()}).parse(req.query);
  res.json(await db.experience.findMany({where:{destinationId:data.destination,kind:data.kind},orderBy:{name:'asc'}}));
});
catalog.get('/properties', async (req,res) => {
  const f = filter.parse(req.query);
  const where: Prisma.PropertyWhereInput = {
    status:'PUBLISHED', compoundId:f.compound, compound:f.destination ? {destinationId:f.destination} : undefined,
    bedrooms:f.bedrooms===undefined?undefined:{gte:f.bedrooms},
    bathrooms:f.bathrooms===undefined?undefined:{gte:f.bathrooms},
    amenities:f.amenities?{hasEvery:f.amenities.split(',')}:undefined,
    verified:f.verified==='true'?true:undefined,
    type:f.type, capacity:f.guests ? {gte:f.guests} : undefined,
    OR:f.q ? ['name','nameAr','description'].map(key => ({[key]:{contains:f.q,mode:'insensitive'}})) : undefined
  };
  if (f.checkIn || f.checkOut) {
    const dates = dateRange.parse(f);
    assert(dates.checkIn >= today(),400,'Check-in must be today or later');
    const span = {checkIn:{lt:new Date(dates.checkOut)},checkOut:{gt:new Date(dates.checkIn)}};
    where.blackouts = {none:span};
    where.bookings = {none:{...span,OR:[{status:{in:['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED']}},{status:'AWAITING_PAYMENT',deadline:{gt:new Date()}}]}};
  }
  const nights = f.checkIn && f.checkOut ? (Date.parse(f.checkOut)-Date.parse(f.checkIn))/86400000 : null;
  assert(!f.totalBudget || nights,400,'Choose dates for a total accommodation budget');
  const nightlyMax = f.budget ? f.budget * 100 : Infinity;
  const totalMax = f.totalBudget && nights ? Math.floor(f.totalBudget * 100 / nights) : Infinity;
  const max = Math.min(nightlyMax,totalMax);
  const tolerance = f.strict==='true' || !Number.isFinite(max) ? 0 : (await settings()).budgetTolerance;
  const orderBy = f.sort === 'recent' ? {createdAt:'desc' as const} : {nightly:f.sort === 'low' ? 'asc' as const : 'desc' as const};
  const properties = await db.property.findMany({where:{...where,nightly:{gte:f.minBudget ? f.minBudget*100:undefined,lte:Number.isFinite(max)?max:undefined}},include:propertyInclude,orderBy:[orderBy,{id:'asc'}],take:80,omit:{ownerId:true}});
  const alternatives = tolerance && properties.length < 4 ? await db.property.findMany({
    where:{...where,nightly:{gt:max,lte:Math.floor(max*(100+tolerance)/100)}},include:propertyInclude,orderBy:{nightly:'asc'},take:4,omit:{ownerId:true}
  }) : [];
  res.json({properties,alternatives});
});
catalog.get('/properties/:id',async (req,res) => {
  const property = await db.property.findFirst({where:{id:req.params.id,status:'PUBLISHED'},include:propertyInclude,omit:{ownerId:true}});
  assert(property,404,'Stay not found');
  res.json(property);
});
catalog.get('/favorites',async (req,res) => {
  const user = await actor(req,'CUSTOMER');
  res.json((await db.favorite.findMany({where:{userId:user.id,property:{status:'PUBLISHED'}},include:{property:{include:propertyInclude,omit:{ownerId:true}}}})).map(f => f.property));
});
catalog.put('/favorites/:id',async (req,res) => {
  const user = await actor(req,'CUSTOMER');
  const {saved} = z.object({saved:z.boolean()}).parse(req.body);
  const propertyId = req.params.id;
  if (saved) {
    assert(await db.property.findFirst({where:{id:propertyId,status:'PUBLISHED'}}),404,'Stay not found');
    await db.favorite.upsert({where:{userId_propertyId:{userId:user.id,propertyId}},create:{userId:user.id,propertyId},update:{}});
  } else await db.favorite.deleteMany({where:{userId:user.id,propertyId}});
  res.json({saved});
});
