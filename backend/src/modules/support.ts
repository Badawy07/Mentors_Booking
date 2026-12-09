import { Router } from 'express';
import { z } from 'zod';
import { publicListing, assert, db } from '../core.js';
import { actor } from './auth.js';
import { activeAdministratorIds, push } from './booking.js';

const issue=z.object({subject:z.string().trim().min(3).max(100),description:z.string().trim().min(10).max(2000),propertyId:z.string().min(1).max(100).optional()});
export const support=Router();
support.get('/',async(req,res)=>{
  const user=await actor(req);
  res.json(await db.supportTicket.findMany({where:user.role==='ADMIN'?{}:{requesterId:user.id},orderBy:{createdAt:'desc'},take:100}));
});
support.post('/',async(req,res)=>{
  const user=await actor(req);
  const data=issue.parse(req.body);
  if(data.propertyId)assert(await db.property.findFirst({where:{id:data.propertyId,...publicListing},select:{id:true}}),404,'Listing not found');
  const {ticket,recipients}=await db.$transaction(async tx=>{
    const ticket=await tx.supportTicket.create({data:{...data,requesterId:user.id}});
    const recipients=await activeAdministratorIds(tx);
    await tx.notification.createMany({data:recipients.map(userId=>({
      id:`support:${ticket.id}:${userId}`,userId,category:'SUPPORT',message:'A support request needs review.',messageAr:'يوجد طلب دعم يحتاج إلى مراجعة.'
    }))});
    return {ticket,recipients};
  });
  recipients.forEach(push);
  res.status(201).json(ticket);
});
support.post('/:id/resolve',async(req,res)=>{
  const admin=await actor(req,'ADMIN');
  const {resolution}=z.object({resolution:z.string().trim().min(3).max(2000)}).parse(req.body);
  const resolved=await db.$transaction(async tx=>{
    const result=await tx.supportTicket.updateMany({where:{id:req.params.id,resolvedAt:null},data:{resolution,resolvedAt:new Date()}});
    assert(result.count,409,'Support ticket is unavailable or resolved');
    const ticket=await tx.supportTicket.findUniqueOrThrow({where:{id:req.params.id}});
    await tx.notification.create({data:{userId:ticket.requesterId,category:'SUPPORT',message:'Support has responded to your ticket.',messageAr:'ردّ الدعم على طلبك.'}});
    if(ticket.propertyId)await tx.adminAudit.create({data:{actorId:admin.id,resourceId:ticket.propertyId,action:'PROPERTY_REPORT_RESOLVED',details:{ticketId:ticket.id}}});
    return ticket;
  });
  push(resolved.requesterId);
  res.json(resolved);
});
