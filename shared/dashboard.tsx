import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Bell, Building2, CalendarDays, CheckCircle2, CircleDollarSign, ClipboardList, Home, LogOut, MapPin, Plus, Users, Waves } from 'lucide-react';
import { io } from 'socket.io-client';
import { api,date,label,money,types,type Booking,type Destination,type Notice,type Property,type User } from './client';
import './dashboard.css';
import { DeliveryPanel, IdentityPanel, PayoutPanel, uploadPhoto } from './operations';
import SupportPanel from './support-panel';
import PlacesPanel from './places-panel';

type Role='OWNER'|'ADMIN';
type Overview={customers:number;owners:number;properties:number;pending:number;bookings:{status:string;_count:{_all:number}}[];deposit:number;commission:number};
type Settings={ownerApprovalHours:number;paymentHoldHours:number;budgetTolerance:number};
type Payment={id:string;state:string;amount:number;provider:string;refund?:{amount:number;state:string};booking:{commission:number;checkedInAt:string|null;property:{name:string}}};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
const statusAr:Record<string,string>={DRAFT:'مسودة',REVIEW:'قيد المراجعة',PUBLISHED:'منشور',REJECTED:'مرفوض',PENDING:'قيد الانتظار',AWAITING_PAYMENT:'بانتظار الدفع',CONFIRMED:'مؤكد',CHECKED_IN:'تم الوصول',CHECKED_OUT:'تمت المغادرة',COMPLETED:'مكتمل',CANCELLED:'ملغى',EXPIRED:'منتهي'};
const modules=[
  ['/',Home,'Overview','نظرة عامة'],['/bookings',ClipboardList,'Bookings','الحجوزات'],
  ['/properties',Building2,'Properties','العقارات'],['/calendar',CalendarDays,'Calendar','التقويم'],
  ['/finances',CircleDollarSign,'Finances','المالية'],['/users',Users,'Accounts','الحسابات'],
  ['/settings',CheckCircle2,'Settings','الإعدادات'],['/places',MapPin,'Locations & experiences','الوجهات والتجارب'],
  ['/support',Bell,'Support','الدعم'],['/verification',CheckCircle2,'Identity verification','التحقق من الهوية']
] as const;

export default function Dashboard({role}:{role:Role}) {
  return <QueryClientProvider client={queryClient}><BrowserRouter><Shell role={role}/></BrowserRouter></QueryClientProvider>;
}
function Shell({role}:{role:Role}) {
  const [user,setUser]=useState<User|null>(null),[ar,setAr]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [adding,setAdding]=useState(false),[photos,setPhotos]=useState<File[]>([]),[step,setStep]=useState(0),[draft,setDraft]=useState<Record<string,FormDataEntryValue>>({});
  const [showNotices,setShowNotices]=useState(false);
  const [cancelling,setCancelling]=useState<string|null>(null);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const localName=(p:{name:string;nameAr?:string})=>ar&&p.nameAr?p.nameAr:p.name;
  const status=(s:string)=>ar?statusAr[s]??s:label(s);
  const owner=role==='OWNER';
  const route=useLocation().pathname;
  const logged=user?.role===role;
  const workspace=t(owner?'Owner workspace':'Admin workspace',owner?'لوحة المالك':'لوحة الإدارة');
  const query=<T,>(path:string,enabled=!!logged)=>useQuery({queryKey:[path],queryFn:()=>api<T>(path),enabled});
  const {data:listings=[],error:listingError}=query<Property[]>(owner?'/owner/properties':'/admin/properties');
  const {data:bookings=[],error:bookingError}=query<Booking[]>('/bookings');
  const {data:destinations=[]}=query<Destination[]>('/destinations',!!logged&&owner);
  const {data:overview,error:overviewError}=query<Overview>('/admin/overview',!!logged&&!owner);
  const {data:payments=[]}=query<Payment[]>('/admin/finances',!!logged&&!owner&&route==='/finances');
  const {data:users=[]}=query<User[]>('/admin/users',!!logged&&!owner&&route==='/users');
  const {data:settings,error:settingsError}=query<Settings>('/admin/settings',!!logged&&!owner&&route==='/settings');
  const {data:notices=[]}=query<Notice[]>('/notifications');
  useEffect(()=>{api<User|null>('/auth/me').then(setUser).catch(e=>setError(e.message));},[]);
  useEffect(()=>{document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';},[ar]);
  useEffect(()=>{
    if(!logged) return;
    const socket=io({transports:['polling']});
    socket.on('notifications:changed',()=>{void queryClient.invalidateQueries({queryKey:['/notifications']});void queryClient.invalidateQueries({queryKey:['/bookings']});});
    return ()=>{socket.disconnect();};
  },[logged]);
  async function work(action:()=>Promise<unknown>,refresh=true) {
    setBusy(true);setError('');
    try{await action();if(refresh)await queryClient.invalidateQueries();}
    catch(e){setError(e instanceof Error?e.message:'Request failed');}
    finally{setBusy(false);}
  }
  function login(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{
      const account=await api<User>('/auth/login','POST',values);
      if(account.role!==role){await api('/auth/logout','POST',{});setUser(null);throw new Error('This account cannot access this workspace.');}
      setUser(account);
    },false);
  }
  function submitWizard(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values={...draft,...Object.fromEntries(new FormData(e.currentTarget))};
    if(step<2){setDraft(values);setStep(step+1);return;}
    void work(async()=>{
      const uploaded=await Promise.all(photos.map(uploadPhoto));
      const [image=values.image,...gallery]=uploaded;
      const data={name:values.name,nameAr:values.nameAr,description:values.description,descriptionAr:values.descriptionAr,
        capacity:Number(values.capacity),bedrooms:Number(values.bedrooms),bathrooms:Number(values.bathrooms),nightly:Math.round(Number(values.nightly)*100),
        type:values.type,compoundId:values.compoundId,image,gallery,cancellationPolicy:values.cancellationPolicy,amenities:String(values.amenities??'').split(',').map(s=>s.trim()).filter(Boolean)};
      await api('/owner/properties','POST',data);setAdding(false);setStep(0);setDraft({});setPhotos([]);
    });
  }
  const brand=<div className="dash-brand"><span><Waves size={21}/></span><b>Mentors<span>Booking</span><small>{workspace}</small></b></div>;
  if(!logged)return <main className="login"><section>{brand}<h1>{t('Welcome back','مرحبًا بعودتك')}</h1><p>{t('Sign in to manage your workspace.','سجّل دخولك لإدارة حسابك.')}</p>
    <form className="dash-form" onSubmit={login}>
      <label>{t('Email address','البريد الإلكتروني')}<input name="email" type="email" required defaultValue={import.meta.env.DEV?role.toLowerCase()+'@mentors.test':''}/></label>
      <label>{t('Password','كلمة المرور')}<input name="password" type="password" required autoComplete="current-password"/></label>
      {error&&<p role="alert" className="dash-error">{error}</p>}<button className="dash-primary" disabled={busy}>{t('Sign in','تسجيل الدخول')}</button>
    </form><button className="dash-plain" onClick={()=>setAr(!ar)}>{ar?'English':'العربية'}</button>
  </section></main>;
  const requests=bookings.filter(b=>b.status==='PENDING');
  const stats=owner?[
    [t('Pending requests','طلبات معلّقة'),requests.length,ClipboardList],[t('Published listings','عقارات منشورة'),listings.filter(p=>p.status==='PUBLISHED').length,Building2],
    [t('Confirmed stays','إقامات مؤكدة'),bookings.filter(b=>b.status==='CONFIRMED').length,CalendarDays],
    [t('Sandbox proceeds at check-in','مستحقات الوصول التجريبية'),money(bookings.filter(b=>['CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(b.status)).reduce((s,b)=>s+b.deposit-b.commission,0),ar),CircleDollarSign]
  ] as const:[
    [t('Customers','العملاء'),overview?.customers??'—',Users],[t('Owners','الملاك'),overview?.owners??'—',Building2],
    [t('Pending reviews','المراجعات المعلّقة'),overview?.pending??'—',ClipboardList],[t('Sandbox deposits','العربون التجريبي'),overview?money(overview.deposit,ar):'—',CircleDollarSign]
  ] as const;
  function bookingRows(items:Booking[]){
    return items.length?items.map(b=><article className="dash-row" key={b.id}><div><b>{localName(b.property)}</b><p>{date(b.checkIn)} – {date(b.checkOut)} · {b.guests} {t('guests','ضيوف')} · {money(b.total,ar)}</p></div><span className="tag">{status(b.status)}</span>{owner&&<div className="dash-buttons">
      {({PENDING:['approve','reject'],CHECKED_IN:['checkout'],CHECKED_OUT:['complete']}[b.status]??[]).map(action=><button className={action==='reject'?'dash-outline':'dash-primary'} disabled={busy} key={action} onClick={()=>void work(()=>api('/bookings/'+b.id+'/action','POST',{action}))}>{ar?({approve:'قبول',reject:'رفض',checkin:'تسجيل الوصول',checkout:'تسجيل المغادرة',complete:'إكمال'}[action]):label(action)}</button>)}
    </div>}
    {b.status==='CONFIRMED'&&<button className="dash-outline" onClick={()=>setCancelling(cancelling===b.id?null:b.id)}>{t('Cancel booking','إلغاء الحجز')}</button>}
    {cancelling===b.id&&<form className="dash-form" onSubmit={e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason'));void work(async()=>{await api('/bookings/'+b.id+'/cancellation','POST',{reason});setCancelling(null);});}}>
      <label>{t('Cancellation reason','سبب الإلغاء')}<input name="reason" required minLength={3} maxLength={300}/></label>
      <button className="dash-outline" disabled={busy}>{t('Confirm cancellation','تأكيد الإلغاء')}</button>
    </form>}</article>):<p className="dash-empty">{t('No booking requests here yet.','لا توجد طلبات حجز هنا بعد.')}</p>;
  }
  const page=(title:string,body:ReactNode,action?:ReactNode)=><><div className="dash-title"><h1>{title}</h1>{action}</div>{body}</>;
  return <div className="dashboard">
    <aside>{brand}<nav aria-label={t('Dashboard navigation','التنقل في اللوحة')}>{modules.filter(([path])=>owner?!['/users','/settings','/places'].includes(path):path!=='/calendar').map(([path,Icon,en,arabic])=><NavLink to={path} key={path} end><Icon size={19}/>{t(en,arabic)}</NavLink>)}</nav></aside>
    <div className="dash-content">
      <header><span>{workspace}</span><div className="dash-buttons"><button className="dash-plain" onClick={()=>setAr(!ar)}>{ar?'English':'العربية'}</button><button className="dash-plain" aria-label={t('Notifications','الإشعارات')} onClick={()=>setShowNotices(!showNotices)}><Bell size={18}/>{notices.filter(n=>!n.readAt).length||''}</button><button className="dash-plain" onClick={()=>void work(async()=>{await api('/auth/logout','POST',{});setUser(null);queryClient.clear();},false)}><LogOut size={18}/>{t('Sign out','خروج')}</button></div></header>
      <main>
        {showNotices&&<section className="dash-panel"><h2>{t('Notifications','الإشعارات')}</h2>{notices.length?notices.map(n=><p key={n.id}>{ar?n.messageAr:n.message}</p>):<p>{t('No notifications yet.','لا توجد إشعارات بعد.')}</p>}<button className="dash-outline" onClick={()=>void work(()=>api('/notifications/read','POST',{}))}>{t('Mark all as read','تحديد الكل كمقروء')}</button>{import.meta.env.DEV&&<NavLink to="/deliveries">{t('Development deliveries','رسائل التطوير')}</NavLink>}</section>}
        {(error||listingError||bookingError||overviewError||settingsError)&&<p role="alert" className="dash-error">{error||listingError?.message||bookingError?.message||overviewError?.message||settingsError?.message}</p>}
        <Routes>
          <Route path="/" element={page(t('Welcome, ','مرحبًا، ')+user.name.split(' ')[0],<>
            <div className="dash-stats">{stats.map(([title,value,Icon])=><article key={title}><span className="stat-icon"><Icon size={20}/></span><span>{title}</span><strong>{value}</strong></article>)}</div>
            <section className="dash-panel"><h2>{t('Recent booking requests','طلبات الحجز الأخيرة')}</h2>{bookingRows(requests.slice(0,5))}</section>
            {!owner&&overview&&<section className="dash-panel"><h2>{t('Booking status breakdown','توزيع حالات الحجوزات')}</h2>{overview.bookings.map(b=><div className="dash-row" key={b.status}><span>{status(b.status)}</span><progress max={Math.max(...overview.bookings.map(v=>v._count._all))} value={b._count._all}/><b>{b._count._all}</b></div>)}</section>}
          </>,owner?<button className="dash-primary" onClick={()=>setAdding(true)}><Plus size={18}/>{t('Add property','إضافة عقار')}</button>:undefined)}/>
          <Route path="/bookings" element={page(t('Bookings','الحجوزات'),<section className="dash-panel">{bookingRows(bookings)}</section>)}/>
          <Route path="/properties" element={page(t(owner?'My properties':'Property verification',owner?'عقاراتي':'التحقق من العقارات'),<section className="dash-panel">
            {owner&&!user.verified&&<NavLink to="/verification">{t('Submit identity verification','إرسال التحقق من الهوية')}</NavLink>}
            {[...listings].sort((a,b)=>Number(b.status==='REVIEW')-Number(a.status==='REVIEW')).map(p=><article className="dash-row" key={p.id}><img src={p.image} alt=""/><div><b>{localName(p)}</b><p>{localName(p.compound)} · {money(p.nightly,ar)}</p></div><span className="tag">{status(p.status)}</span><div className="dash-buttons">
              {owner&&['DRAFT','REJECTED'].includes(p.status)&&<button className="dash-primary" disabled={busy} onClick={()=>void work(()=>api('/owner/properties/'+p.id+'/submit','POST',{}))}>{t('Submit for review','إرسال للمراجعة')}</button>}
              {!owner&&p.status==='REVIEW'&&[true,false].map(publish=><button key={String(publish)} className={publish?'dash-primary':'dash-outline'} disabled={busy} onClick={()=>void work(()=>api('/admin/properties/'+p.id+'/moderate','POST',{publish}))}>{publish?t('Publish','نشر'):t('Reject','رفض')}</button>)}
            </div></article>)}
          </section>,owner?<button className="dash-primary" onClick={()=>setAdding(true)}><Plus size={18}/>{t('Add property','إضافة عقار')}</button>:undefined)}/>
          {owner&&<Route path="/calendar" element={page(t('Availability calendar','تقويم التوافر'),<section className="dash-panel">
            <h2>{t('Block dates','إغلاق التواريخ')}</h2><form className="dash-form horizontal" onSubmit={e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));void work(()=>api('/owner/properties/'+data.property+'/blackouts','POST',{checkIn:data.checkIn,checkOut:data.checkOut}));}}>
              <label>{t('Property','العقار')}<select name="property" required>{listings.map(p=><option value={p.id} key={p.id}>{localName(p)}</option>)}</select></label>
              <label>{t('From','من')}<input type="date" name="checkIn" required/></label><label>{t('Until','إلى')}<input type="date" name="checkOut" required/></label>
              <button className="dash-primary" disabled={busy}>{t('Block dates','إغلاق التواريخ')}</button></form>
            <h2>{t('Blocked dates','التواريخ المغلقة')}</h2>{listings.flatMap(p=>(p.blackouts??[]).map(b=><article className="dash-row" key={b.id}><b>{localName(p)}</b><span>{date(b.checkIn)} – {date(b.checkOut)}</span><button className="dash-outline" disabled={busy} onClick={()=>void work(()=>api('/owner/blackouts/'+b.id,'DELETE'))}>{t('Remove','إزالة')}</button></article>))}
            <h2>{t('Reservations','الحجوزات')}</h2>{bookingRows(bookings.filter(b=>['AWAITING_PAYMENT','CONFIRMED','CHECKED_IN'].includes(b.status)))}
          </section>)}/>}
          <Route path="/finances" element={page(t('Financial management','الإدارة المالية'),<><PayoutPanel admin={!owner} ar={ar}/><section className="dash-panel">
            <p>{t('Sandbox transactions','المعاملات التجريبية')}</p>{owner?bookingRows(bookings.filter(b=>['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(b.status))):
              payments.length?payments.map(p=><article className="dash-row" key={p.id}><div><b>{p.booking.property.name}</b><p>{t('Commission','العمولة')} {money(p.booking.commission,ar)}</p>{p.refund&&<p>{t('Sandbox refund','استرداد تجريبي')} {money(p.refund.amount,ar)}</p>}</div><span className="tag">{money(p.amount,ar)}</span><span>{p.booking.checkedInAt?t('Checked in','تم الوصول'):t('Awaiting check-in','في انتظار الوصول')}</span></article>):<p className="dash-empty">{t('There are no captured deposits.','لا توجد مبالغ عربون محصّلة.')}</p>}
          </section></>)}/>
          {!owner&&<Route path="/users" element={page(t('Accounts','الحسابات'),<section className="dash-panel">{users.map(u=><div className="dash-row" key={u.id}><div><b>{u.name}</b><p>{u.email}</p></div><span className="tag">{label(u.role)}</span>{u.verified&&<CheckCircle2 size={19}/>}</div>)}</section>)}/>}
          {!owner&&<Route path="/settings" element={page(t('Marketplace settings','إعدادات المنصة'),<section className="dash-panel">
            {settings&&<form className="dash-form" onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));void work(()=>api('/admin/settings','PUT',Object.fromEntries(Object.entries(values).map(([key,value])=>[key,Number(value)]))));}}>
              <label>{t('Owner approval hours','ساعات موافقة المالك')}<input name="ownerApprovalHours" type="number" min="1" max="72" defaultValue={settings.ownerApprovalHours} required/></label>
              <label>{t('Payment hold hours','ساعات مهلة الدفع')}<input name="paymentHoldHours" type="number" min="1" max="48" defaultValue={settings.paymentHoldHours} required/></label>
              <label>{t('Above-budget tolerance (%)','هامش تجاوز الميزانية (%)')}<input name="budgetTolerance" type="number" min="0" max="10" defaultValue={settings.budgetTolerance} required/></label>
              <button className="dash-primary" disabled={busy}>{t('Save settings','حفظ الإعدادات')}</button>
            </form>}
          </section>)}/>}
          {!owner&&<Route path="/places" element={page(t('Locations and experiences','الوجهات والتجارب'),<PlacesPanel ar={ar}/>)}/>}
          <Route path="/verification" element={page(t('Identity verification','التحقق من الهوية'),<IdentityPanel admin={!owner} owner={owner} ar={ar} onApproved={()=>void api<User>('/auth/me').then(setUser)}/>)}/>
          {import.meta.env.DEV&&<Route path="/deliveries" element={page(t('Development deliveries','رسائل التطوير'),<DeliveryPanel ar={ar}/>)}/>}
          <Route path="/support"  element={page(t('Support tickets','طلبات الدعم'),<SupportPanel admin={!owner} ar={ar}/>)}/>
          <Route path="*"  element={<p>{t('Page unavailable','الصفحة غير متاحة')}</p>}/>
        </Routes>
      </main>
    </div>
    {adding&&<div className="dash-overlay"><section className="dash-dialog" role="dialog" aria-modal="true" aria-label={t('Add property','إضافة عقار')}>
      <div className="dash-title"><h2>{t('Add property','إضافة عقار')}</h2><button className="dash-plain" onClick={()=>{setAdding(false);setStep(0);setDraft({});setPhotos([]);}}>{t('Close','إغلاق')}</button></div>
      <form className="dash-form" onSubmit={submitWizard} key={step}>
      {step===0&&<>
        <h3>{t('Property information','معلومات العقار')}</h3>
        <label>{t('Name (English)','الاسم (الإنجليزية)')}<input name="name" minLength={2} required defaultValue={String(draft.name??'')}/></label>
        <label>{t('Name (Arabic)','الاسم (العربية)')}<input name="nameAr" minLength={2} required defaultValue={String(draft.nameAr??'')}/></label>
        <label>{t('Property type','نوع العقار')}<select name="type" defaultValue={String(draft.type??'')}>{types.map(type=><option key={type}>{type}</option>)}</select></label>
        <label>{t('Compound','المنتجع')}<select name="compoundId" required defaultValue={String(draft.compoundId??'')}>{destinations.flatMap(d=>d.compounds).map(c=><option key={c.id} value={c.id}>{localName(c)}</option>)}</select></label>
      </>}
      {step===1&&<>
        <h3>{t('Capacity and pricing','السعة والسعر')}</h3>
        {[['capacity','Guest capacity','عدد الضيوف',1,30],['bedrooms','Bedrooms','غرف النوم',0,20],['bathrooms','Bathrooms','الحمامات',1,20],['nightly','Nightly price (EGP)','سعر الليلة (ج.م)',1,700000]].map(([key,en,arabic,min,max])=><label key={key}>{t(String(en),String(arabic))}<input name={String(key)} type="number" required min={min} max={max} defaultValue={String(draft[String(key)]??'')}/></label>)}
      </>}
      {step===2&&<>
        <h3>{t('Description and media','الوصف والصور')}</h3>
        <label>{t('Description (English)','الوصف (الإنجليزية)')}<textarea name="description" minLength={10} required/></label>
        <label>{t('Description (Arabic)','الوصف (العربية)')}<textarea name="descriptionAr" minLength={10} required/></label>
        <label>{t('Amenities (comma separated)','المرافق (مفصولة بفواصل)')}<input name="amenities"/></label>
        <label>{t('Development cancellation policy','سياسة الإلغاء التجريبية')}<select name="cancellationPolicy" defaultValue="MODERATE"><option value="FLEXIBLE">{t('Flexible','مرنة')}</option><option value="MODERATE">{t('Moderate','متوسطة')}</option><option value="STRICT">{t('Strict','صارمة')}</option></select></label>
        <label>{t('Upload property photos','رفع صور العقار')}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{setPhotos(Array.from(e.target.files??[]).slice(0,8));setError((e.target.files?.length??0)>8?t('Only the first eight photos were selected.','تم اختيار أول ثماني صور فقط.'): '');}}/></label>
        {photos.map((file,index)=><div className="dash-row" key={file.name+index}><span>{index===0?t('Cover','الغلاف')+' · ':''}{file.name}</span>{index>0&&<button type="button" className="dash-outline" onClick={()=>setPhotos(values=>[file,...values.filter((_,i)=>i!==index)])}>{t('Make cover','اختيار كغلاف')}</button>}<button type="button" className="dash-outline" onClick={()=>setPhotos(values=>values.filter((_,i)=>i!==index))}>{t('Remove','إزالة')}</button></div>)}
        <label>{t('Development photo','صورة تجريبية')}<select name="image">{[1,2,3].map(n=><option key={n} value={'/images/stay-'+n+'.webp'}>{t('Sample photo','صورة نموذجية')} {n}</option>)}</select></label>
      </>}
      {error&&<p role="alert" className="dash-error">{error}</p>}
      <div className="dash-buttons">{step>0&&<button className="dash-outline" type="button" onClick={()=>setStep(step-1)}>{t('Back','رجوع')}</button>}<button className="dash-primary" disabled={busy}>{step===2?t('Save draft','حفظ المسودة'):t('Continue','متابعة')}</button></div>
      </form>
    </section></div>}
  </div>;
}
