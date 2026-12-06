import express, { Router } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { assert, db } from '../core.js';
import { actor } from './auth.js';

export const imageTypes=['image/jpeg','image/png','image/webp'];
export const uploadBody=express.raw({type:imageTypes,limit:'5mb'});
const uuidPattern='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
export const uploadPath=new RegExp('^/api/media/('+uuidPattern+')$');
export async function normalizeImage(body: unknown, document = false) {
  assert(Buffer.isBuffer(body) && body.length>0,415,'Upload a JPEG, PNG or WebP image');
  try {
    const image=sharp(body,{limitInputPixels:16_000_000,failOn:'warning'});
    const info=await image.metadata();
    assert(['jpeg','png','webp'].includes(info.format??'') && (info.pages??1)===1,415,'Only single-frame photos are supported');
    const size=document?2600:1800;
    return await image.rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true}).webp({quality:document?90:82}).toBuffer();
  } catch {
    assert(false,422,'The file could not be decoded as a supported image');
  }
}
export async function assertPhoto(image:string|undefined,ownerId:string) {
  if (!image || !image.startsWith('/api/')) return;
  const id=uploadPath.exec(image)?.[1];
  assert(id && await db.mediaAsset.findFirst({where:{id,ownerId},select:{id:true}}),400,'Choose a photo you uploaded');
}
export const media=Router();
media.post('/',async(req,res,next)=>{
  const user=await actor(req,'OWNER');
  res.locals.uploader=user.id;next();
},uploadBody,async(req,res)=>{
  const content=await normalizeImage(req.body);
  const id=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${res.locals.uploader} FOR UPDATE`;
    assert(await tx.mediaAsset.count({where:{ownerId:res.locals.uploader}})<60,409,'You have reached the local photo limit');
    const asset=await tx.mediaAsset.create({data:{ownerId:res.locals.uploader,content},select:{id:true}});
    return asset.id;
  });
  res.status(201).json({url:'/api/media/'+id});
});
media.get('/:id',async(req,res)=>{
  const id=z.uuid().parse(req.params.id);
  const url='/api/media/'+id;
  const asset=await db.mediaAsset.findUnique({where:{id}});
  assert(asset,404,'Photo unavailable');
  if (!await db.property.findFirst({where:{status:'PUBLISHED',OR:[{image:url},{gallery:{has:url}}]},select:{id:true}})){
    const user=await actor(req);
    assert(user.role==='ADMIN' || user.id===asset.ownerId,404,'Photo unavailable');
  }
  res.type('image/webp').set('Cross-Origin-Resource-Policy','same-origin').send(Buffer.from(asset.content));
});
