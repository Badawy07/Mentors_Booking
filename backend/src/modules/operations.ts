import { Router } from 'express';
import { assert, db, demo } from '../core.js';
import { actor } from './auth.js';
import { lockProperty, push } from './booking.js';
const channels=['email','sms','push'] as const;

export async function captureDevelopmentDeliveries(){
  if(!demo())return 0;
  const notices=await db.notification.findMany({
    where:{OR:channels.map(channel=>({deliveries:{none:{channel}}}))},
    select:{id:true},orderBy:{createdAt:'asc'},take:100
  });
  if(!notices.length)return 0;
  return (await db.developmentDelivery.createMany({skipDuplicates:true,
    data:notices.flatMap(item=>channels.map(channel=>({notificationId:item.id,channel})))
  })).count;
}

export const operations=Router();
operations.get('/development/deliveries',async(req,res)=>{
  assert(demo(),404,'Development deliveries are unavailable');
  const user=await actor(req);
  res.json(await db.developmentDelivery.findMany({where:user.role==='ADMIN'?{}:{notification:{userId:user.id}},
    include:{notification:{select:{message:true,messageAr:true}}},orderBy:{capturedAt:'desc'},take:90}));
});

operations.get('/payouts',async(req,res)=>{
  const user=await actor(req);
  assert(user.role==='ADMIN'||user.role==='OWNER',403,'Payout access restricted');
  const rows=await db.payment.findMany({where:{provider:'sandbox',booking:{
    ...(user.role==='OWNER'?{property:{ownerId:user.id}}:{}),
    status:{in:['CHECKED_IN','CHECKED_OUT','COMPLETED']},events:{some:{status:'CHECKED_IN',actor:{role:'CUSTOMER'}}}
  }},select:{id:true,amount:true,payout:true,booking:{select:{commission:true,property:{select:{name:true,nameAr:true}}}}},
  orderBy:{createdAt:'desc'},take:100});
  res.json(rows.map(row=>({id:row.id,amount:row.amount-row.booking.commission,property:row.booking.property,state:row.payout?'SIMULATED':'ELIGIBLE'})));
});
operations.post('/payouts/:id/simulate',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  assert(demo() && process.env.PAYMENT_PROVIDER==='sandbox',503,'Sandbox settlement is unavailable');
  const id=req.params.id;
  const target=await db.payment.findUnique({where:{id},select:{booking:{select:{propertyId:true}}}});
  assert(target,404,'Payment not found');
  const result=await db.$transaction(async tx=>{
    await lockProperty(tx,target.booking.propertyId);
    const payment=await tx.payment.findUniqueOrThrow({where:{id},include:{payout:true,refund:true,booking:{include:{
      property:{select:{ownerId:true}},events:{where:{status:'CHECKED_IN',actor:{role:'CUSTOMER'}},take:1}
    }}}});
    if(payment.payout)return {payout:payment.payout,ownerId:null};
    const {booking}=payment;
    assert(payment.provider==='sandbox'&&payment.state==='CAPTURED'&&!payment.refund&&booking.checkedInAt
      &&booking.events.some(event=>event.actorId===booking.customerId)&&['CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(booking.status),409,'Guest-confirmed check-in is required');
    const amount=payment.amount-booking.commission;
    assert(amount>0,409,'Payment has no owner proceeds');
    const payout=await tx.sandboxPayout.create({data:{paymentId:id,amount,actorId:admin.id}});
    await tx.ledger.createMany({data:[
      {paymentId:id,account:'owner_payable_settlement',amount},
      {paymentId:id,account:'sandbox_cash_settlement',amount:-amount}
    ]});
    const ownerId=booking.property.ownerId;
    await tx.notification.create({data:{userId:ownerId,message:'Your sandbox payout was recorded.',messageAr:'تم تسجيل دفعتك التجريبية.'}});
    return {payout,ownerId};
  });
  if(result.ownerId)push(result.ownerId);
  res.json(result.payout);
});
