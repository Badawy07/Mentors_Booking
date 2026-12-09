import express, { Router } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { publicListing, assert, db } from '../core.js';
import { actor } from './auth.js';
import { execFile } from 'node:child_process';
import { mkdtemp,rmdir,unlink,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

export const imageTypes=['image/jpeg','image/png','image/webp'];
export const videoTypes=['video/mp4'];
const run=promisify(execFile);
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
  assert(id && await db.mediaAsset.findFirst({where:{id,ownerId,mimeType:'image/webp'},select:{id:true}}),400,'Choose a photo you uploaded');
}
export async function assertVideo(video:string|null|undefined,ownerId:string) {
  if(!video)return;
  const id=uploadPath.exec(video)?.[1];
  assert(id&&await db.mediaAsset.findFirst({where:{id,ownerId,mimeType:'video/mp4'},select:{id:true}}),400,'Choose a video you uploaded');
}
async function validateVideo(content:unknown){
  assert(Buffer.isBuffer(content)&&content.length>16&&content.toString('ascii',4,8)==='ftyp',415,'Upload an MP4 video');
  const folder=await mkdtemp(join(tmpdir(),'mentors-video-'));
  const file=join(folder,'upload.mp4');
  try{
    await writeFile(file,content);
    const {stdout}=await run(process.env.FFPROBE_PATH||'ffprobe',[
      '-v','error','-protocol_whitelist','file','-f','mov','-count_packets','-show_entries',
      'stream=codec_type,codec_name,width,height,nb_read_packets:format=duration','-of','json',file
    ],{timeout:5000,maxBuffer:64*1024,windowsHide:true});
    const result=JSON.parse(stdout);
    const track=result.streams?.find((item:{codec_type:string})=>item.codec_type==='video');
    const duration=Number(result.format?.duration);
    assert(track?.codec_name==='h264'&&track.width>0&&track.height>0&&track.width<=3840&&track.height<=2160&&Number(track.nb_read_packets)>0&&duration>0&&duration<=180,422,'Use an H.264 MP4 up to 4K and three minutes');
  }catch(error){
    if((error as NodeJS.ErrnoException).code==='ENOENT')assert(false,503,'Video validation is unavailable. Configure FFPROBE_PATH on the API server.');
    assert(false,422,'Could not validate this MP4 video');
  }finally{await unlink(file).catch(()=>{});await rmdir(folder).catch(()=>{});}
}
export const media=Router();
media.post('/homepage',async(req,res,next)=>{
  const admin=await actor(req,'ADMIN');
  res.locals.uploader=admin.id;next();
},uploadBody,async(req,res)=>{
  const content=await normalizeImage(req.body);
  const id=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${res.locals.uploader} FOR UPDATE`;
    assert(await tx.mediaAsset.count({where:{ownerId:res.locals.uploader,mimeType:'image/webp'}})<60,409,'You have reached the local photo limit');
    return (await tx.mediaAsset.create({data:{ownerId:res.locals.uploader,content},select:{id:true}})).id;
  });
  res.status(201).json({url:'/api/media/'+id});
});
media.post('/video',async(req,res,next)=>{
  const user=await actor(req,'OWNER');
  res.locals.uploader=user.id;next();
},express.raw({type:videoTypes,limit:'25mb'}),async(req,res)=>{
  await validateVideo(req.body);
  const asset=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${res.locals.uploader} FOR UPDATE`;
    assert(await tx.mediaAsset.count({where:{ownerId:res.locals.uploader,mimeType:'video/mp4'}})<12,409,'You have reached the local video limit');
    return tx.mediaAsset.create({data:{ownerId:res.locals.uploader,content:req.body,mimeType:'video/mp4'},select:{id:true}});
  });
  res.status(201).json({url:'/api/media/'+asset.id});
});
media.post('/',async(req,res,next)=>{
  const user=await actor(req,'OWNER');
  res.locals.uploader=user.id;next();
},uploadBody,async(req,res)=>{
  const content=await normalizeImage(req.body);
  const id=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${res.locals.uploader} FOR UPDATE`;
    assert(await tx.mediaAsset.count({where:{ownerId:res.locals.uploader,mimeType:'image/webp'}})<60,409,'You have reached the local photo limit');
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
  const onHomepage=asset.mimeType==='image/webp'&&await db.homepageContent.findFirst({where:{OR:[{image:url},{sections:{path:['backgroundImage'],equals:url}}]},select:{id:true}});
  if (!onHomepage&&!await db.property.findFirst({where:{...publicListing,OR:[{image:url},{gallery:{has:url}},{video:url}]},select:{id:true}})){
    const user=await actor(req);
    assert(user.role==='ADMIN' || user.id===asset.ownerId,404,'Photo unavailable');
  }
  const content=Buffer.from(asset.content);
  res.type(asset.mimeType).set('Cross-Origin-Resource-Policy','same-origin');
  if(asset.mimeType==='video/mp4'){
    res.set('Accept-Ranges','bytes');
    if(req.headers.range){
      const ranges=req.range(content.length);
      if(!Array.isArray(ranges)||ranges.type!=='bytes'||ranges.length!==1){
        res.status(416).set('Content-Range','bytes */'+content.length).end();return;
      }
      const [{start,end}]=ranges;
      res.status(206).set('Content-Range',`bytes ${start}-${end}/${content.length}`).send(content.subarray(start,end+1));return;
    }
  }
  res.send(content);
});
