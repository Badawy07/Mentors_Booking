import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assert, db } from '../core.js';
import { actor } from './auth.js';
import { normalizeImage } from './assets.js';
import { push } from './booking.js';

const fields={userId:true,legalName:true,status:true,note:true,updatedAt:true} as const;
function key(){
  const hex=process.env.IDENTITY_ENCRYPTION_KEY;
  assert(hex && /^[a-f\d]{64}$/i.test(hex),503,'Identity encryption is not configured');
  return Buffer.from(hex,'hex');
}
function seal(image:Buffer,scope:string){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(),iv).setAAD(Buffer.from(scope));
  const data=Buffer.concat([cipher.update(image),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]);
}
function unseal(value:Uint8Array,scope:string){
  const bytes=Buffer.from(value);
  const decipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28)).setAAD(Buffer.from(scope));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]);
}
const encoded=z.string().max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const verification=Router();
verification.get('/me',async(req,res)=>{
  const user=await actor(req);
  res.json(await db.identityReview.findUnique({where:{userId:user.id},select:fields}));
});
verification.post('/me',async(req,res)=>{
  const user=await actor(req);
  assert(user.role!=='ADMIN',403,'Administrator identity is provisioned separately');
  const input=z.object({legalName:z.string().trim().min(3).max(120),identity:encoded,authorization:encoded.optional()}).parse(req.body);
  assert(user.role!=='OWNER'||input.authorization,400,'Owners must provide proof of ownership or authorization');
  const identity=seal(await normalizeImage(Buffer.from(input.identity,'base64'),true),user.id+'/identity');
  const authorization=input.authorization?seal(await normalizeImage(Buffer.from(input.authorization,'base64'),true),user.id+'/authorization'):null;
  const item=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const existing=await tx.identityReview.findUnique({where:{userId:user.id},select:{status:true}});
    assert(!existing || ['REJECTED','RESUBMISSION_REQUIRED'].includes(existing.status),409,'An identity submission already exists');
    const data={legalName:input.legalName,identity,authorization,status:'PENDING',note:null};
    await tx.identityAudit.create({data:{subjectId:user.id,actorId:user.id,action:'SUBMITTED'}});
    return tx.identityReview.upsert({where:{userId:user.id},create:{...data,userId:user.id},update:data,select:fields});
  });
  res.status(201).json(item);
});
verification.get('/reviews',async(req,res)=>{
  await actor(req,'ADMIN');
  res.json(await db.identityReview.findMany({select:{...fields,user:{select:{role:true}}},orderBy:[{status:'desc'},{updatedAt:'desc'}],take:100}));
});
verification.get('/reviews/:id/:document',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const document=z.enum(['identity','authorization']).parse(req.params.document);
  const item=await db.identityReview.findUnique({where:{userId:req.params.id},select:{identity:true,authorization:true}});
  const data=item?.[document];
  assert(data,404,'Document unavailable');
  const image=unseal(data,req.params.id+'/'+document);
  await db.identityAudit.create({data:{subjectId:req.params.id,actorId:admin.id,action:'READ_'+document.toUpperCase()}});
  res.type('image/webp').set('Cross-Origin-Resource-Policy','same-origin').send(image);
});
verification.post('/reviews/:id',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {status,note}=z.object({status:z.enum(['APPROVED','REJECTED','RESUBMISSION_REQUIRED']),note:z.string().trim().max(300).optional()}).parse(req.body);
  assert(status==='APPROVED'||note,400,'Enter a reason for the decision');
  const userId=req.params.id;
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const update=await tx.identityReview.updateMany({where:{userId,status:'PENDING'},data:{status,note,identity:null,authorization:null}});
    assert(update.count===1,409,'The submission is no longer pending');
    await tx.user.update({where:{id:userId},data:{verified:status==='APPROVED'}});
    await tx.identityAudit.create({data:{subjectId:userId,actorId:admin.id,action:status}});
    await tx.notification.create({data:{userId,message:'An administrator reviewed your identity submission.',messageAr:'راجع أحد المشرفين طلب التحقق من هويتك.'}});
  });
  push(userId);
  res.json({status});
});

export async function purgeStaleIdentityDocuments(){
  const configured=Number(process.env.IDENTITY_RETENTION_DAYS??30);
  const days=Number.isInteger(configured)&&configured>=1&&configured<=90?configured:30;
  const olderThan=new Date(Date.now()-days*86400000);
  const candidates=await db.identityReview.findMany({where:{status:'PENDING',updatedAt:{lt:olderThan}},select:{userId:true},take:100});
  for(const {userId} of candidates){
    await db.$transaction(async tx=>{
      const result=await tx.identityReview.updateMany({where:{userId,status:'PENDING',updatedAt:{lt:olderThan}},data:{
        identity:null,authorization:null,status:'RESUBMISSION_REQUIRED',note:'The document retention period elapsed. Please resubmit.'
      }});
      if(result.count)await tx.identityAudit.create({data:{subjectId:userId,actorId:'system',action:'RETENTION_PURGE'}});
    });
  }
}
