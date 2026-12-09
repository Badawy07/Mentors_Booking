import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assert, db } from '../core.js';
import { actor } from './auth.js';
import { normalizeImage } from './assets.js';
import { activeAdministratorIds, push } from './booking.js';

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
const hostFields={userId:true,status:true,note:true,updatedAt:true} as const;
verification.get('/host/me',async(req,res)=>{
  const user=await actor(req,'CUSTOMER');
  assert(user.accountRole==='CUSTOMER',403,'Hosting is already available for this account');
  res.json(await db.hostApplication.findUnique({where:{userId:user.id},select:hostFields}));
});
verification.post('/host/me',async(req,res)=>{
  const user=await actor(req,'CUSTOMER');
  assert(user.accountRole==='CUSTOMER'&&user.verified,403,'Complete customer identity verification first');
  const {authorization}=z.object({authorization:encoded}).parse(req.body);
  const encrypted=seal(await normalizeImage(Buffer.from(authorization,'base64'),true),user.id+'/host-authorization');
  const {application,recipients}=await db.$transaction(async tx=>{
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id = ${user.id} AND verified AND "suspendedAt" IS NULL FOR UPDATE`;
    assert(rows.length,403,'Complete customer identity verification first');
    const current=await tx.hostApplication.findUnique({where:{userId:user.id},select:{status:true}});
    assert(!current||['REJECTED','RESUBMISSION_REQUIRED'].includes(current.status),409,'A host application is already active');
    const data={status:'PENDING',authorization:encrypted,note:null};
    const application=await tx.hostApplication.upsert({where:{userId:user.id},create:{...data,userId:user.id},update:data,select:hostFields});
    await tx.identityAudit.create({data:{subjectId:user.id,actorId:user.id,action:'HOST_SUBMITTED'}});
    const recipients=await activeAdministratorIds(tx);
    await tx.notification.createMany({data:recipients.map(userId=>({
      id:`host:${user.id}:${application.updatedAt.getTime()}:${userId}`,userId,category:'HOST',message:'A same-account host application needs review.',messageAr:'يوجد طلب استضافة يحتاج إلى مراجعة.'
    }))});
    return {application,recipients};
  });
  recipients.forEach(push);
  res.status(201).json(application);
});
verification.get('/host/reviews',async(req,res)=>{
  await actor(req,'ADMIN');
  res.json(await db.hostApplication.findMany({select:{...hostFields,user:{select:{name:true,email:true}}},orderBy:{updatedAt:'desc'},take:100}));
});
verification.get('/host/reviews/:id/authorization',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const application=await db.hostApplication.findUnique({where:{userId:req.params.id},select:{authorization:true}});
  assert(application?.authorization,404,'Document unavailable');
  const image=unseal(application.authorization,req.params.id+'/host-authorization');
  await db.identityAudit.create({data:{subjectId:req.params.id,actorId:admin.id,action:'HOST_READ_AUTHORIZATION'}});
  res.type('image/webp').set('Cross-Origin-Resource-Policy','same-origin').send(image);
});
verification.post('/host/reviews/:id',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {status,note}=z.object({status:z.enum(['APPROVED','REJECTED','RESUBMISSION_REQUIRED']),note:z.string().trim().max(300).optional()}).parse(req.body);
  assert(status==='APPROVED'||note,400,'Enter a reason for the decision');
  const userId=req.params.id;
  await db.$transaction(async tx=>{
    const user=await tx.$queryRaw<{verified:boolean;suspendedAt:Date|null}[]>`SELECT verified, "suspendedAt" FROM "User" WHERE id = ${userId} FOR UPDATE`;
    assert(status!=='APPROVED'||(user[0]?.verified&&!user[0].suspendedAt),409,'The applicant is not eligible for hosting');
    const changed=await tx.hostApplication.updateMany({where:{userId,status:'PENDING'},data:{status,note,authorization:null}});
    assert(changed.count,409,'The host application is no longer pending');
    await tx.identityAudit.create({data:{subjectId:userId,actorId:admin.id,action:'HOST_'+status}});
    await tx.notification.create({data:{userId,category:'HOST',message:'An administrator reviewed your hosting application.',messageAr:'راجع أحد المشرفين طلب الاستضافة.'}});
  });
  push(userId);
  res.json({status});
});
verification.get('/me',async(req,res)=>{
  const user=await actor(req);
  res.json(await db.identityReview.findUnique({where:{userId:user.id},select:fields}));
});
verification.put('/me/draft',async(req,res)=>{
  const user=await actor(req,'OWNER');
  assert(user.accountRole==='OWNER',403,'Manage identity verification in customer mode');
  const {legalName}=z.object({legalName:z.string().trim().min(3).max(120)}).parse(req.body);
  const draft=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const existing=await tx.identityReview.findUnique({where:{userId:user.id},select:{status:true}});
    assert(!existing||existing.status==='DRAFT',409,'An application has already been submitted');
    return tx.identityReview.upsert({
      where:{userId:user.id},create:{userId:user.id,legalName,status:'DRAFT'},update:{legalName},select:fields
    });
  });
  res.json(draft);
});
verification.post('/me',async(req,res)=>{
  const user=await actor(req);
  assert(user.role!=='ADMIN',403,'Administrator identity is provisioned separately');
  assert(user.role===user.accountRole,403,'Manage identity verification in your original portal');
  const input=z.object({legalName:z.string().trim().min(3).max(120),identity:encoded,authorization:encoded.optional()}).parse(req.body);
  assert(user.role!=='OWNER'||input.authorization,400,'Owners must provide proof of ownership or authorization');
  const identity=seal(await normalizeImage(Buffer.from(input.identity,'base64'),true),user.id+'/identity');
  const authorization=input.authorization?seal(await normalizeImage(Buffer.from(input.authorization,'base64'),true),user.id+'/authorization'):null;
  const {item,recipients}=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const existing=await tx.identityReview.findUnique({where:{userId:user.id},select:{status:true}});
    assert(!existing || ['DRAFT','REJECTED','RESUBMISSION_REQUIRED'].includes(existing.status),409,'An identity submission already exists');
    const data={legalName:input.legalName,identity,authorization,status:'PENDING',note:null};
    await tx.identityAudit.create({data:{subjectId:user.id,actorId:user.id,action:'SUBMITTED'}});
    const item=await tx.identityReview.upsert({where:{userId:user.id},create:{...data,userId:user.id},update:data,select:fields});
    const recipients=user.role==='OWNER'?await activeAdministratorIds(tx):[];
    await tx.notification.createMany({data:recipients.map(userId=>({
      userId,category:'IDENTITY',message:'An owner verification application needs review.',messageAr:'يوجد طلب تحقق من مالك يحتاج إلى مراجعة.'
    }))});
    return {item,recipients};
  });
  recipients.forEach(push);
  res.status(201).json(item);
});
verification.get('/reviews',async(req,res)=>{
  await actor(req,'ADMIN');
  res.json(await db.identityReview.findMany({where:{status:{not:'DRAFT'}},select:{...fields,user:{select:{role:true}}},orderBy:[{status:'desc'},{updatedAt:'desc'}],take:100}));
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
    await tx.notification.create({data:{userId,category:'IDENTITY',message:'An administrator reviewed your identity submission.',messageAr:'راجع أحد المشرفين طلب التحقق من هويتك.'}});
  });
  push(userId);
  res.json({status});
});

export async function purgeStaleIdentityDocuments(){
  const configured=Number(process.env.IDENTITY_RETENTION_DAYS??30);
  const days=Number.isInteger(configured)&&configured>=1&&configured<=90?configured:30;
  const olderThan=new Date(Date.now()-days*86400000);
  await db.hostApplication.updateMany({where:{status:'PENDING',updatedAt:{lt:olderThan}},data:{
    authorization:null,status:'RESUBMISSION_REQUIRED',note:'The document retention period elapsed. Please resubmit.'
  }});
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
