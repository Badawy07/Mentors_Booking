import express, { type ErrorRequestHandler } from 'express';
import cookies from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { Prisma } from '@prisma/client';
import swagger from 'swagger-ui-express';
import { ZodError } from 'zod';
import { assert, db, HttpError } from './core.js';
import { auth, actor } from './modules/auth.js';
import { catalog } from './modules/catalog.js';
import { bookings } from './modules/booking.js';
import { management } from './modules/management.js';
import { places } from './modules/places.js';
import { imageTypes, media, videoTypes } from './modules/assets.js';
import { verification } from './modules/verification.js';
import { operations } from './modules/operations.js';
import { support } from './modules/support.js';
import { homepage } from './modules/homepage.js';

export const app = express();
app.disable('x-powered-by');
app.use(helmet(),cookies());
app.use('/api',rateLimit({windowMs:60000,limit:600,standardHeaders:'draft-8',legacyHeaders:false}));
app.use('/api',(req,res,next) => {
  try {
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      assert(req.get('sec-fetch-site') !== 'cross-site',403,'Cross-site writes are blocked');
      const path=req.path.replace(/\/$/,'');
      if (req.method !== 'DELETE') assert(req.is('application/json') || (['/media','/media/homepage'].includes(path) && req.is(imageTypes)) || (path==='/media/video' && req.is(videoTypes)),415,'Unsupported request body');
    }
    if (req.path !== '/health') res.set('Cache-Control','no-store');
    next();
  } catch (error) { next(error); }
});
app.use('/api/media', media);
app.post('/api/verification/me', async (req,_res,next)=>{await actor(req);next();},express.json({limit:'14mb'}));
app.post('/api/verification/host/me', async (req,_res,next)=>{await actor(req,'CUSTOMER');next();},express.json({limit:'7mb'}));
app.use('/api/verification', express.json({limit:'48kb'}), verification);
app.use('/api',express.json({limit:'48kb'}));
app.get('/api/health',async (_req,res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({status:'ok'});
});
app.use('/api/auth',auth);
app.use('/api',catalog);
app.use('/api/bookings',bookings);
app.use('/api',management);
app.use('/api/admin',places);
app.use('/api',homepage);
app.use('/api/support',support);
app.use('/api',operations);
app.get('/api/notifications',async (req,res) => {
  const user=await actor(req);
  res.json(await db.notification.findMany({where:{userId:user.id},take:50,orderBy:{createdAt:'desc'}}));
});
app.post('/api/notifications/read',async (req,res) => {
  const user=await actor(req);
  await db.notification.updateMany({where:{userId:user.id,readAt:null},data:{readAt:new Date()}});
  res.json({ok:true});
});
app.post('/api/notifications/:id/read',async (req,res)=>{
  const user=await actor(req);
  await db.notification.updateMany({where:{id:req.params.id,userId:user.id,readAt:null},data:{readAt:new Date()}});
  res.json({ok:true});
});
const paths: Record<string,object> = {};
for (const [path,methods] of Object.entries({
  '/health':['get'],'/auth/login':['post'],'/auth/register':['post'],'/auth/me':['get'],
  '/destinations':['get'],'/properties':['get'],'/properties/{id}':['get'],'/experiences':['get'],
  '/bookings':['get','post'],'/bookings/{id}/action':['post'],'/bookings/{id}/itinerary':['put'],
  '/media':['post'],'/media/{id}':['get'],'/verification/me':['get','post'],
  '/verification/reviews':['get'],'/verification/reviews/{id}':['post'],
  '/payouts':['get'],'/payouts/{id}/simulate':['post'],'/development/deliveries':['get'],
  '/notifications':['get'],'/owner/properties':['get','post'],'/admin/overview':['get'],'/admin/finances':['get']
})) paths[path]=Object.fromEntries(methods.map(method=>[method,{
  ...(path.includes('{id}') ? {parameters:[{name:'id',in:'path',required:true,schema:{type:'string'}}]} : {}),
  responses:{200:{description:'Successful response'},400:{description:'Validation error'},403:{description:'Forbidden'}}
}]));
app.use('/api-docs',swagger.serve,swagger.setup({openapi:'3.0.3',info:{title:'Mentors Booking',version:'0.1.0'},servers:[{url:'/api'}],paths}));
app.use((_req,res) => res.status(404).json({error:'Route not found'}));
const errors: ErrorRequestHandler = (error,_req,res,_next) => {
  if (error instanceof HttpError) {res.status(error.status).json({error:error.message});return;}
  if (error instanceof ZodError) {res.status(400).json({error:error.issues[0]?.message??'Invalid request'});return;}
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003','P2025'].includes(error.code)) {
    res.status(409).json({error:'This operation conflicts with another record'});return;
  }
  if (error.status===400 || error.status===413) {res.status(error.status).json({error:'Invalid or oversized JSON request'});return;}
  console.error(JSON.stringify({level:'error',type:error.name,code:error.code??null}));
  res.status(500).json({error:'Something went wrong'});
};
app.use(errors);
