import { Router } from 'express';
import { z } from 'zod';
import { checkPublicText, db } from '../core.js';
import { actor } from './auth.js';

const slug=z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const name=z.string().trim().min(2).max(120);
const names=z.object({id:slug,name,nameAr:name});
const image=z.enum(['/images/north.webp','/images/sokhna.webp','/images/dine.webp','/images/sail.webp']);
export const places=Router();
places.get('/destinations',async(req,res)=>{
  await actor(req,'ADMIN');
  res.json(await db.destination.findMany({include:{compounds:true},orderBy:{name:'asc'}}));
});
places.put('/destinations/:id',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const description=z.string().trim().max(600).optional();
  const {reason,...data}=names.omit({id:true}).extend({
    image,enabled:z.boolean().optional(),description,descriptionAr:description,reason:z.string().trim().max(300).optional()
  }).parse(req.body);
  checkPublicText(data.name,data.nameAr,data.description??'',data.descriptionAr??'');
  const id=slug.parse(req.params.id);
  const [destination]=await db.$transaction([
    db.destination.upsert({where:{id},create:{id,...data},update:data}),
    db.adminAudit.create({data:{actorId:admin.id,action:'DESTINATION_SAVED',resourceId:id,reason}})
  ]);
  res.json(destination);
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
