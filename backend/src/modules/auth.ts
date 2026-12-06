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
const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };
const maxAge = 7 * 86400000;
const credentials = z.object({ email: z.email().max(254).transform(email => email.toLowerCase()), password: z.string().min(12).max(128) });

export async function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const result = await derive(password, salt, 64) as Buffer;
  return salt + ':' + result.toString('hex');
}

export async function fromToken(token: unknown) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await db.session.findUnique({where:{tokenHash:digest(token)}, include:{user:{select:publicUser}}});
  return session && session.expiresAt > new Date() ? session.user : null;
}
export function socketToken(header?: string) {
  return header?.match(/(?:^|;\s*)mentors_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
export async function actor(req: Request, role?: Role) {
  const user = await fromToken(req.cookies[cookieName]);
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
  const user = await db.user.findUnique({where:{email}});
  const candidate = await hashPassword(password, user?.password.split(':')[0] ?? '00'.repeat(16));
  assert(user && timingSafeEqual(Buffer.from(candidate),Buffer.from(user.password)),401,'Invalid email or password');
  const token = randomBytes(32).toString('hex');
  const old = req.cookies[cookieName];
  if (typeof old === 'string') await db.session.deleteMany({where:{tokenHash:digest(old)}});
  await db.session.create({data:{userId:user.id,tokenHash:digest(token),expiresAt:new Date(Date.now()+maxAge)}});
  res.cookie(cookieName, token, {...cookie,maxAge}).json({id:user.id,name:user.name,role:user.role,verified:user.verified,email:user.email});
});
auth.get('/me', async (req,res) => res.json(await fromToken(req.cookies[cookieName])));
auth.post('/logout', async (req,res) => {
  const token = req.cookies[cookieName];
  if (typeof token === 'string') await db.session.deleteMany({where:{tokenHash:digest(token)}});
  res.clearCookie(cookieName,cookie).json({ok:true});
});
