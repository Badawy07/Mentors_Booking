import { Router } from 'express';
import { z } from 'zod';
import { assert, db } from '../core.js';
import { actor } from './auth.js';
import { push } from './booking.js';

const issue=z.object({subject:z.string().trim().min(3).max(100),description:z.string().trim().min(10).max(2000)});
export const support=Router();
support.get('/',async(req,res)=>{
  const user=await actor(req);
  res.json(await db.supportTicket.findMany({where:user.role==='ADMIN'?{}:{requesterId:user.id},orderBy:{createdAt:'desc'},take:100}));
});
support.post('/',async(req,res)=>{
  const user=await actor(req);
  const data=issue.parse(req.body);
  res.status(201).json(await db.supportTicket.create({data:{...data,requesterId:user.id}}));
});
support.post('/:id/resolve',async(req,res)=>{
  await actor(req,'ADMIN');
  const {resolution}=z.object({resolution:z.string().trim().min(3).max(2000)}).parse(req.body);
  const resolved=await db.$transaction(async tx=>{
    const result=await tx.supportTicket.updateMany({where:{id:req.params.id,resolvedAt:null},data:{resolution,resolvedAt:new Date()}});
    assert(result.count,409,'Support ticket is unavailable or resolved');
    const ticket=await tx.supportTicket.findUniqueOrThrow({where:{id:req.params.id}});
    await tx.notification.create({data:{userId:ticket.requesterId,message:'Support has responded to your ticket.',messageAr:'ردّ الدعم على طلبك.'}});
    return ticket;
  });
  push(resolved.requesterId);
  res.json(resolved);
});
