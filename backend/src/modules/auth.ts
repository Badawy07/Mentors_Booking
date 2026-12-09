import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Role } from '@prisma/client';
import { z } from 'zod';
import { assert, db, publicUser } from '../core.js';

const derive = promisify(scrypt);
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieName = 'mentors_session';
const portalCookies = {CUSTOMER:'mentors_customer_session',OWNER:'mentors_owner_session',ADMIN:'mentors_admin_session'} as const;
const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };
const maxAge = 7 * 86400000;
export const accountEmail = z.email().max(254).transform(email => email.toLowerCase());
export const accountPassword = z.string().min(8).max(128);
const credentials = z.object({ email: accountEmail, password: accountPassword });
const sessionUser={...publicUser,hostApplication:{select:{status:true}}} as const;
type SessionUser={id:string;name:string;email:string;role:Role;verified:boolean;hostApplication:{status:string}|null};
function profile(user:SessionUser,mode?:Role|null){
  const {hostApplication,id,name,email,verified}=user;
  const hostingEnabled=user.role==='OWNER'||(user.role==='CUSTOMER'&&user.verified&&hostApplication?.status==='APPROVED');
  const role=mode??user.role;
  if(role!==user.role&&(!hostingEnabled||role==='ADMIN'||user.role==='ADMIN'))return null;
  return {id,name,email,verified,role,hostingEnabled,accountRole:user.role};
}

export async function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const result = await derive(password, salt, 64) as Buffer;
  return salt + ':' + result.toString('hex');
}

export async function fromToken(token: unknown) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await db.session.findUnique({where:{tokenHash:digest(token),handoff:false,user:{suspendedAt:null,deletedAt:null}}, include:{user:{select:sessionUser}}});
  return session && session.expiresAt > new Date() ? profile(session.user,session.mode) : null;
}
export function sessionPortal(value:unknown):Role|undefined {
  if(value==='CUSTOMER'||value==='OWNER'||value==='ADMIN') return value;
}
function requestPortal(req:Request) {
  return sessionPortal(req.query.portal);
}
function requestCookie(req:Request) {
  const portal=requestPortal(req);
  return portal?portalCookies[portal]:cookieName;
}
export function socketToken(header?: string,portal?:Role) {
  const key=portal?portalCookies[portal]:cookieName;
  return header?.split(';').map(value=>value.trim()).find(value=>value.startsWith(key+'='))?.slice(key.length+1);
}
async function requestUser(req:Request) {
  const user=await fromToken(req.cookies[requestCookie(req)]);
  const portal=requestPortal(req);
  return portal&&user?.role!==portal?null:user;
}
export async function actor(req: Request, role?: Role) {
  const user = await requestUser(req);
  assert(user,401,'Sign in to continue');
  assert(!role || user.role === role,403,'This account cannot perform that action');
  return user;
}

export const auth = Router();
const attempt = rateLimit({windowMs:60000, limit:40, standardHeaders:'draft-8', legacyHeaders:false});
auth.post('/register', attempt, async (req,res) => {
  const data = credentials.extend({name:z.string().trim().min(2).max(100),
    phone:z.string().regex(/^(?:\+20|0)1[0125]\d{8}$/).optional(),
    role:z.enum(['CUSTOMER','OWNER']).default('CUSTOMER')}).parse(req.body);
  const user = await db.user.create({data:{...data, password:await hashPassword(data.password)},select:publicUser});
  res.status(201).json(user);
});
auth.post('/login', attempt, async (req,res) => {
  const {email,password} = credentials.parse(req.body);
  const user = await db.user.findUnique({where:{email},include:{hostApplication:{select:{status:true}}}});
  const candidate = await hashPassword(password, user?.password.split(':')[0] ?? '00'.repeat(16));
  assert(user && timingSafeEqual(Buffer.from(candidate),Buffer.from(user.password)),401,'Invalid email or password');
  const portal=requestPortal(req);
  const account=profile(user,portal);
  assert(account,403,'This account cannot access this portal');
  const token = randomBytes(32).toString('hex');
  const key=requestCookie(req);
  const old = req.cookies[key];
  await db.$transaction(async tx => {
    // Serialize session creation with a password reset and recheck the hash under the lock.
    const users = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${user.id} AND password = ${user.password} AND "suspendedAt" IS NULL AND "deletedAt" IS NULL FOR UPDATE
    `;
    assert(users.length,401,'Invalid email or password');
    if (typeof old === 'string') await tx.session.deleteMany({where:{tokenHash:digest(old)}});
    await tx.session.create({data:{userId:user.id,mode:portal,tokenHash:digest(token),expiresAt:new Date(Date.now()+maxAge)}});
  });
  res.cookie(key, token, {...cookie,maxAge}).json(account);
});
auth.post('/switch',attempt,async(req,res)=>{
  const user=await actor(req);
  const {target}=z.object({target:z.enum(['OWNER','CUSTOMER'])}).parse(req.body);
  assert(user.role!=='ADMIN'&&user.hostingEnabled&&target!==user.role,403,'This account cannot switch to that portal');
  const token=randomBytes(32).toString('hex');
  await db.$transaction(async tx=>{
    const current=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id = ${user.id} AND "suspendedAt" IS NULL AND "deletedAt" IS NULL FOR UPDATE`;
    assert(current.length,403,'This account cannot switch portals');
    const source=req.cookies[requestCookie(req)];
    const session=await tx.session.findUnique({where:{tokenHash:digest(source),handoff:false,expiresAt:{gt:new Date()}}});
    assert(session?.userId===user.id,401,'Sign in to continue');
    await tx.session.create({data:{userId:user.id,mode:target,handoff:true,tokenHash:digest(token),expiresAt:new Date(Date.now()+60_000)}});
  });
  res.json({token});
});
auth.post('/switch/redeem',attempt,async(req,res)=>{
  const portal=requestPortal(req);
  assert(portal==='OWNER'||portal==='CUSTOMER',403,'This portal cannot redeem a switch');
  const {token}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/)}).parse(req.body);
  const next=randomBytes(32).toString('hex');
  const account=await db.$transaction(async tx=>{
    const key=digest(token);
    const handoff=await tx.session.findUnique({where:{tokenHash:key,handoff:true,mode:portal,expiresAt:{gt:new Date()}}});
    assert(handoff,401,'Portal switch expired or already used');
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id = ${handoff.userId} AND "suspendedAt" IS NULL AND "deletedAt" IS NULL FOR UPDATE`;
    assert(rows.length,403,'This account cannot switch portals');
    const user=await tx.user.findUniqueOrThrow({where:{id:handoff.userId},select:sessionUser});
    const account=profile(user,portal);
    assert(account&&account.hostingEnabled,403,'This account cannot switch portals');
    const consumed=await tx.session.deleteMany({where:{tokenHash:key,expiresAt:{gt:new Date()},handoff:true}});
    assert(consumed.count,401,'Portal switch expired or already used');
    const old=req.cookies[portalCookies[portal]];
    if(typeof old==='string')await tx.session.deleteMany({where:{tokenHash:digest(old)}});
    await tx.session.create({data:{userId:user.id,mode:portal,tokenHash:digest(next),expiresAt:new Date(Date.now()+maxAge)}});
    return account;
  });
  res.cookie(portalCookies[portal],next,{...cookie,maxAge}).json(account);
});
auth.get('/me', async (req,res) => res.json(await requestUser(req)));
auth.post('/logout', async (req,res) => {
  const key=requestCookie(req);
  const token = req.cookies[key];
  if (typeof token === 'string') {
    const tokenHash=digest(token);
    await db.$transaction(async tx=>{
      const session=await tx.session.findUnique({where:{tokenHash,handoff:false},select:{userId:true}});
      if(!session)return;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${session.userId} FOR UPDATE`;
      await tx.session.deleteMany({where:{userId:session.userId,OR:[{tokenHash},{handoff:true}]}});
    });
  }
  res.clearCookie(key,cookie).json({ok:true});
});
