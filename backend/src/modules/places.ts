import { Router } from 'express';
import { z } from 'zod';
import { checkPublicText, db } from '../core.js';
import { actor } from './auth.js';

const slug=z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const name=z.string().trim().min(2).max(120);
const names=z.object({id:slug,name,nameAr:name});
const image=z.enum(['/images/north.webp','/images/sokhna.webp','/images/dine.webp','/images/sail.webp']);
export const places=Router();
places.put('/destinations/:id',async(req,res)=>{
  await actor(req,'ADMIN');
  const data=names.omit({id:true}).extend({image}).parse(req.body);
  checkPublicText(data.name,data.nameAr);
  const id=slug.parse(req.params.id);
  res.json(await db.destination.upsert({where:{id},create:{id,...data},update:data}));
});
places.put('/compounds/:id',async(req,res)=>{
  await actor(req,'ADMIN');
  const data=names.omit({id:true}).extend({destinationId:slug}).parse(req.body);
  checkPublicText(data.name,data.nameAr);
  const id=slug.parse(req.params.id);
  res.json(await db.compound.upsert({where:{id},create:{id,...data},update:{name:data.name,nameAr:data.nameAr}}));
});
places.put('/experiences/:id',async(req,res)=>{
  await actor(req,'ADMIN');
  const data=names.omit({id:true}).extend({
    destinationId:slug,kind:z.enum(['restaurant','event','activity']),price:z.number().int().min(0).max(100000000),image
  }).parse(req.body);
  checkPublicText(data.name,data.nameAr);
  const id=slug.parse(req.params.id);
  res.json(await db.experience.upsert({where:{id},create:{id,...data},update:data}));
});
