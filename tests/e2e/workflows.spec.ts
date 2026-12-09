import { test, expect, type Page } from '@playwright/test';
import { db, today } from '../../backend/src/core';
import { mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { hashPassword } from '../../backend/src/modules/auth';
const customerOrigin=process.env.CUSTOMER_TEST_ORIGIN??'http://127.0.0.1:3000';
const ownerOrigin=process.env.OWNER_TEST_ORIGIN??'http://127.0.0.1:5173';
const adminOrigin=process.env.ADMIN_TEST_ORIGIN??'http://127.0.0.1:5174';
const samplePhoto='frontend/customer/public/images/stay-1.webp';
const iso=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
async function verifyResponsiveWidth(page:Page) {
  const original=page.viewportSize()!;
  try{
    for(const width of [360,390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth),{message:`Viewport width ${width}px`}).toBeLessThanOrEqual(width);
    }
  }finally{await page.setViewportSize(original);}
}
async function screenshot(page:Page,name:string) {
  await mkdir('previews',{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'previews/'+name+'.png',fullPage:name.includes('home'),animations:'disabled'});
  if(name.endsWith('-desktop')&&!name.includes('home')){
    const original=page.viewportSize()!;
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:'previews/'+name.replace('-desktop','-mobile')+'.png',animations:'disabled'});
    await page.setViewportSize(original);
  }
}
async function refinementCapture(page:Page,name:string) {
  const directory=process.env.UI_REFINEMENT_CAPTURES;
  if(!directory)return;
  await mkdir(directory,{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:directory+'/'+name+'.jpg',type:'jpeg',quality:90});
}
async function signIn(page:Page,origin:string,email:string,password:string) {
  await page.goto(origin);
  await page.getByLabel('Email address').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}

test('portal authentication feedback and dashboard controls with temporary accounts',async ({browser})=>{
  const fixturePassword=randomUUID();
  const hash=await hashPassword(fixturePassword);
  const key=randomUUID();
  const ownerEmail=`phase7-owner-${key}@mentors.test`;
  const adminEmail=`phase7-admin-${key}@mentors.test`;
  const customerEmail=`phase7-customer-${key}@mentors.test`;
  await db.user.createMany({data:[
    {email:ownerEmail,name:'Phase Seven Owner',password:hash,role:'OWNER'},
    {email:adminEmail,name:'Phase Seven Admin',password:hash,role:'ADMIN'},
    {email:customerEmail,name:'Phase Seven Customer',password:hash,role:'CUSTOMER'}
  ]});
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  try{
    const customerLogin=await context.request.post(customerOrigin+'/api/auth/login?portal=CUSTOMER',{data:{email:customerEmail,password:fixturePassword}});
    expect(customerLogin.ok()).toBe(true);
    for(const [email,origin,portal] of [[ownerEmail,ownerOrigin,'owner'],[adminEmail,adminOrigin,'admin']] as const) {
      const page=await context.newPage();
      try{
        await page.goto(origin);
        if(portal==='owner'){
          await page.getByRole('button',{name:'Become a host'}).click();
          await expect(page.getByRole('heading',{name:'Become a host'})).toBeVisible();
          await screenshot(page,'owner-onboarding-desktop');
          await page.getByRole('button',{name:'Use an existing account'}).click();
        }
        await screenshot(page,`${portal}-sign-in-desktop`);
        await verifyResponsiveWidth(page);
        await expect(page.locator('main.login')).toHaveCSS('background-size',/^cover(?:, cover)*$/);
        await expect(page.locator('main.login')).toHaveCSS('background-repeat',/^no-repeat(?:, no-repeat)*$/);
        const field=page.getByLabel('Password',{exact:true});
        await page.getByRole('button',{name:'Show password'}).click();
        await expect(field).toHaveAttribute('type','text');
        await page.getByRole('button',{name:'Show password'}).click();
        await expect(field).toHaveAttribute('type','password');
        await page.getByLabel('Email address').fill(email);
        await field.fill(fixturePassword);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Welcome, Phase'})).toBeVisible();
        await screenshot(page,`${portal}-phase7-overview-desktop`);
        await verifyResponsiveWidth(page);
        await page.getByRole('button',{name:'Navigation',exact:true}).click();
        await expect(page.getByRole('navigation',{name:'Dashboard navigation'})).toBeHidden();
        await page.getByRole('button',{name:'Navigation',exact:true}).click();
        if(portal==='admin'){
          await page.getByRole('link',{name:'Accounts',exact:true}).click();
          await page.getByRole('searchbox',{name:'Search accounts'}).fill(ownerEmail);
          await expect(page.getByText(ownerEmail,{exact:true})).toBeVisible();
          await page.getByLabel('Role',{exact:true}).selectOption('ADMIN');
          await expect(page.getByText('No matching accounts')).toBeVisible();
        }else{
          await page.getByRole('link',{name:'Identity verification',exact:true}).click();
          await expect(page.getByLabel('Proof of rental authorization')).toBeVisible();
          await screenshot(page,'owner-onboarding-verification-desktop');
          await page.getByLabel('Legal name').fill('Phase Seven Owner');
          await page.getByRole('button',{name:'Save application draft'}).click();
          await expect(page.getByRole('status')).toContainText('Name saved.');
          await page.reload();
          await expect(page.getByLabel('Legal name')).toHaveValue('Phase Seven Owner');
        }
        if(portal==='admin'){
          const ownerSession=await context.request.get(ownerOrigin+'/api/auth/me?portal=OWNER');
          expect((await ownerSession.json()).email).toBe(ownerEmail);
          await page.getByRole('button',{name:'Sign out'}).click();
          await expect(page.getByRole('heading',{name:'Welcome back'})).toBeVisible();
          const ownerAfterLogout=await context.request.get(ownerOrigin+'/api/auth/me?portal=OWNER');
          expect((await ownerAfterLogout.json()).email).toBe(ownerEmail);
          const customerAfterLogout=await context.request.get(customerOrigin+'/api/auth/me?portal=CUSTOMER');
          expect((await customerAfterLogout.json()).email).toBe(customerEmail);
        }
      }finally{await page.close();}
    }
  }finally{
    await context.close();
    const emails=[ownerEmail,adminEmail,customerEmail];
    await db.session.deleteMany({where:{user:{email:{in:emails}}}});
    await db.user.deleteMany({where:{email:{in:emails}}});
  }
});

test('customer gallery, availability and sign-in controls work from the marketplace',async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto(customerOrigin);
  const card=page.locator('.stay-card .image-button').first();
  await card.click();
  const detail=page.getByRole('dialog');
  await expect(detail).toBeVisible();
  const next=detail.getByRole('button',{name:'Next photo'});
  if(await next.count()){
    const photo=detail.locator('.detail-photo');
    const first=await photo.getAttribute('src');
    await next.click();
    await expect(photo).not.toHaveAttribute('src',first!);
  }
  const availability=page.waitForResponse(response=>response.url().includes('/availability?')&&response.ok());
  await detail.getByText('Check available dates',{exact:true}).click();
  await availability;
  await expect(detail.locator('.stay-calendar-grid button')).toHaveCount(28);
  await screenshot(page,'customer-phase7-calendar-desktop');
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(card).toBeFocused();
  await page.getByRole('button',{name:'Sign in',exact:true}).first().click();
  const auth=page.getByRole('dialog',{name:'Account'});
  await expect(auth).toBeVisible();
  await screenshot(page,'customer-sign-in-desktop');
  await auth.getByRole('button',{name:'Create an account'}).click();
  await expect(auth.getByText('Use at least 8 characters')).toBeVisible();
  await expect(auth.getByLabel('Password',{exact:true})).toHaveAttribute('minlength','8');
});
test('customer, owner and admin complete a local reservation',async ({browser})=>{
  const password=randomUUID();
  const key=randomUUID();
  const ownerEmail=`browser-owner-${key}@mentors.test`;
  const adminEmail=`browser-admin-${key}@mentors.test`;
  const email=`browser-guest-${key}@mentors.test`;
  const hash=await hashPassword(password);
  const fixtures=await db.user.createManyAndReturn({data:[
    {email:ownerEmail,name:'Mariam Browser',role:'OWNER',password:hash,verified:true},
    {email:adminEmail,name:'Omar Browser',role:'ADMIN',password:hash,verified:true}
  ],select:{id:true,email:true}});
  const ownerId=fixtures.find(item=>item.email===ownerEmail)!.id;
  const customer=await browser.newContext({viewport:{width:1440,height:1000}});
  const owner=await browser.newContext({viewport:{width:1440,height:1000}});
  await owner.addInitScript(()=>{
    const state=window as Window&{notificationSoundCount:number};
    state.notificationSoundCount=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args:Parameters<typeof start>){
      state.notificationSoundCount++;
      return start.apply(this,args);
    };
  });
  const admin=await browser.newContext({viewport:{width:1440,height:1000}});
  const p=await customer.newPage(), o=await owner.newPage(), a=await admin.newPage();
  const title='Marina Garden Chalet '+Date.now().toString(16).replace(/\d/g,n=>String.fromCharCode(97+Number(n)));
  try {
  await signIn(o,ownerOrigin,ownerEmail,password);
  await expect(o.getByRole('heading',{name:'Welcome, Mariam'})).toBeVisible();
  await screenshot(o,'owner-overview-desktop');
  await o.getByRole('button',{name:'Add property',exact:true}).click();
  await screenshot(o,'owner-wizard-desktop');
  await o.getByLabel('Name (English)').fill(title);
  await o.getByLabel('Name (Arabic)').fill('إقامة اختبار المتصفح');
  await o.getByLabel('Description (English)').fill('A test villa with room for a family to spend a few days by the coast.');
  await o.getByLabel('Description (Arabic)').fill('فيلا ساحلية تجريبية تتسع لإقامة العائلة بجوار البحر.');
  await o.getByRole('button',{name:'Continue'}).click();
  await o.locator('select[name=compoundId]').selectOption('north-coast-1');
  await o.getByRole('button',{name:'Continue'}).click();
  await o.getByLabel('Guest capacity').fill('6');
  await o.getByLabel('Bedrooms').fill('3');
  await o.getByLabel('Bathrooms').fill('2');
  await o.getByRole('button',{name:'Continue'}).click();
  await o.getByLabel('Nightly price (EGP)').fill('4100');
  await o.getByRole('button',{name:'Continue'}).click();
  await o.getByLabel('Upload property photos').setInputFiles([samplePhoto,'frontend/customer/public/images/stay-2.webp']);
  await o.getByRole('button',{name:'Continue'}).click();
  await expect(o.getByRole('heading',{name:'Review listing'})).toBeVisible();
  await o.getByRole('button',{name:'Back',exact:true}).click();
  await expect(o.getByRole('img',{name:'Property photo 2'})).toBeVisible();
  const newCover=await o.getByRole('img',{name:'Property photo 2'}).getAttribute('src');
  await o.getByRole('button',{name:'Make cover',exact:true}).click();
  await expect(o.getByRole('img',{name:'Property photo 1'})).toHaveAttribute('src',newCover!);
  await o.getByRole('button',{name:'Save and close'}).click();
  await expect(o.getByRole('dialog')).toBeHidden();
  await o.reload();
  await o.getByRole('button',{name:'Resume listing draft'}).click();
  await expect(o.getByRole('img',{name:'Property photo 1'})).toHaveAttribute('src',newCover!);
  await screenshot(o,'owner-listing-media-desktop');
  await o.getByRole('button',{name:'Continue'}).click();
  await expect(o.getByRole('heading',{name:'Review listing'})).toBeVisible();
  await expect(o.getByRole('dialog').getByText(title,{exact:true})).toBeVisible();
  await screenshot(o,'owner-listing-review-desktop');
  await o.getByRole('button',{name:'Save draft'}).click();
  await expect(o.getByRole('dialog')).toBeHidden();
  await o.getByRole('link',{name:'Properties'}).click();
  const row=o.locator('.dash-row').filter({hasText:title});
  await row.getByRole('button',{name:'Submit for review'}).click();
  await expect(row.getByText('Review',{exact:true})).toBeVisible();
  await o.getByRole('link',{name:'Calendar'}).click();
  await expect(o.getByRole('heading',{name:'Availability calendar'})).toBeVisible();
  await expect(o.getByRole('heading',{name:'Night-by-night availability'})).toBeVisible();
  await expect(o.locator('.inventory-days > *')).toHaveCount(14);
  await screenshot(o,'owner-calendar-desktop');
  await signIn(a,adminOrigin,adminEmail,password);
  await expect(a.getByRole('heading',{name:'Welcome, Omar'})).toBeVisible();
  await screenshot(a,'admin-overview-desktop');
  await a.getByRole('link',{name:'Homepage content'}).click();
  await expect(a.getByLabel('Headline (English)')).toBeVisible();
  await screenshot(a,'admin-homepage-content-desktop');
  await a.getByRole('link',{name:'Audit log'}).click();
  await expect(a.getByRole('heading',{name:'Audit log'})).toBeVisible();
  await expect(a.getByRole('button',{name:'Filter audit records'})).toBeVisible();
  await screenshot(a,'admin-audit-desktop');
  await a.getByRole('link',{name:'Calendar',exact:true}).click();
  await expect(a.getByRole('heading',{name:'Night-by-night availability'})).toBeVisible();
  await expect(a.locator('.inventory-days > *')).toHaveCount(14);
  await a.getByRole('link',{name:'Properties'}).click();
  await expect(a.locator('.dash-row').filter({hasText:title})).toBeVisible();
  await screenshot(a,'admin-property-verification-desktop');
  await a.locator('.dash-row').filter({hasText:title}).getByRole('button',{name:'Publish'}).click();
  await a.getByRole('dialog',{name:'Publish this property?'}).getByLabel('Reason').fill('Listing passed the publication review');
  await a.getByRole('dialog',{name:'Publish this property?'}).getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(a.locator('.dash-row').filter({hasText:title}).getByText('Published',{exact:true})).toBeVisible();
  await p.goto(customerOrigin);
  await expect(p.getByRole('heading',{name:'Popular destinations'})).toBeVisible();
  await expect(p.getByRole('button',{name:/North Coast.*compounds/})).toBeVisible();
  await screenshot(p,'customer-home-desktop');
  await verifyResponsiveWidth(p);
  await p.getByRole('button',{name:'Sign in',exact:true}).click();
  await p.getByRole('button',{name:'Create an account',exact:true}).click();
  const registration=p.getByRole('dialog');
  await registration.getByLabel('Full name').fill('Browser Guest');
  await registration.getByLabel('Email address').fill(email);
  await registration.getByLabel('Password').fill(password!);
  await registration.getByRole('button',{name:'Register and sign in'}).click();
  await p.getByRole('button',{name:'My bookings',exact:true}).click();
  await p.getByRole('button',{name:'Identity verification',exact:true}).click();
  await p.getByLabel('Legal name').fill('Browser Guest '+email.split('@')[0]);
  await p.getByLabel('Identity image').setInputFiles(samplePhoto);
  await screenshot(p,'customer-identity-desktop');
  await p.getByRole('button',{name:'Submit for identity review'}).click();
  await expect(p.getByText('Pending review',{exact:true})).toBeVisible();
  await a.getByRole('link',{name:'Identity verification'}).click();
  const review=a.locator('article').filter({hasText:'Browser Guest '+email.split('@')[0]});
  await expect(review.getByRole('link',{name:'View ID'})).toBeVisible();
  await screenshot(a,'admin-identity-review-desktop');
  await review.getByRole('button',{name:'Approve',exact:true}).click();
  await a.getByRole('dialog',{name:'Submit this identity review decision?'}).getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(review.getByText('Approved',{exact:true})).toBeVisible();
  await p.reload();
  await expect(p.getByRole('button',{name:'My bookings',exact:true})).toBeVisible();
  await p.getByRole('button',{name:'Search',exact:true}).click();
  await expect(p.getByText(title,{exact:true})).toBeVisible();
  await screenshot(p,'customer-search-desktop');
  await verifyResponsiveWidth(p);
  await p.getByText(title,{exact:true}).click();
  await expect(p.getByRole('dialog').getByRole('heading',{name:title})).toBeVisible();
  await p.getByRole('button',{name:'Photo 2',exact:true}).click();
  const galleryImage=p.getByRole('dialog').locator('.detail-photo');
  await expect(galleryImage).toHaveAttribute('src',/\/api\/media\//);
  expect(await galleryImage.evaluate((img:HTMLImageElement)=>img.decode().then(()=>img.naturalWidth))).toBeGreaterThan(0);
  await screenshot(p,'customer-property-desktop');
  await verifyResponsiveWidth(p);
  await p.getByRole('dialog').getByLabel('Check-in',{exact:true}).fill(iso(26));
  await p.getByRole('dialog').getByLabel('Check-out',{exact:true}).fill(iso(28));
  await screenshot(p,'customer-request-desktop');
  await o.getByRole('button',{name:'Notifications',exact:true}).click();
  await o.getByRole('button',{name:'Notification sound',exact:true}).click();
  await expect(o.getByRole('button',{name:'Test sound',exact:true})).toBeVisible();
  await o.getByRole('button',{name:'Notifications',exact:true}).click();
  await p.getByRole('button',{name:'Request booking'}).click();
  await expect(p.locator('.booking-card').filter({hasText:title}).getByText('Pending',{exact:true})).toBeVisible();
  await expect(o.locator('.notice-toasts').getByText('You have a new booking request.')).toHaveCount(1);
  await expect.poll(()=>o.evaluate(()=>(window as Window&{notificationSoundCount:number}).notificationSoundCount)).toBe(1);
  await expect(p.locator('.notice-toasts').getByText('Your booking request was submitted.')).toHaveCount(1);
  await expect(a.locator('.notice-toasts').getByText('A new booking request was submitted.')).toHaveCount(1);
  await o.getByRole('button',{name:'Notifications',exact:true}).click();
  await expect(o.locator('.notice-center').getByText('You have a new booking request.')).toBeVisible();
  await expect(o.getByRole('button',{name:'Notification sound',exact:true})).toHaveAttribute('aria-pressed','true');
  await screenshot(o,'owner-notifications-desktop');
  await o.getByRole('button',{name:'Notifications',exact:true}).click();
  await o.getByRole('link',{name:'Bookings',exact:true}).click();
  const request=o.locator('.dash-row').filter({hasText:title});
  await expect(request.getByRole('button',{name:'Approve'})).toBeVisible();
  await screenshot(o,'owner-request-desktop');
  await request.getByRole('button',{name:'Approve'}).click();
  await expect(p.locator('.notice-toasts').getByText('Your stay is held. Pay the deposit to confirm.')).toHaveCount(1);
  await expect(request.getByText('Awaiting payment')).toBeVisible();
  await p.getByRole('button',{name:'My bookings',exact:true}).click();
  await p.locator('.booking-card').filter({hasText:title}).getByRole('button',{name:'Pay deposit'}).click();
  await expect(p.getByRole('dialog',{name:'Sandbox checkout'})).toBeVisible();
  await screenshot(p,'customer-sandbox-checkout-desktop');
  await p.getByRole('button',{name:'Simulate deposit payment'}).click();
  await expect(p.locator('.booking-card').filter({hasText:title}).getByText('Confirmed',{exact:true})).toBeVisible();
  await screenshot(p,'customer-bookings-desktop');
  await p.locator('.booking-card').filter({hasText:title}).getByRole('button',{name:'My Vacation'}).click();
  await expect(p.getByRole('heading',{name:'Your vacation itinerary'})).toBeVisible();
  await screenshot(p,'customer-vacation-desktop');
  await p.getByRole('button',{name:'Edit itinerary'}).click();
  const firstStop=p.locator('.itinerary-item').first();
  await firstStop.getByRole('button',{name:'Remove activity'}).click();
  await p.getByRole('button',{name:'Save itinerary'}).click();
  await p.getByRole('button',{name:'Support',exact:true}).click();
  await p.getByLabel('Subject',{exact:true}).fill(title);
  await p.getByLabel('How can we help?').fill('Please confirm where to find the arrival information.');
  await p.getByRole('button',{name:'Send ticket'}).click();
  await expect(p.getByRole('heading',{name:title,exact:true})).toBeVisible();
  await a.getByRole('link',{name:'Support',exact:true}).click();
  const ticket=a.locator('article').filter({has:a.getByRole('heading',{name:title,exact:true})});
  await ticket.getByLabel('Resolution').fill('Arrival details will be available after confirmation.');
  await ticket.getByRole('button',{name:'Resolve ticket'}).click();
  await expect(ticket.getByText('Resolved',{exact:false})).toBeVisible();
  await a.getByRole('link',{name:'Finances'}).click();
  await expect(a.getByText(title,{exact:true})).toBeVisible();
  await screenshot(a,'admin-finances-desktop');
  const bookingList=await p.request.get(customerOrigin+'/api/bookings?portal=CUSTOMER');
  const booking=(await bookingList.json()).find((item:{property:{name:string}})=>item.property.name===title);
    // Move this browser-owned fixture to check-in day without altering the server clock.
    await db.booking.update({where:{id:booking.id},data:{checkIn:new Date(today()),checkOut:new Date(iso(2))}});
    await p.getByRole('button',{name:'My bookings',exact:true}).click();
    const guestStay=p.locator('.booking-card').filter({hasText:title});
    await guestStay.getByRole('button',{name:'Confirm check-in'}).click();
    await expect(guestStay.getByText('Checked in',{exact:true})).toBeVisible();
    await a.reload();
    const payout=a.locator('article').filter({hasText:title}).filter({has:a.getByRole('button',{name:'Simulate payout'})});
    await payout.getByRole('button',{name:'Simulate payout'}).click();
    await expect(a.locator('article').filter({hasText:title}).getByText('Simulated',{exact:true})).toBeVisible();
    await screenshot(a,'admin-payouts-desktop');
    await o.reload();
    await expect(o.getByRole('heading',{name:'Bookings'})).toBeVisible();
    await o.getByRole('button',{name:'Notifications',exact:true}).click();
    await expect(o.getByRole('button',{name:'Notification sound',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(o.locator('.notice-toasts .notice-toast')).toHaveCount(0);
    await o.getByRole('button',{name:'Notifications',exact:true}).click();
    await request.getByRole('button',{name:'Checkout',exact:true}).click();
    await request.getByRole('button',{name:'Complete',exact:true}).click();
    await expect(request.getByText('Completed',{exact:true})).toBeVisible();
    await p.getByRole('button',{name:'My bookings',exact:true}).click();
    await guestStay.getByRole('button',{name:'Write a review'}).click();
    await guestStay.getByLabel('Review',{exact:true}).fill('A beautiful stay by the Egyptian coast.');
    await guestStay.getByRole('button',{name:'Publish review'}).click();
    await expect(guestStay.getByRole('button',{name:'Write a review'})).toBeHidden();
    await o.getByRole('link',{name:'Reviews',exact:true}).click();
    await o.reload();
    await expect(o.getByText('A beautiful stay by the Egyptian coast.')).toBeVisible();
  await o.setViewportSize({width:390,height:844});
  await o.getByRole('link',{name:'Overview'}).click();
  await screenshot(o,'owner-overview-mobile');
  await a.setViewportSize({width:390,height:844});
  await a.getByRole('link',{name:'Overview'}).click();
  await screenshot(a,'admin-overview-mobile');
  } finally {
    await Promise.all([customer.close(),owner.close(),admin.close()]);
    const guest=await db.user.findUnique({where:{email},select:{id:true}});
    const ids=[...fixtures.map(item=>item.id),...(guest?[guest.id]:[])];
    const propertyIds=(await db.property.findMany({where:{ownerId},select:{id:true}})).map(item=>item.id);
    const booking={propertyId:{in:propertyIds}};
    const bookingIds=(await db.booking.findMany({where:booking,select:{id:true}})).map(item=>item.id);
    await db.$transaction([
      db.ledger.deleteMany({where:{payment:{booking}}}),db.refund.deleteMany({where:{payment:{booking}}}),
      db.payment.deleteMany({where:{booking}}),db.review.deleteMany({where:{propertyId:{in:propertyIds}}}),
      db.blackout.deleteMany({where:{propertyId:{in:propertyIds}}}),db.booking.deleteMany({where:booking}),
      db.notification.deleteMany({where:{OR:[{propertyId:{in:propertyIds}},{bookingId:{in:bookingIds}}]}}),db.property.deleteMany({where:{id:{in:propertyIds}}}),
      db.supportTicket.deleteMany({where:{requesterId:{in:ids}}}),db.identityAudit.deleteMany({where:{subjectId:{in:ids}}}),
      db.adminAudit.deleteMany({where:{actorId:{in:ids}}}),db.user.deleteMany({where:{id:{in:ids}}})
    ]);
  }
});
test('live toasts open the right record in each portal and drawers preserve confirmations',async ({browser})=>{
  const key=randomUUID();
  const password=randomUUID();
  const hash=await hashPassword(password);
  const [guest,host,staff]=await Promise.all((['CUSTOMER','OWNER','ADMIN'] as const).map(role=>
    db.user.create({data:{email:key+'-'+role.toLowerCase()+'@mentors.test',name:'Preview '+role,password:hash,role,verified:true}})
  ));
  const property=await db.property.create({data:{
    ownerId:host.id,compoundId:'north-coast-1',name:'Preview Beach House '+key.slice(0,8),nameAr:'بيت ساحلي',
    description:'A listing for the notification and preview workflow.',descriptionAr:'عقار لاختبار المعاينة',
    type:'Beach house',capacity:4,bedrooms:2,bathrooms:2,nightly:200000,image:'/images/stay-1.webp',
    amenities:['Pool'],status:'DRAFT'
  }});
  const sessions=await Promise.all([browser.newContext(),browser.newContext(),browser.newContext({viewport:{width:390,height:844}})]);
  const [c,o,a]=await Promise.all(sessions.map(context=>context.newPage()));
  const nativeDialogs:string[]=[];
  for(const page of [c,o,a])page.on('dialog',dialog=>{nativeDialogs.push(dialog.type());void dialog.dismiss();});
  const message=(page:Page,text:string)=>page.locator('.notice-toast').filter({hasText:text}).getByRole('button',{name:'View details',exact:true});
  async function expectTopCenter(page:Page,text:string) {
    const toast=message(page,text);
    await expect(toast).toHaveCount(1);
    await expect(toast).toBeVisible();
    const box=await page.locator('.notice-toasts').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(40);
    expect(Math.abs(box!.x+box!.width/2-page.viewportSize()!.width/2)).toBeLessThan(2);
    expect(box!.width).toBe(Math.min(400,page.viewportSize()!.width-32));
    return toast;
  }
  try {
    await o.addInitScript(()=>{
      const state=window as Window&{notificationSoundCount:number};
      state.notificationSoundCount=0;
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args:Parameters<typeof start>){
        state.notificationSoundCount++;
        return start.apply(this,args);
      };
    });
    await db.notification.create({data:{userId:host.id,category:'INFO',message:'Historical preview notice',messageAr:'إشعار سابق'}});
    const login=await c.request.post(customerOrigin+'/api/auth/login?portal=CUSTOMER',{data:{email:guest.email,password}});
    expect(login.ok()).toBe(true);
    await Promise.all([c.goto(customerOrigin),signIn(o,ownerOrigin,host.email,password),signIn(a,adminOrigin,staff.email,password)]);
    for(const page of [o,a])await expect(page.getByRole('heading',{name:'Welcome, Preview'})).toBeVisible();
    await c.getByRole('button',{name:'My bookings',exact:true}).click();
    await expect(c.getByRole('heading',{name:'My bookings'})).toBeVisible();
    await o.getByRole('button',{name:'Notifications',exact:true}).click();
    await expect(o.locator('.notice-center').getByText('Historical preview notice')).toBeVisible();
    await o.getByRole('button',{name:'Notification sound',exact:true}).click();
    await expect(o.getByRole('button',{name:'Test sound',exact:true})).toBeVisible();
    expect(await o.evaluate(()=>(window as Window&{notificationSoundCount:number}).notificationSoundCount)).toBe(0);
    await o.getByRole('button',{name:'Notifications',exact:true}).click();
    if(process.env.TEST_MP4_PATH) {
      const upload=await o.request.post(ownerOrigin+'/api/media/video?portal=OWNER',{
        data:await readFile(process.env.TEST_MP4_PATH),headers:{'Content-Type':'video/mp4'}
      });
      expect(upload.status()).toBe(201);
      const {url}=await upload.json();
      await db.property.update({where:{id:property.id},data:{video:url}});
      expect((await c.request.get(customerOrigin+url+'?portal=CUSTOMER')).status()).toBe(404);
    }
    const submit=await o.request.post(ownerOrigin+'/api/owner/properties/'+property.id+'/submit?portal=OWNER',{data:{}});
    expect(submit.ok()).toBe(true);
    const moderation=message(a,'A property is ready for review.');
    await moderation.click();
    const propertyDrawer=a.getByRole('dialog',{name:'Property details'});
    await expect(propertyDrawer.getByRole('heading',{name:property.name})).toBeVisible();
    await expect(propertyDrawer.getByText('Pool',{exact:true})).toBeVisible();
    await expect(propertyDrawer.getByRole('img')).toBeVisible();
    await expect(propertyDrawer.getByRole('button',{name:'Close',exact:true})).toBeFocused();
    if(process.env.TEST_MP4_PATH) {
      const video=propertyDrawer.locator('video');
      await expect(video).toBeVisible();
      const source=await video.getAttribute('src');
      expect((await a.request.get(new URL(source!,adminOrigin).href,{headers:{Range:'bytes=0-15'}})).status()).toBe(206);
    }
    await propertyDrawer.getByRole('button',{name:'Publish',exact:true}).click();
    await a.getByRole('dialog',{name:'Publish this property?'}).getByRole('button',{name:'Cancel',exact:true}).click();
    await expect(propertyDrawer.getByText('Review',{exact:true})).toBeVisible();
    await propertyDrawer.getByRole('button',{name:'Publish',exact:true}).click();
    await a.getByRole('dialog',{name:'Publish this property?'}).getByLabel('Reason').fill('Listing meets moderation requirements');
    await a.getByRole('dialog',{name:'Publish this property?'}).getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(propertyDrawer.getByText('Published',{exact:true})).toBeVisible();
    await a.keyboard.press('Escape');
    await expect(propertyDrawer).toHaveCount(0);
    const booking=await c.request.post(customerOrigin+'/api/bookings?portal=CUSTOMER',{data:{
      propertyId:property.id,checkIn:iso(25),checkOut:iso(27),guests:2,requestKey:randomUUID()
    }});
    expect(booking.ok()).toBe(true);
    const {id}=await booking.json();
    await Promise.all([
      expectTopCenter(c,'Your booking request was submitted.'),
      expectTopCenter(o,'You have a new booking request.'),
      expectTopCenter(a,'A new booking request was submitted.')
    ]);
    await message(a,'A new booking request was submitted.').click();
    const adminReservation=a.getByRole('dialog',{name:'Reservation details'});
    await expect(adminReservation.locator('dd').filter({hasText:guest.email})).toContainText('Preview CUSTOMER');
    await expect(adminReservation.getByRole('heading',{name:'Booking timeline'})).toBeVisible();
    await message(o,'You have a new booking request.').click();
    const reservation=o.getByRole('dialog',{name:'Reservation details'});
    await expect(reservation.getByText('Pending',{exact:true})).toBeVisible();
    await expect.poll(()=>o.evaluate(()=>(window as Window&{notificationSoundCount:number}).notificationSoundCount)).toBeGreaterThan(0);
    await reservation.getByRole('button',{name:'Approve',exact:true}).click();
    await message(c,'Your stay is held. Pay the deposit to confirm.').click();
    await expect(c.locator('.booking-card[data-notice-target=true]')).toContainText(property.name);
    expect((await c.request.get(customerOrigin+'/api/managed-properties/'+property.id+'?portal=CUSTOMER')).status()).toBe(403);
    expect((await browser.newContext().then(async context=>{
      try{return (await context.request.get(customerOrigin+'/api/bookings/'+id)).status();}
      finally{await context.close();}
    }))).toBe(401);
    expect(nativeDialogs).toEqual([]);
    await a.setViewportSize({width:1440,height:900});
    await a.goto(adminOrigin+'/settings');
    const saveSettings=a.getByRole('button',{name:'Save settings',exact:true});
    await saveSettings.click();
    const success=a.locator('.notice-toast[data-variant="SUCCESS"]');
    await expect(success).toContainText('Changes saved');
    const bar=success.locator('.notice-progress');
    await expect(bar).toHaveCSS('animation-duration','5s');
    await expect.poll(()=>bar.evaluate(element=>new DOMMatrixReadOnly(getComputedStyle(element).transform).a)).toBeLessThan(.98);
    await success.hover();
    await expect(bar).toHaveCSS('animation-play-state','paused');
    await refinementCapture(a,'toast-success');
    await a.mouse.move(5,400);
    await expect(bar).toHaveCSS('animation-play-state','running');
    await expect(success).toHaveCount(0,{timeout:7000});

    await a.route('**/api/admin/settings?portal=ADMIN',async route=>{
      if(route.request().method()!=='PUT')return route.continue();
      await route.fulfill({status:409,json:{error:'Could not save settings. Try again.'}});
    });
    await saveSettings.click();
    const error=a.locator('.notice-toast[data-variant="ERROR"]');
    await expect(error).toContainText('Could not save settings. Try again.');
    await error.focus();
    await expect(error.locator('.notice-progress')).toHaveCSS('animation-play-state','paused');
    await refinementCapture(a,'toast-error');
    await error.blur();
    await expect(error).toHaveCount(0,{timeout:7000});

    const messages=['Availability updated','Action needs attention','Settings reviewed','Queued update'];
    await db.notification.createMany({data:messages.map((text,index)=>({
      userId:staff.id,message:text,messageAr:'تحديث إداري '+(index+1),
      category:['SUCCESS','WARNING','INFO','INFO'][index],createdAt:new Date(Date.now()+4000-index*500)
    }))});
    const newRequest=await c.request.post(customerOrigin+'/api/bookings?portal=CUSTOMER',{data:{
      propertyId:property.id,checkIn:iso(32),checkOut:iso(34),guests:2,requestKey:randomUUID()
    }});
    expect(newRequest.ok()).toBe(true);
    const stack=a.locator('.notice-toast');
    await expect(stack).toHaveCount(3);
    await expect(stack.last()).toContainText(messages[2]);
    await expect(a.locator('.notice-toasts')).toHaveCSS('width','400px');
    const positions=await stack.evaluateAll(items=>items.map(item=>{
      const rect=item.getBoundingClientRect();return {top:rect.top,bottom:rect.bottom};
    }));
    expect(positions[1].top).toBeGreaterThan(positions[0].bottom);
    expect(positions[2].top).toBeGreaterThan(positions[1].bottom);
    await refinementCapture(a,'toast-stack');
    await expect(stack.filter({hasText:'Queued update'})).toBeVisible({timeout:8000});
    await a.getByRole('button',{name:'العربية',exact:true}).click();
    await expect(a.locator('.notice-toasts')).toHaveAttribute('dir','rtl');
    await expect(stack.filter({hasText:'تحديث إداري 4'})).toBeVisible();
    await expect(stack.filter({hasText:'Queued update'})).toHaveCount(0);
  } finally {
    await Promise.all(sessions.map(context=>context.close()));
    const reservationIds=(await db.booking.findMany({where:{propertyId:property.id},select:{id:true}})).map(item=>item.id);
    await db.$transaction([
      db.notification.deleteMany({where:{OR:[{bookingId:{in:reservationIds}},{propertyId:property.id}]}}),
      db.adminAudit.deleteMany({where:{actorId:staff.id}}),
      db.booking.deleteMany({where:{propertyId:property.id}}),
      db.property.delete({where:{id:property.id}}),
      db.mediaAsset.deleteMany({where:{ownerId:host.id}}),
      db.user.deleteMany({where:{id:{in:[guest.id,host.id,staff.id]}}})
    ]);
  }
});

test('administrators provision listings and owners pause, delete and restore them',async ({browser,request})=>{
  // Browser contexts share one loopback IP, including the reservation workflow immediately before this one.
  await expect.poll(async()=>{
    const health=await request.get(customerOrigin+'/api/health');
    if(health.status()===429)return 0;
    return Number(/\br=(\d+)/.exec(health.headers().ratelimit??'')?.[1]??Infinity);
  },{timeout:65_000,intervals:[5000]}).toBeGreaterThan(200);
  const key=randomUUID();
  const password=randomUUID();
  const email=key+'-host@mentors.test';
  const title='Management beach house '+key.slice(0,8);
  const staff=await db.user.create({data:{
    email:key+'-staff@mentors.test',name:'Management Staff',role:'ADMIN',password:await hashPassword(password),verified:true
  }});
  const adminSession=await browser.newContext();
  const ownerSession=await browser.newContext();
  try{
    const admin=await adminSession.newPage(),owner=await ownerSession.newPage();
    await signIn(admin,adminOrigin,staff.email,password);
    await admin.getByRole('link',{name:'Accounts',exact:true}).click();
    await admin.getByRole('button',{name:'Create account',exact:true}).click();
    const form=admin.getByRole('dialog',{name:'Create account'});
    await form.getByLabel('Display name').fill('Management Host');
    await form.getByLabel('Email address').fill(email);
    await form.getByRole('combobox').selectOption('OWNER');
    await form.getByLabel('Initial password').fill(password);
    await form.getByLabel('Reason').fill('Provision a requested owner account');
    await form.getByRole('button',{name:'Create account',exact:true}).click();
    await expect(form).toHaveCount(0);
    const host=await db.user.update({where:{email},data:{verified:true}});
    expect(host.role).toBe('OWNER');
    await admin.getByRole('link',{name:'Properties',exact:true}).click();
    await admin.getByRole('button',{name:'Add property',exact:true}).click();
    const wizard=admin.getByRole('dialog',{name:'Add property'});
    const next=wizard.getByRole('button',{name:'Continue',exact:true});
    await wizard.getByLabel('Owner email').fill(email);
    await wizard.getByLabel('Name (English)').fill(title);
    await wizard.getByLabel('Name (Arabic)').fill(title);
    await wizard.getByLabel('Description (English)').fill('An administrator-created property for lifecycle testing.');
    await wizard.getByLabel('Description (Arabic)').fill('عقار لاختبار الحذف والاستعادة');
    await next.click();
    await wizard.getByLabel('Compound').selectOption('north-coast-1');
    await next.click();
    await wizard.getByLabel('Guest capacity').fill('4');
    await wizard.getByLabel('Bedrooms').fill('2');
    await wizard.getByLabel('Bathrooms').fill('2');
    await next.click();
    await wizard.getByLabel('Nightly price (EGP)').fill('4000');
    await next.click();
    await next.click();
    await wizard.getByLabel('Reason').fill('Create the approved listing draft');
    await wizard.getByRole('button',{name:'Save draft',exact:true}).click();
    await expect(wizard).toHaveCount(0);
    const adminRow=admin.locator('.dash-row').filter({hasText:title});
    await adminRow.getByRole('button',{name:'Publish',exact:true}).click();
    const publication=admin.getByRole('dialog',{name:'Publish this property?'});
    await publication.getByLabel('Reason').fill('Listing passed moderation');
    await publication.getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(adminRow.getByText('Published',{exact:true})).toBeVisible();
    const property=await db.property.findFirstOrThrow({where:{ownerId:host.id,name:title}});
    const publicUrl=customerOrigin+'/api/properties/'+property.id;
    expect((await ownerSession.request.get(publicUrl)).status()).toBe(200);
    await signIn(owner,ownerOrigin,email,password);
    await owner.getByRole('link',{name:'Properties',exact:true}).click();
    const ownerRow=owner.locator('.dash-row').filter({hasText:title});
    await ownerRow.getByRole('button',{name:'Unpublish',exact:true}).click();
    await expect(ownerRow.getByText('Unpublished',{exact:true})).toBeVisible();
    expect((await ownerSession.request.get(publicUrl)).status()).toBe(404);
    await ownerRow.getByRole('button',{name:'Republish',exact:true}).click();
    await expect(ownerRow.getByText('Published',{exact:true})).toBeVisible();
    await ownerRow.getByRole('button',{name:'Delete',exact:true}).click();
    await owner.getByRole('dialog',{name:'Delete property?'}).getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(ownerRow).toHaveCount(0);
    await owner.getByRole('button',{name:'Deleted properties',exact:true}).click();
    await ownerRow.getByRole('button',{name:'Restore',exact:true}).click();
    await owner.getByRole('dialog',{name:'Restore property?'}).getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(ownerRow).toHaveCount(0);
    await owner.getByRole('button',{name:'Deleted properties',exact:true}).click();
    await expect(ownerRow.getByText('Draft',{exact:true})).toBeVisible();
    expect((await ownerSession.request.get(publicUrl)).status()).toBe(404);
  }finally{
    await Promise.all([adminSession.close(),ownerSession.close()]);
    const host=await db.user.findUnique({where:{email}});
    if(host)await db.property.deleteMany({where:{ownerId:host.id}});
    await db.adminAudit.deleteMany({where:{actorId:staff.id}});
    await db.user.deleteMany({where:{OR:[{id:staff.id},{email}]}});
  }
});

test('an approved customer can switch portals without signing in again',async ({browser})=>{
  const password=randomUUID();
  const key=randomUUID();
  const hash=await hashPassword(password);
  const email=`host-browser-${key}@mentors.test`;
  const adminEmail=`host-admin-${key}@mentors.test`;
  const customer=await db.user.create({data:{email,name:'Hosting Browser',password:hash,verified:true}});
  const adminAccount=await db.user.create({data:{email:adminEmail,name:'Host Reviewer',password:hash,role:'ADMIN'}});
  const guestContext=await browser.newContext({viewport:{width:1440,height:900}});
  const adminContext=await browser.newContext();
  try{
    const page=await guestContext.newPage(), reviewer=await adminContext.newPage();
    await page.goto(customerOrigin);
    const auth=await guestContext.request.post(customerOrigin+'/api/auth/login?portal=CUSTOMER',{data:{email,password}});
    expect(auth.ok()).toBe(true);
    await page.reload();
    await page.getByRole('button',{name:'Become a Host',exact:true}).click();
    await page.getByLabel('Proof of rental authorization').setInputFiles(samplePhoto);
    await page.getByRole('button',{name:'Submit host application'}).click();
    await expect(page.getByText('Pending review',{exact:true})).toBeVisible();
    await screenshot(page,'customer-host-application-desktop');
    await signIn(reviewer,adminOrigin,adminEmail,password);
    await reviewer.getByRole('link',{name:'Host applications'}).click();
    const application=reviewer.locator('article').filter({hasText:email});
    await application.getByRole('button',{name:'Approve hosting'}).click();
    await reviewer.getByRole('dialog',{name:'Submit the hosting decision?'}).getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(page.getByRole('button',{name:'Switch to Hosting',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Switch to Hosting',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Welcome, Hosting'})).toBeVisible();
    await expect(page).toHaveURL(new RegExp('^'+new URL(ownerOrigin).origin));
    await screenshot(page,'owner-switched-mode-desktop');
    await page.getByRole('button',{name:'Switch to Customer',exact:true}).click();
    await expect(page.getByRole('button',{name:'My bookings',exact:true})).toBeVisible();
    await expect(page).toHaveURL(new RegExp('^'+new URL(customerOrigin).origin));
    await expect(page.getByRole('button',{name:'Switch to Hosting',exact:true})).toBeVisible();
  }finally{
    await Promise.all([guestContext.close(),adminContext.close()]);
    await db.notification.deleteMany({where:{id:{startsWith:'host:'+customer.id+':'}}});
    await db.identityAudit.deleteMany({where:{subjectId:customer.id}});
    await db.user.deleteMany({where:{id:{in:[customer.id,adminAccount.id]}}});
  }
});

test('an administrator publishes a homepage announcement visible to customers',async ({browser})=>{
  const password=randomUUID();
  const email='homepage-admin-'+randomUUID()+'@mentors.test';
  const admin=await db.user.create({data:{email,name:'Homepage Reviewer',role:'ADMIN',password:await hashPassword(password)}});
  const previous=await db.homepageContent.findUnique({where:{id:'homepage'}});
  const title='Coastal homepage browser verification';
  const owner=await browser.newContext({viewport:{width:1440,height:900}});
  const visitor=await browser.newContext({viewport:{width:1440,height:900}});
  try{
    const page=await owner.newPage();
    await signIn(page,adminOrigin,email,password);
    await page.getByRole('link',{name:'Homepage content'}).click();
    await page.getByLabel('Headline (English)').fill(title);
    await page.getByLabel('Headline (Arabic)').fill('اختبار الصفحة الساحلية');
    await page.getByLabel('Description (English)').fill('Browse coastal stays and announcements.');
    await page.getByLabel('Description (Arabic)').fill('تصفح الإقامات الساحلية والإعلانات.');
    const promotions=page.getByRole('button',{name:'promotions',exact:true});
    if(await promotions.getAttribute('aria-pressed')==='false')await promotions.click();
    await page.getByRole('button',{name:'Add content'}).click();
    await page.getByLabel('Title (English)',{exact:true}).last().fill('Coastal notice');
    await page.getByLabel('Title (Arabic)',{exact:true}).last().fill('إعلان الساحل');
    await page.getByLabel('Text (English)',{exact:true}).last().fill('The marketplace is open.');
    await page.getByLabel('Text (Arabic)',{exact:true}).last().fill('المنصة مفتوحة.');
    await page.getByRole('button',{name:'Publish homepage'}).click();
    await expect(page.getByText('Homepage updated',{exact:true})).toBeVisible();
    await screenshot(page,'admin-homepage-phase06-desktop');
    await page.setViewportSize({width:390,height:844});
    await screenshot(page,'admin-homepage-phase06-mobile');
    const home=await visitor.newPage();
    await home.goto(customerOrigin);
    await expect(home.getByRole('heading',{name:title})).toBeVisible();
    await expect(home.getByRole('heading',{name:'Coastal notice'})).toBeVisible();
    await screenshot(home,'customer-published-homepage-desktop');
    await home.setViewportSize({width:390,height:844});
    await screenshot(home,'customer-published-homepage-mobile');
  }finally{
    await Promise.all([owner.close(),visitor.close()]);
    const where={id:'homepage',headline:title};
    if(previous)await db.homepageContent.updateMany({where,data:{...previous,sections:previous.sections??Prisma.DbNull}});
    else await db.homepageContent.deleteMany({where});
    await db.adminAudit.deleteMany({where:{actorId:admin.id}});
    await db.user.delete({where:{id:admin.id}});
  }
});

test('search popover clears the card layers and results remain readable at desktop and mobile widths',async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto(customerOrigin);
  await page.getByRole('button',{name:'Search',exact:true}).click();
  const cards=page.locator('.property-section .stay-card:has(.image-button)');
  await expect(cards.first()).toBeVisible();
  await expect(cards.first()).toHaveCSS('background-color','rgb(248, 250, 252)');
  await expect(page.locator('.property-section')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(page.locator('.searchbox')).toHaveCSS('backdrop-filter','none');
  await refinementCapture(page,'search-results-desktop');
  const filters=page.getByRole('button',{name:'Filters',exact:true});
  const panel=page.locator('.extra-filters:popover-open');
  await filters.click();
  await expect(panel).toBeVisible();
  const onTop=await panel.evaluate(element=>{
    const rect=element.getBoundingClientRect();
    const card=document.querySelector('.property-section .stay-card')?.getBoundingClientRect();
    if(!card)return false;
    const x=Math.max(rect.left,card.left)+2,y=Math.max(rect.top,card.top)+2;
    return x<Math.min(rect.right,card.right)&&y<Math.min(rect.bottom,card.bottom)&&
      element.contains(document.elementFromPoint(x,y));
  });
  expect(onTop).toBe(true);
  await refinementCapture(page,'advanced-filters-desktop');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await filters.click();
  await page.mouse.click(5,100);
  await expect(panel).toHaveCount(0);
  await verifyResponsiveWidth(page);
  await page.setViewportSize({width:390,height:844});
  await refinementCapture(page,'search-results-mobile');
  await filters.click();
  await expect(panel.getByRole('button',{name:'Apply filters'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await refinementCapture(page,'advanced-filters-mobile');
  await panel.getByRole('button',{name:'Apply filters'}).click();
  await expect(panel).toHaveCount(0);
  await expect(cards.first()).toBeVisible();
});

test('submitted search filters survive a customer page reload',async ({page})=>{
  await page.goto(customerOrigin);
  await page.locator('.searchbox select').first().selectOption('north-coast');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.locator('.searchbox select').first()).toHaveValue('north-coast');
  await page.reload();
  await expect(page.locator('.searchbox select').first()).toHaveValue('north-coast');
});
test('advanced search sends and retains keywords, amenities and the price floor',async ({page})=>{
  await page.goto(customerOrigin);
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  await page.getByLabel('Search listing text').fill('coastal');
  await page.getByLabel('Amenities (comma separated)').fill('Pool');
  await page.getByLabel('Minimum nightly price (EGP)').fill('2000');
  const request=page.waitForRequest(candidate=>{
    const url=new URL(candidate.url());
    return url.pathname.endsWith('/api/properties')&&url.searchParams.get('q')==='coastal'&&
      url.searchParams.get('amenities')==='Pool'&&url.searchParams.get('minBudget')==='2000';
  });
  await page.getByRole('button',{name:'Apply filters'}).click();
  await request;
  await page.reload();
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  await expect(page.getByLabel('Amenities (comma separated)')).toHaveValue('Pool');
});

test('mobile Arabic search filters fit the viewport',async ({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const p=await context.newPage();
  await p.goto(customerOrigin);
  await expect(p.getByRole('heading',{name:'Popular destinations'})).toBeVisible();
  await screenshot(p,'customer-home-mobile');
  await expect(p.locator('html')).toHaveAttribute('dir','ltr');
  await p.getByRole('button',{name:'العربية',exact:true}).click();
  await expect(p.locator('html')).toHaveAttribute('dir','rtl');
  await expect(p.getByRole('heading',{name:'وجهات رائجة'})).toBeVisible();
  await screenshot(p,'customer-home-ar-mobile');
  await p.getByRole('button',{name:'بحث',exact:true}).click();
  await expect(p.getByRole('heading',{name:'ابحث عن إقامتك'})).toBeVisible();
  await p.getByRole('button',{name:'الفلاتر',exact:true}).click();
  await expect(p.getByLabel('ميزانية الليلة (ج.م)')).toBeVisible();
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await screenshot(p,'customer-filters-ar-mobile');
  await context.close();
});
