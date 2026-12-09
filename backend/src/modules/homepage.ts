import { Router } from 'express';
import { z } from 'zod';
import { publicListing, assert, checkPublicText, db, propertyInclude } from '../core.js';
import { actor } from './auth.js';
import { uploadPath } from './assets.js';

const imagePaths=['/images/hero.webp','/images/north.webp','/images/sokhna.webp','/images/stay-1.webp','/images/stay-2.webp','/images/stay-3.webp'];
const image=z.string().refine(value=>imagePaths.includes(value)||uploadPath.test(value),'Choose an approved local image');
const sectionNames=['promotions','destinations','stays','experiences'] as const;
const sections=z.object({
  backgroundImage:image.optional(),
  featuredProperties:z.array(z.string().min(1).max(100)).max(12),
  featuredDestinations:z.array(z.string().min(1).max(100)).max(12),
  order:z.array(z.enum(sectionNames)).max(4).refine(order=>new Set(order).size===order.length),
  promotions:z.array(z.object({
    kind:z.enum(['BANNER','OFFER','EVENT','ANNOUNCEMENT','FAQ','CONTACT','TERMS','PRIVACY','HOSTING']),
    title:z.string().trim().min(2).max(120),titleAr:z.string().trim().min(2).max(120),
    body:z.string().trim().min(2).max(1200),bodyAr:z.string().trim().min(2).max(1200)
  })).max(12)
});

export const homepage=Router();
homepage.get('/homepage',async (_req,res)=>{
  const content=await db.homepageContent.findUnique({where:{id:'homepage'}});
  const parsed=sections.safeParse(content?.sections);
  if(!content||!parsed.success){res.json(content);return;}
  const ids=parsed.data.featuredProperties;
  const listings=ids.length?await db.property.findMany({
    where:{id:{in:ids},...publicListing},
    include:propertyInclude,omit:{ownerId:true,creationKey:true}
  }):[];
  res.json({...content,featuredStays:ids.flatMap(id=>listings.filter(listing=>listing.id===id))});
});
homepage.put('/admin/homepage',async (req,res)=>{
  const admin=await actor(req,'ADMIN');
  const headline=z.string().trim().min(2).max(120);
  const description=z.string().trim().min(2).max(600);
  const data=z.object({
    headline,headlineAr:headline,description,descriptionAr:description,
    image,sections:sections.optional()
  }).parse(req.body);
  checkPublicText(data.headline,data.headlineAr,data.description,data.descriptionAr);
  for(const entry of data.sections?.promotions??[]){
    if(entry.kind!=='CONTACT')checkPublicText(entry.title,entry.titleAr,entry.body,entry.bodyAr);
  }
  const uploaded=[data.image,data.sections?.backgroundImage].flatMap(path=>path?[uploadPath.exec(path)?.[1]].filter(Boolean) as string[]:[]);
  if(uploaded.length)assert(await db.mediaAsset.count({where:{id:{in:uploaded},mimeType:'image/webp',owner:{role:'ADMIN'}}})===new Set(uploaded).size,400,'Choose a homepage image uploaded by an administrator');
  const propertyIds=data.sections?.featuredProperties??[];
  const destinationIds=data.sections?.featuredDestinations??[];
  if(propertyIds.length)assert(await db.property.count({where:{id:{in:propertyIds},...publicListing}})===new Set(propertyIds).size,400,'Choose published stays for the homepage');
  if(destinationIds.length)assert(await db.destination.count({where:{id:{in:destinationIds},enabled:true}})===new Set(destinationIds).size,400,'Choose available destinations for the homepage');
  const [saved]=await db.$transaction([
    db.homepageContent.upsert({where:{id:'homepage'},create:{id:'homepage',...data},update:data}),
    db.adminAudit.create({data:{actorId:admin.id,action:'HOMEPAGE_SAVED',resourceId:'homepage',details:data.sections?{
      visibleSections:data.sections.order,featuredPropertyCount:propertyIds.length,featuredDestinationCount:destinationIds.length,promotionCount:data.sections.promotions.length
    }:undefined}})
  ]);
  res.json(saved);
});
