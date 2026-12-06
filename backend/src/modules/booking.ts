import { Router } from 'express';
import { Prisma, type BookingStatus } from '@prisma/client';
import { z } from 'zod';
import { assert, checkPublicText, cairoMidnight, dateRange, dayMs, db, demo, quote, settings, today } from '../core.js';
import { actor } from './auth.js';
import { sandboxRefund } from './refund.js';

export const bookings = Router();
type Tx = Prisma.TransactionClient;
type Push = (userId: string) => void;
export let push: Push = () => {};
export function usePush(callback: Push) { push = callback; }

export async function lockProperty(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${id} FOR UPDATE`;
}
export async function expire(tx: Tx = db, propertyId?: string) {
  return tx.booking.updateMany({where:{propertyId,status:{in:['PENDING','AWAITING_PAYMENT']},deadline:{lte:new Date()}},data:{status:'EXPIRED'}});
}
export async function free(tx: Tx, propertyId: string, checkIn: Date, checkOut: Date) {
  const overlap = {propertyId,checkIn:{lt:checkOut},checkOut:{gt:checkIn}};
  const blocked = await tx.blackout.findFirst({where:overlap});
  const reserved = await tx.booking.findFirst({where:{...overlap,status:{in:['AWAITING_PAYMENT','CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED']}}});
  assert(!blocked && !reserved,409,'These dates are no longer available');
}
const summary = {review:{select:{id:true}},property:{include:{compound:true}},payments:{include:{refund:true}},events:{orderBy:{createdAt:'asc'}}} as const;
const requestBody = dateRange.safeExtend({propertyId:z.string().max(100),guests:z.number().int().min(1).max(30),requestKey:z.uuid()});
bookings.get('/',async (req,res) => {
  const user = await actor(req);
  await expire();
  const where = user.role === 'ADMIN' ? {} : user.role === 'OWNER' ? {property:{ownerId:user.id}} : {customerId:user.id};
  res.json(await db.booking.findMany({where,include:summary,orderBy:{createdAt:'desc'},take:100}));
});
bookings.post('/',async (req,res) => {
  const user = await actor(req,'CUSTOMER');
  const input = requestBody.parse(req.body);
  const checkIn = new Date(input.checkIn), checkOut = new Date(input.checkOut);
  const now = Date.now();
  const {ownerApprovalHours} = await settings();
  assert(cairoMidnight(input.checkIn) > now,400,'Choose a future check-in date');
  const result = await db.$transaction(async tx => {
    await lockProperty(tx,input.propertyId);
    await expire(tx,input.propertyId);
    const prev = await tx.booking.findUnique({where:{customerId_requestKey:{customerId:user.id,requestKey:input.requestKey}}});
    if (prev) {
      assert(prev.propertyId===input.propertyId && +prev.checkIn===+checkIn && +prev.checkOut===+checkOut && prev.guests===input.guests,409,'Request key is already in use');
      return {booking:prev,ownerId:null};
    }
    const property = await tx.property.findUnique({where:{id:input.propertyId}});
    assert(property?.status==='PUBLISHED',404,'Stay not found');
    assert(property.capacity>=input.guests,400,'Group exceeds guest capacity');
    await free(tx,property.id,checkIn,checkOut);
    const booking = await tx.booking.create({data:{
      customerId:user.id,propertyId:property.id,requestKey:input.requestKey,checkIn,checkOut,guests:input.guests,
      deadline:new Date(Math.min(now+ownerApprovalHours*3600000,cairoMidnight(input.checkIn))),
      cancellationPolicy:property.cancellationPolicy,events:{create:{actorId:user.id,status:'PENDING'}},
      ...quote(property.nightly,(+checkOut-+checkIn)/dayMs)
    }});
    await tx.notification.create({data:{userId:property.ownerId,message:'You have a new booking request.',messageAr:'لديك طلب حجز جديد.'}});
    return {booking,ownerId:property.ownerId};
  });
  if (result.ownerId) push(result.ownerId);
  res.status(result.ownerId ? 201 : 200).json(result.booking);
});

const transitions: Record<string, {from: BookingStatus; to: BookingStatus; en: string; ar: string}> = {
  approve:{from:'PENDING',to:'AWAITING_PAYMENT',en:'Your stay is held. Pay the deposit to confirm.',ar:'تم حجز التواريخ مؤقتًا. ادفع العربون للتأكيد.'},
  reject:{from:'PENDING',to:'REJECTED',en:'The owner declined your booking request.',ar:'رفض المالك طلب الحجز.'},
  checkin:{from:'CONFIRMED',to:'CHECKED_IN',en:'Your check-in was recorded.',ar:'تم تسجيل وصولك.'},
  checkout:{from:'CHECKED_IN',to:'CHECKED_OUT',en:'Your check-out was recorded.',ar:'تم تسجيل مغادرتك.'},
  complete:{from:'CHECKED_OUT',to:'COMPLETED',en:'Your stay was completed.',ar:'اكتملت إقامتك.'}
};
bookings.post('/:id/action',async (req,res) => {
  const {action} = z.object({action:z.enum(['approve','reject','checkin','checkout','complete','cancel','pay'])}).parse(req.body);
  const user = await actor(req,action==='pay'||action==='cancel'||action==='checkin'?'CUSTOMER':'OWNER');
  const {paymentHoldHours} = await settings();
  const target = await db.booking.findUnique({where:{id:req.params.id},include:{property:true}});
  assert(target && (user.role==='OWNER'?target.property.ownerId===user.id:target.customerId===user.id),404,'Booking not found');
  const result = await db.$transaction(async tx => {
    await lockProperty(tx,target.propertyId);
    await expire(tx,target.propertyId);
    const booking = await tx.booking.findUniqueOrThrow({where:{id:target.id},include:{payments:true}});
    let data: Prisma.BookingUpdateInput;
    let notice: {userId:string;message:string;messageAr:string};
    if (action==='pay') {
      assert(demo() && process.env.PAYMENT_PROVIDER==='sandbox',503,'Sandbox payment is unavailable');
      if (booking.payments.length) return {booking,notice:null};
      assert(user.verified,403,'Complete development verification first');
      assert(booking.status==='AWAITING_PAYMENT' && booking.deadline > new Date(),409,'This booking has no active payment hold');
      await tx.payment.create({data:{bookingId:booking.id,amount:booking.deposit,provider:'sandbox',state:'CAPTURED',entries:{create:[
        {account:'sandbox_cash',amount:booking.deposit},
        {account:'platform_commission',amount:-booking.commission},
        {account:'owner_payable',amount:booking.commission-booking.deposit}
      ]}}});
      data={status:'CONFIRMED'};
      notice={userId:target.property.ownerId,message:'A sandbox deposit was received and the stay is confirmed.',messageAr:'تم استلام العربون التجريبي وتأكيد الإقامة.'};
    } else if (action==='cancel') {
      assert(['PENDING','AWAITING_PAYMENT'].includes(booking.status),409,'Only unpaid requests can be cancelled here');
      data={status:'CANCELLED'};
      notice={userId:target.property.ownerId,message:'A customer cancelled their unpaid request.',messageAr:'ألغى عميل طلب حجز غير مدفوع.'};
    } else {
      const next = transitions[action];
      assert(booking.status===next.from,409,'This action is unavailable for the current booking status');
      data={status:next.to};
      notice={userId:booking.customerId,message:next.en,messageAr:next.ar};
      if (action==='approve') {
        await free(tx,booking.propertyId,booking.checkIn,booking.checkOut);
        assert(target.property.status==='PUBLISHED',409,'Publish this property before approving requests');
        const deadline = Math.min(Date.now()+paymentHoldHours*3600000,cairoMidnight(booking.checkIn.toISOString().slice(0,10)));
        assert(deadline>Date.now(),409,'Check-in has already begun');
        data.deadline=new Date(deadline);
      }
      if (action==='checkin') {
        assert(today()>=booking.checkIn.toISOString().slice(0,10) && today()<booking.checkOut.toISOString().slice(0,10),409,'Check-in is outside the booking dates');
        data.checkedInAt=new Date();
        notice={userId:target.property.ownerId,message:'The guest confirmed check-in.',messageAr:'أكّد الضيف تسجيل الوصول.'};
      }

    }
    await tx.notification.create({data:notice});
    await tx.bookingEvent.create({data:{bookingId:booking.id,actorId:user.id,status:data.status as BookingStatus}});
    return {booking:await tx.booking.update({where:{id:booking.id},data,include:{payments:true}}),notice};
  });
  if (result.notice) push(result.notice.userId);
  res.json(result.booking);
});

bookings.post('/:id/cancellation',async (req,res) => {
  const user = await actor(req);
  const {reason} = z.object({reason:z.string().trim().min(3).max(300)}).parse(req.body);
  checkPublicText(reason);
  const target = await db.booking.findUnique({where:{id:req.params.id},include:{property:true}});
  assert(target && (user.role==='ADMIN' || (user.role==='OWNER' ? target.property.ownerId===user.id : target.customerId===user.id)),404,'Booking not found');
  const result = await db.$transaction(async tx => {
    await lockProperty(tx,target.propertyId);
    const stay = await tx.booking.findUniqueOrThrow({where:{id:target.id},include:{payments:{include:{refund:true}}}});
    if (stay.status==='CANCELLED') return stay;
    assert(['PENDING','AWAITING_PAYMENT','CONFIRMED'].includes(stay.status),409,'This booking cannot be cancelled');
    const payment = stay.payments[0];
    if (payment) {
      assert(demo() && payment.provider==='sandbox',503,'Sandbox refund is unavailable');
      assert(cairoMidnight(stay.checkIn.toISOString().slice(0,10)) > Date.now(),409,'Contact support for a late cancellation');
      const amount = sandboxRefund(stay.cancellationPolicy,payment.amount,stay.checkIn,Date.now(),user.role==='CUSTOMER');
      if (amount>0) {
        const commissionReversal=Number((BigInt(amount)*BigInt(stay.commission)+BigInt(payment.amount)/2n)/BigInt(payment.amount));
        await tx.refund.create({data:{paymentId:payment.id,amount,state:'SIMULATED'}});
        await tx.ledger.createMany({data:[
          {paymentId:payment.id,account:'sandbox_cash_refund',amount:-amount},
          {paymentId:payment.id,account:'platform_commission_refund',amount:commissionReversal},
          {paymentId:payment.id,account:'owner_payable_refund',amount:amount-commissionReversal}
        ]});
      }
    }
    await tx.bookingEvent.create({data:{bookingId:stay.id,actorId:user.id,status:'CANCELLED',reason}});
    await tx.notification.createMany({data:[stay.customerId,target.property.ownerId].map(userId=>({
      userId,message:'A booking was cancelled. Check the booking record for details.',messageAr:'تم إلغاء حجز. راجع سجل الحجز للتفاصيل.'
    }))});
    return tx.booking.update({where:{id:stay.id},data:{status:'CANCELLED'},include:{payments:{include:{refund:true}}}});
  });
  push(target.customerId);
  push(target.property.ownerId);
  res.json(result);
});

async function customerStay(req: Parameters<typeof actor>[0], id: string) {
  const user = await actor(req,'CUSTOMER');
  const booking = await db.booking.findFirst({where:{id,customerId:user.id},include:{property:{include:{compound:true}}}});
  assert(booking,404,'Booking not found');
  return {user,booking};
}
bookings.put('/:id/itinerary',async (req,res) => {
  const {booking} = await customerStay(req,req.params.id);
  assert(['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(booking.status),409,'Confirm this stay before planning a vacation');
  const input = z.object({
    items:z.array(z.object({day:z.iso.date(),name:z.string().trim().min(1).max(120),nameAr:z.string().trim().max(120).optional(),price:z.number().int().min(0).max(100000000).optional()})).max(90).optional(),
    budget:z.number().int().min(1).max(100000000).optional(),
    interests:z.array(z.enum(['restaurant','activity','event'])).max(3).optional()
  }).parse(req.body);
  const start=booking.checkIn.toISOString().slice(0,10), end=booking.checkOut.toISOString().slice(0,10);
  let items = input.items;
  if (!items) {
    const experiences = await db.experience.findMany({where:{destinationId:booking.property.compound.destinationId},orderBy:{id:'asc'}});
    const kinds = input.interests?.length ? [...new Set(input.interests)] : ['restaurant','activity','event'];
    let remaining = input.budget ?? Infinity;
    items=Array.from({length:Math.min(30,(+booking.checkOut-+booking.checkIn)/dayMs)},(_,i)=> {
      const day = new Date(+booking.checkIn+i*dayMs).toISOString().slice(0,10);
      const options=kinds.flatMap(kind=>{
        const pool=experiences.filter(e=>e.kind===kind && e.price<=remaining);
        const pick=pool[i%pool.length];
        if(!pick)return [];
        remaining-=pick.price;
        return [{day,name:pick.name,nameAr:pick.nameAr,price:pick.price}];
      });
      return options.length?options:[{day,name:'Free time on the coast',nameAr:'وقت حر على الساحل',price:0}];
    }).flat();
  }
  assert(items.every(i=>i.day>=start && i.day<end),400,'Itinerary items must be within the stay');
  res.json((await db.booking.update({where:{id:booking.id},data:{itinerary:items}})).itinerary);
});
bookings.post('/:id/review',async (req,res) => {
  const {booking,user} = await customerStay(req,req.params.id);
  assert(booking.status==='COMPLETED',409,'Reviews open after a completed stay');
  const review = z.object({stars:z.number().int().min(1).max(5),comment:z.string().trim().min(5).max(800)}).parse(req.body);
  checkPublicText(review.comment);
  res.status(201).json(await db.review.create({data:{...review,bookingId:booking.id,propertyId:booking.propertyId,name:user.name.split(' ')[0]}}));
});
