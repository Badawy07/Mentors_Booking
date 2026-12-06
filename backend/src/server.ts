import { createServer } from 'node:http';
import { Queue, Worker } from 'bullmq';
import { Server } from 'socket.io';
import { app } from './app.js';
import { db } from './core.js';
import { expire, usePush } from './modules/booking.js';
import { captureDevelopmentDeliveries } from './modules/operations.js';
import { purgeStaleIdentityDocuments } from './modules/verification.js';
import { fromToken, socketToken } from './modules/auth.js';

if (process.env.NODE_ENV==='production' && (process.env.DEMO_MODE==='true'||process.env.PAYMENT_PROVIDER==='sandbox')) {
  throw new Error('Sandbox and demo verification are disabled in production');
}
await db.$connect();
const redis = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
const connection = {host:redis.hostname,db:Number(redis.pathname.slice(1)||0),port:Number(redis.port||6379),username:redis.username||undefined,password:redis.password||undefined,tls:redis.protocol==='rediss:'?{}:undefined,maxRetriesPerRequest:null};
const queue = new Queue('booking-maintenance',{connection});
const worker = new Worker('booking-maintenance',async () => {
  await expire();
  await captureDevelopmentDeliveries();
  await purgeStaleIdentityDocuments();
  await db.session.deleteMany({where:{expiresAt:{lte:new Date()}}});
},{connection});
worker.on('error',error=>console.error(JSON.stringify({service:'booking-worker',type:error.name})));
await queue.upsertJobScheduler('expire', {every:30_000},{name:'expire',opts:{removeOnComplete:true,removeOnFail:20}});
const server = createServer(app);
const io=new Server(server);
io.use(async (socket,next) => {
  try {
    const user=await fromToken(socketToken(socket.request.headers.cookie));
    if (!user) return next(new Error('Unauthorized'));
    socket.data.userId=user.id;
    next();
  } catch { next(new Error('Unauthorized')); }
});
io.on('connection',socket=>socket.join(socket.data.userId));
usePush(userId=>io.to(userId).emit('notifications:changed'));
server.listen(Number(process.env.API_PORT??4000),process.env.API_BIND??'127.0.0.1',()=>console.log(JSON.stringify({service:'mentors-api',status:'listening',port:Number(process.env.API_PORT??4000)})));
async function stop() {
  await io.close();
  await worker.close();
  await queue.close();
  await db.$disconnect();
}
process.on('SIGTERM',()=>void stop());
process.on('SIGINT',()=>void stop());
