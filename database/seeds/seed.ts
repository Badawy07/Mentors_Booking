import { db, demo, quote } from '../../backend/src/core.js';
import { hashPassword } from '../../backend/src/modules/auth.js';
import { types } from '../../backend/src/modules/catalog.js';
import type { BookingStatus, Role } from '@prisma/client';

if (!demo()) throw new Error('Development seed requires DEMO_MODE=true outside production.');
const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD;
if (!demoPassword || demoPassword.length < 12 || demoPassword.length > 128) {
  throw new Error('Set DEMO_ACCOUNT_PASSWORD to 12–128 characters in .env');
}
const password = await hashPassword(demoPassword);
for (const [role, name] of Object.entries({CUSTOMER:'Nour Hassan',OWNER:'Mariam Salem',ADMIN:'Omar Ali'})) {
  const email = role.toLowerCase()+'@mentors.test';
  await db.user.upsert({where:{email},update:{},create:{email,name,role:role as Role,password,verified:true}});
}
const owner = await db.user.findUniqueOrThrow({where:{email:'owner@mentors.test'}});
const destinations = [
  {id:'north-coast',name:'North Coast',nameAr:'الساحل الشمالي',image:'/images/north.webp'},
  {id:'ain-sokhna',name:'Ain Sokhna',nameAr:'العين السخنة',image:'/images/sokhna.webp'}
];
const compounds = [['Azure Dunes','Coral Grove','Palm Cove','Sandy Point','The Blue Bay'],
  ['Sokhna Sands','Red Sea Gardens','Sundial Bay','Mountain Cove','Pearl Marina']];
const compoundsAr = [['كثبان أزور','بستان المرجان','خليج النخيل','رأس الرمال','الخليج الأزرق'],
  ['رمال السخنة','حدائق البحر الأحمر','خليج الشمس','خليج الجبل','مرسى اللؤلؤ']];
const names = ['The Azure Villa','Dune House Chalet','Bayview Retreat','Coral Terrace','The Palm Residence','Sea Glass Studio','Sunset Beach House','Lagoon Hideaway'];
const namesAr = ['فيلا أزور','شاليه الكثبان','ملاذ الخليج','شرفة المرجان','دار النخيل','استوديو البحر','بيت الشاطئ','ملاذ البحيرة'];
const experiences = {
  restaurant:[['Seafront breakfast','إفطار على البحر'],['Fisherman’s table','مائدة الصياد'],['Palm café','مقهى النخيل'],['Lagoon kitchen','مطبخ البحيرة'],['Dune bakery','مخبز الكثبان']],
  event:[['Sunset acoustic night','أمسية موسيقية عند الغروب'],['Seaside makers market','سوق الحرف على البحر'],['Open-air cinema','سينما في الهواء الطلق'],['Beach art afternoon','فنون الشاطئ']],
  activity:[['Coastal sailing','الإبحار الساحلي'],['Morning paddleboarding','التجديف الصباحي'],['Guided snorkeling','الغطس مع مرشد'],['Beach yoga','يوغا الشاطئ'],['Sunset walk','جولة عند الغروب']]
} as const;
for (const [d,destination] of destinations.entries()) {
  await db.destination.upsert({where:{id:destination.id},create:destination,update:{}});
  for (const [c,name] of compounds[d].entries()) {
    const compoundId = destination.id+'-'+(c+1);
    await db.compound.upsert({where:{id:compoundId},create:{id:compoundId,name,nameAr:compoundsAr[d][c],destinationId:destination.id},update:{}});
    for(let p=0;p<4;p++){
      const i=d*20+c*4+p, j=i%names.length;
      const id='stay-'+String(i+1).padStart(2,'0');
      const record={id,ownerId:owner.id,compoundId,name:names[j]+(c>0?' · '+name:''),
        nameAr:namesAr[j]+(c>0?' · '+compoundsAr[d][c]:''),
        description:'Spend your mornings on a sunny terrace and your evenings by the water. This coastal stay has an equipped kitchen, comfortable bedrooms and space to unwind.',
        descriptionAr:'اقضِ صباحك على شرفة مشمسة ومساءك على البحر. تضم الإقامة مطبخًا مجهزًا وغرف نوم مريحة ومساحة للاسترخاء.',
        type:types[j%types.length],capacity:4+p*2,bedrooms:2+p,bathrooms:1+p%3,nightly:(3200+p*650+c*300-d*550)*100,
        image:'/images/stay-'+(1+i%3)+'.webp',amenities:p%2?['Beach access','Wi-Fi','Air conditioning']:['Pool','Beach access','Wi-Fi'],
        status: i===39?'REVIEW' as const:'PUBLISHED' as const,verified:i!==39,demo:true,createdAt:new Date(Date.UTC(2026,0,1,0,0,40-i))};
      await db.property.upsert({where:{id},create:record,update:{}});
      if (i<12) {
        const review={id:'demo-review-'+i,propertyId:id,name:['Salma','Youssef','Farida'][i%3],stars:i%4===3?4:5,comment:'A lovely seaside stay with an easy check-in and plenty of space for the family.'};
        await db.review.upsert({where:{id:review.id},create:review,update:{}});
      }
    }
  }
  for (const [kind,list] of Object.entries(experiences)) {
    const count=kind==='event'?(d===0?8:7):10;
    for(let i=0;i<count;i++){
      const [name,nameAr]=list[i%list.length];
      const id=destination.id+'-'+kind+'-'+i;
      const record={id,destinationId:destination.id,kind,name:name+(i>=list.length?' · '+compounds[d][i%5]:''),
        nameAr:nameAr+(i>=list.length?' · '+compoundsAr[d][i%5]:''),
        price:(kind==='event'?250:kind==='restaurant'?360:600)*100,image:kind==='restaurant'?'/images/dine.webp':'/images/sail.webp'};
      await db.experience.upsert({where:{id},create:record,update:{}});
    }
  }
}
const customer=await db.user.findUniqueOrThrow({where:{email:'customer@mentors.test'}});
const dayFromNow=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
for(const [index,status] of (['PENDING','CONFIRMED','COMPLETED','CANCELLED'] as BookingStatus[]).entries()){
  const id='demo-booking-'+index;
  const stay=await db.property.findUniqueOrThrow({where:{id:'stay-0'+(index+4)}});
  const offset=index===2?-14:45+index*5;
  const checkIn=dayFromNow(offset),checkOut=dayFromNow(offset+3);
  const pricing=quote(stay.nightly,3);
  await db.booking.upsert({where:{id},update:{},create:{
    id,status,checkIn:new Date(checkIn),checkOut:new Date(checkOut),deadline:new Date(Date.now()+86400000),
    requestKey:'demo-seed-'+index,customerId:customer.id,propertyId:stay.id,guests:4,...pricing,
    checkedInAt:index===2?new Date(checkIn):null,
    itinerary:index===1?[{day:checkIn,name:'Coastal sailing',nameAr:'الإبحار الساحلي',price:60000}]:undefined,
    payments:index===1||index===2?{create:{provider:'sandbox',state:'CAPTURED',amount:pricing.deposit,entries:{create:[
      {account:'sandbox_cash',amount:pricing.deposit},
      {account:'platform_commission',amount:-pricing.commission},
      {account:'owner_payable',amount:pricing.commission-pricing.deposit}
    ]}}}:undefined
  }});
}
console.log('Seeded 2 destinations, 10 compounds, 40 listings, 55 experiences and 3 role accounts.');
await db.$disconnect();
