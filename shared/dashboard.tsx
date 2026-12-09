import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BrowserRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Building2, CalendarDays, CheckCircle2, CircleDollarSign, ClipboardList, Home, LogOut, MapPin, Plus, Users, Waves } from 'lucide-react';
import { io } from 'socket.io-client';
import { api,apiPath,date,label,money,readPortalSession,switchPortal,types,type Booking,type Destination,type Notice,type Property,type User } from './client';
import './theme.css';
import './dashboard.css';
import './notifications.css';
import { NotificationCenter, NoticeToasts, useNoticeFeedback } from './notification-center';
import { DeliveryPanel, HostApplicationPanel, IdentityPanel, PayoutPanel, uploadPhoto, uploadVideo } from './operations';
import SupportPanel from './support-panel';
import PlacesPanel from './places-panel';
import HomepagePanel from './homepage-panel';
import AuditPanel from './audit-panel';
import InventoryCalendar from './inventory-calendar';
import AccountActivity from './account-activity';
import { AppDialog, useConfirmation } from './dialog';

type Role='OWNER'|'ADMIN';
type DetailTarget={kind:'booking'|'property';id:string};
type BookingDetails=Booking&{nights:number;customer?:{name:string;email?:string};property:Property&{owner?:{name:string;email?:string}};
  review?:{id:string;name?:string;stars?:number;comment?:string;removedAt?:string|null}|null;
  events:BookingHistoryEvent[];audit?:BookingAudit[]};
type PropertyDetails=Property&{owner:{name:string}};
type ManagedAccount=User&{phone:string|null;suspendedAt:string|null;deletedAt:string|null};
type AdminDecision={title:string;run:(reason:string)=>Promise<unknown>};
type AdminReview={id:string;name:string;stars:number;comment:string;property:{name:string;nameAr:string}};
type BookingHistoryEvent={id:string;status:string;reason:string|null;createdAt:string;actor?:{name:string;role:string}};
type BookingAudit={id:string;actorId:string;action:string;reason:string|null;createdAt:string};
type ListingProgress={key:string;propertyId:string|null;step:number;values:Record<string,string>;photos:string[];video:string|null};
type Overview={customers:number;owners:number;properties:number;pending:number;bookings:{status:string;_count:{_all:number}}[];deposit:number;commission:number};
type Settings={ownerApprovalHours:number;paymentHoldHours:number;budgetTolerance:number};
type Payment={id:string;state:string;amount:number;provider:string;refund?:{amount:number;state:string};booking:{commission:number;checkedInAt:string|null;property:{name:string}}};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
const statusAr:Record<string,string>={DRAFT:'مسودة',REVIEW:'قيد المراجعة',PUBLISHED:'منشور',REJECTED:'مرفوض',ARCHIVED:'محذوف',UNPUBLISHED:'غير منشور',SUSPENDED:'معلّق',PENDING:'قيد الانتظار',AWAITING_PAYMENT:'بانتظار الدفع',CONFIRMED:'مؤكد',CHECKED_IN:'تم الوصول',CHECKED_OUT:'تمت المغادرة',COMPLETED:'مكتمل',CANCELLED:'ملغى',EXPIRED:'منتهي'};
const noNotices:Notice[]=[];
const modules=[
  ['/',Home,'Overview','نظرة عامة'],['/bookings',ClipboardList,'Bookings','الحجوزات'],
  ['/properties',Building2,'Properties','العقارات'],['/calendar',CalendarDays,'Calendar','التقويم'],
  ['/reviews',CheckCircle2,'Reviews','التقييمات'],
  ['/finances',CircleDollarSign,'Finances','المالية'],['/users',Users,'Accounts','الحسابات'],
  ['/settings',CheckCircle2,'Settings','الإعدادات'],['/places',MapPin,'Locations & experiences','الوجهات والتجارب'],
  ['/homepage',Home,'Homepage content','محتوى الصفحة الرئيسية'],
  ['/audit',ClipboardList,'Audit log','سجل التدقيق'],
  ['/hosting-applications',Users,'Host applications','طلبات الاستضافة'],
  ['/support',Bell,'Support','الدعم'],['/verification',CheckCircle2,'Identity verification','التحقق من الهوية']
] as const;

export default function Dashboard({role}:{role:Role}) {
  return <QueryClientProvider client={queryClient}><BrowserRouter><Shell role={role}/></BrowserRouter></QueryClientProvider>;
}
function Shell({role}:{role:Role}) {
  const [user,setUser]=useState<User|null>(null),[ar,setAr]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [checkingSession,setCheckingSession]=useState(true);
  const [adding,setAdding]=useState(false),[photos,setPhotos]=useState<File[]>([]),[step,setStep]=useState(0),[draft,setDraft]=useState<Record<string,FormDataEntryValue>>({});
  const [progressKey,setProgressKey]=useState('');
  const [savedPhotos,setSavedPhotos]=useState<string[]>([]);
  const [video,setVideo]=useState<string|null>(null);
  const [videoProgress,setVideoProgress]=useState<number|null>(null);
  const [savedStatus,setSavedStatus]=useState(false);
  const wizardForm=useRef<HTMLFormElement>(null);
  const [editing,setEditing]=useState<Property|null>(null);
  const [showNotices,setShowNotices]=useState(false);
  const [highlight,setHighlight]=useState<string|null>(null);
  const [cancelling,setCancelling]=useState<string|null>(null);
  const [passwordVisible,setPasswordVisible]=useState(false);
  const [registering,setRegistering]=useState(false);
  const [passwordLength,setPasswordLength]=useState(0);
  const [navigationOpen,setNavigationOpen]=useState(true);
  const [bookingStatus,setBookingStatus]=useState('');
  const [revenueMonth,setRevenueMonth]=useState('');
  const [accountSearch,setAccountSearch]=useState('');
  const [accountTerm,setAccountTerm]=useState('');
  const [accountRole,setAccountRole]=useState('');
  const [accountSort,setAccountSort]=useState('name');
  const [accountPage,setAccountPage]=useState(0);
  const [accountDecision,setAccountDecision]=useState<string|null>(null);
  const [activityAccount,setActivityAccount]=useState<string|null>(null);
  const [adminDecision,setAdminDecision]=useState<AdminDecision|null>(null);
  const [showDeletedProperties,setShowDeletedProperties]=useState(false);
  const [propertyPage,setPropertyPage]=useState(0);
  const [propertySearch,setPropertySearch]=useState('');
  const [showDeletedAccounts,setShowDeletedAccounts]=useState(false);
  const [createAccount,setCreateAccount]=useState(false);
  const [showRemovedReviews,setShowRemovedReviews]=useState(false);
  const [reviewPage,setReviewPage]=useState(0);
  const [bookingQuery,setBookingQuery]=useState('');
  const [bookingTerm,setBookingTerm]=useState('');
  const [bookingPage,setBookingPage]=useState(0);
  const [profileEdit,setProfileEdit]=useState<string|null>(null);
  const [photoUrls,setPhotoUrls]=useState<string[]>([]);
  function movePhoto(index:number,direction:number){
    setPhotos(current=>{
      const target=index+direction;
      if(target<0||target>=current.length)return current;
      const next=[...current];
      [next[index],next[target]]=[next[target],next[index]];
      return next;
    });
  }
  const actionPending=useRef(false);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const localName=(p:{name:string;nameAr?:string})=>ar&&p.nameAr?p.nameAr:p.name;
  const status=(s:string)=>ar?statusAr[s]??s:s==='ARCHIVED'?'Deleted':label(s);
  const owner=role==='OWNER';
  const {confirm,confirmation}=useConfirmation(ar);
  const [detail,setDetail]=useState<DetailTarget|null>(null);
  const detailPath=detail?(detail.kind==='booking'?'/bookings/':'/managed-properties/')+encodeURIComponent(detail.id):'';

  const route=useLocation().pathname;
  const navigate=useNavigate();
  const logged=user?.role===role;
  const workspace=t(owner?'Owner workspace':'Admin workspace',owner?'لوحة المالك':'لوحة الإدارة');
  const query=<T,>(path:string,enabled=!!logged)=>useQuery({queryKey:[path],queryFn:({signal})=>api<T>(path,'GET',undefined,signal),enabled});
  const propertyPath=owner?'/owner/properties':'/admin/properties';
  const {data:listings=[],error:listingError}=query<Property[]>(propertyPath);
  const {data:deletedProperties=[]}=query<Property[]>(propertyPath+'?archived=true',!!logged&&owner&&route==='/properties'&&showDeletedProperties);
  const propertyParams=new URLSearchParams({page:String(propertyPage),q:propertySearch,archived:String(showDeletedProperties)}).toString();
  const managedProperties=useQuery({
    queryKey:[propertyPath,propertyParams],enabled:!!logged&&!owner&&route==='/properties',
    queryFn:({signal})=>api<{items:Property[];more:boolean}>(propertyPath+'?'+propertyParams,'GET',undefined,signal)
  });
  const {data:reviewResults}=query<{items:AdminReview[];more:boolean}>('/admin/reviews?'+new URLSearchParams({
    page:String(reviewPage),removed:String(showRemovedReviews)
  }),!!logged&&!owner&&route==='/reviews');
  const {data:listingProgress}=query<ListingProgress|null>('/owner/listing-progress',!!logged&&owner);
  const {data:bookings=[],error:bookingError}=query<Booking[]>('/bookings');
  const reservationParams=new URLSearchParams({page:String(bookingPage),q:bookingTerm,...(bookingStatus?{status:bookingStatus}:{})});
  const reservations=useQuery({
    queryKey:['/admin/reservations',reservationParams.toString()],enabled:!!logged&&!owner&&route==='/bookings',
    queryFn:({signal})=>api<{reservations:Booking[];total:number;pageSize:number}>('/admin/reservations?'+reservationParams,'GET',undefined,signal)
  });
  const {data:destinations=[]}=query<Destination[]>('/destinations',!!logged&&(owner||route==='/properties'));
  const {data:overview,error:overviewError}=query<Overview>('/admin/overview',!!logged&&!owner);
  const {data:payments=[]}=query<Payment[]>('/admin/finances',!!logged&&!owner&&route==='/finances');
  const accountParams=new URLSearchParams({page:String(accountPage),q:accountTerm,sort:accountSort,deleted:String(showDeletedAccounts),...(accountRole?{role:accountRole}:{})});
  const {data:accountResults,isPending:accountsPending,error:accountsError,refetch:reloadAccounts}=useQuery({
    queryKey:['/admin/users',accountParams.toString()],
    queryFn:({signal})=>api<{accounts:ManagedAccount[];total:number;pageSize:number}>('/admin/users?'+accountParams,'GET',undefined,signal),
    enabled:!!logged&&!owner&&route==='/users'
  });
  const {data:settings,error:settingsError}=query<Settings>('/admin/settings',!!logged&&!owner&&route==='/settings');
  const {data:notices=noNotices,isSuccess:noticesReady}=query<Notice[]>('/notifications');
  const bookingDetail=query<BookingDetails>(detail?.kind==='booking'?detailPath:'',!!logged&&detail?.kind==='booking');
  const propertyDetail=query<PropertyDetails>(detail?.kind==='property'?detailPath:'',!!logged&&detail?.kind==='property');
  const notificationFeedback=useNoticeFeedback(notices,noticesReady,user?.id);
  useEffect(()=>{
    const controller=new AbortController();
    setAr(localStorage.getItem('mentors-language')==='ar');
    readPortalSession(controller.signal).then(setUser)
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setCheckingSession(false);});
    return ()=>controller.abort();
  },[]);
  function switchLanguage(){
    localStorage.setItem('mentors-language',ar?'en':'ar');
    setAr(!ar);
  }
  useEffect(()=>{document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';},[ar]);
  useEffect(()=>{
    const timer=setTimeout(()=>{setBookingPage(0);setBookingTerm(bookingQuery.trim());},200);
    return ()=>clearTimeout(timer);
  },[bookingQuery]);
  useEffect(()=>{
    const timeout=setTimeout(()=>{setAccountPage(0);setAccountTerm(accountSearch.trim());},220);
    return ()=>clearTimeout(timeout);
  },[accountSearch]);
  useEffect(()=>{
    if(highlight)document.querySelector('.dash-row[data-notice-target=true]')?.scrollIntoView({block:'nearest'});
  },[highlight,route,listings,bookings]);
  useEffect(()=>{
    const urls=photos.map(file=>URL.createObjectURL(file));
    setPhotoUrls(urls);
    return ()=>urls.forEach(url=>URL.revokeObjectURL(url));
  },[photos]);
  useEffect(()=>{
    if(!logged) return;
    const socket=io({transports:['polling'],auth:{portal:role}});
    const refresh=()=>{
      void queryClient.invalidateQueries({queryKey:['inventory']});
      void queryClient.invalidateQueries({queryKey:['/admin/reservations']});
      for(const path of ['/notifications','/bookings',owner?'/owner/properties':'/admin/properties','/admin/overview']){
        void queryClient.invalidateQueries({queryKey:[path]});
      }
    };
    socket.on('notifications:changed',refresh);
    socket.on('connect',refresh);
    return ()=>{socket.disconnect();};
  },[logged,owner,role]);
  async function work(action:()=>Promise<unknown>,refresh=true) {
    if(actionPending.current) return;
    actionPending.current=true;
    setBusy(true);setError('');
    try{
      await action();
      if(refresh){notificationFeedback.notify('SUCCESS','Changes saved','تم حفظ التغييرات');await queryClient.invalidateQueries();}
    }
    catch(e){
      const message=e instanceof Error?e.message:t('Request failed','تعذّر إتمام الطلب');
      setError(message);notificationFeedback.notify('ERROR',message,'تعذّر إتمام الطلب. حاول مرة أخرى.');
    }
    finally{actionPending.current=false;setBusy(false);}
  }
  function login(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{
      if(owner&&registering) {
        await api('/auth/register','POST',{...values,role:'OWNER'});
        setRegistering(false);
      }
      const account=await api<User>('/auth/login','POST',{email:values.email,password:values.password});
      if(account.role!==role){await api('/auth/logout','POST',{});setUser(null);throw new Error('This account cannot access this workspace.');}
      setPasswordVisible(false);setUser(account);
      if(owner&&registering) navigate('/verification');
    },false);
  }
  function submitWizard(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values={...draft,...Object.fromEntries(new FormData(e.currentTarget))};
    if(step===3&&Number(values.minNights)>Number(values.maxNights)){
      setError(t('Minimum stay cannot exceed maximum stay.','لا يمكن أن يتجاوز الحد الأدنى للإقامة الحد الأقصى.'));
      return;
    }
    void work(async()=>{
      if(step<5){
        const uploaded=[...savedPhotos];
        if(step===4){
          for(const file of photos){
            if(uploaded.length>=8)break;
            uploaded.push(await uploadPhoto(file));
            await persistProgress(values,step,uploaded);
            setSavedPhotos([...uploaded]);
            setPhotos(current=>current.slice(1));
          }
        }
        await persistProgress(values,step+1,uploaded);
        setDraft(values);setStep(step+1);
        return;
      }
      const data={name:values.name,nameAr:values.nameAr,description:values.description,descriptionAr:values.descriptionAr,
        capacity:Number(values.capacity),bedrooms:Number(values.bedrooms),bathrooms:Number(values.bathrooms),nightly:Math.round(Number(values.nightly)*100),
        minNights:Number(values.minNights),maxNights:Number(values.maxNights),
        sizeSqm:values.sizeSqm?Number(values.sizeSqm):null,condition:values.condition||'Any group',
        type:values.type,cancellationPolicy:values.cancellationPolicy,amenities:String(values.amenities??'').split(',').map(s=>s.trim()).filter(Boolean)};
      const [image,...gallery]=savedPhotos.length?savedPhotos:[String(values.image||'/images/stay-1.webp')];
      if(owner){
        if(editing)await api(propertyPath+'/'+editing.id,'PATCH',{...data,compoundId:values.compoundId,image,gallery,video});
        else await api(propertyPath,'POST',{...data,compoundId:values.compoundId,image,gallery,video,creationKey:progressKey});
        await api('/owner/listing-progress/'+progressKey,'DELETE');
      } else if(editing)await api(propertyPath+'/'+editing.id,'PATCH',{...data,compoundId:values.compoundId,image,gallery,video,reason:values.reason});
      else await api(propertyPath,'POST',{...data,compoundId:values.compoundId,image,gallery,video,ownerEmail:values.ownerEmail,reason:values.reason});
      closeWizard();
    });
  }
  async function persistProgress(values:Record<string,FormDataEntryValue>,at:number,images=savedPhotos,clip=video){
    if(!owner)return;
    const strings=Object.fromEntries(Object.entries(values).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
    await api('/owner/listing-progress','PUT',{key:progressKey,propertyId:editing?.id??null,step:at,values:strings,photos:images,video:clip});
    setSavedStatus(true);
  }
  function saveCurrent(at:number,close=false){
    const values={...draft,...(wizardForm.current?Object.fromEntries(new FormData(wizardForm.current)):{})};
    void work(async()=>{
      await persistProgress(values,at);
      if(close)closeWizard();
      else{setDraft(values);setStep(at);}
    });
  }
  function closeWizard(){
    setAdding(false);setEditing(null);setStep(0);setDraft({});setPhotos([]);setSavedPhotos([]);setVideo(null);setSavedStatus(false);
  }
  function startListing(){
    closeWizard();setProgressKey(crypto.randomUUID());setAdding(true);
  }
  function resumeListing(item:ListingProgress){
    const property=item.propertyId?listings.find(row=>row.id===item.propertyId):null;
    if(item.propertyId&&(!property||!['DRAFT','REJECTED','UNPUBLISHED'].includes(property.status))){
      setError(t('This listing can no longer be edited.','لم يعد من الممكن تعديل هذا العقار.'));
      return;
    }
    setProgressKey(item.key);setEditing(property??null);setStep(item.step);setDraft(item.values);
    setSavedPhotos(item.photos);setVideo(item.video);setSavedStatus(true);setAdding(true);
  }
  function editListing(property:Property){
    if(listingProgress){resumeListing(listingProgress);return;}
    closeWizard();setProgressKey(crypto.randomUUID());
    setDraft({
      name:property.name,nameAr:property.nameAr,type:property.type,compoundId:property.compound.id,
      capacity:String(property.capacity),bedrooms:String(property.bedrooms),bathrooms:String(property.bathrooms),nightly:String(property.nightly/100),
      minNights:String(property.minNights),maxNights:String(property.maxNights),
      sizeSqm:property.sizeSqm?String(property.sizeSqm):'',condition:property.condition??'Any group',
      description:property.description,descriptionAr:property.descriptionAr,amenities:property.amenities.join(', '),cancellationPolicy:property.cancellationPolicy
    });
    setSavedPhotos([property.image,...(property.gallery??[])]);setVideo(property.video??null);
    setEditing(property);setAdding(true);
  }
  const ownerEditable=(property:Property)=>['DRAFT','REJECTED','UNPUBLISHED'].includes(property.status);
  const wizardTitle=editing?t('Edit property','تعديل العقار'):t('Add property','إضافة عقار');
  function updateSavedPhotos(images:string[]){
    void work(async()=>{await persistProgress(draft,step,images);setSavedPhotos(images);},false);
  }
  function saveVideo(file:File){
    void work(async()=>{
      setVideoProgress(0);
      try{
        const uploaded=await uploadVideo(file,setVideoProgress);
        await persistProgress(draft,step,savedPhotos,uploaded);
        setVideo(uploaded);
      }finally{setVideoProgress(null);}
    },false);
  }
  const listingActions=owner?<div className="dash-buttons">
    <button className="dash-primary" disabled={busy||!!listingProgress} onClick={startListing}><Plus size={18}/>{t('Add property','إضافة عقار')}</button>
    {listingProgress&&<button className="dash-outline" disabled={busy} onClick={()=>resumeListing(listingProgress)}>{t('Resume listing draft','متابعة مسودة العقار')}</button>}
    {listingProgress&&<button className="dash-outline" disabled={busy} onClick={async()=>{
      if(await confirm(t('Discard the unfinished listing changes?','هل تريد تجاهل تعديلات العقار غير المكتملة؟')))void work(()=>api('/owner/listing-progress/'+listingProgress.key,'DELETE'));
    }}>{t('Discard progress','تجاهل التقدم')}</button>}
  </div>:<button className="dash-primary" disabled={busy} onClick={startListing}><Plus size={18}/>{t('Add property','إضافة عقار')}</button>;
  const brand=<div className="dash-brand"><span><Waves size={21}/></span><b>Mentors<span>Booking</span><small>{workspace}</small></b></div>;
  if(checkingSession)return <main className="login" data-workspace={owner?'owner':'admin'}><section>{brand}<p role="status" aria-busy="true">{t('Loading workspace…','جارٍ تحميل لوحة العمل…')}</p></section></main>;
  if(!logged)return <main className="login" data-workspace={owner?'owner':'admin'}><section>{brand}<h1>{registering?t('Become a host','كن مضيفًا'):t('Welcome back','مرحبًا بعودتك')}</h1>
    <p>{registering?t('Create your owner account to start identity verification.','أنشئ حساب المالك لبدء التحقق من الهوية.'):t('Sign in to manage your workspace.','سجّل دخولك لإدارة حسابك.')}</p>
    <form className="dash-form dash-step" key={String(registering)} onSubmit={login}>
      {registering&&<label>{t('Full name','الاسم الكامل')}<input name="name" autoComplete="name" required minLength={2} maxLength={100}/></label>}
      <label>{t('Email address','البريد الإلكتروني')}<input name="email" type="email" autoComplete="email" required defaultValue={import.meta.env.DEV&&!registering?role.toLowerCase()+'@mentors.test':''}/></label>
      <label>{t('Password','كلمة المرور')}<input name="password" type={passwordVisible?'text':'password'} required minLength={8} maxLength={128} autoComplete={registering?'new-password':'current-password'} onChange={e=>setPasswordLength(e.target.value.length)}/></label>
      <button className="dash-plain" type="button" aria-pressed={passwordVisible} onClick={()=>setPasswordVisible(v=>!v)}>{t('Show password','إظهار كلمة المرور')}</button>
      {registering&&<small>{passwordLength<8?t('Use at least 8 characters','استخدم ٨ أحرف على الأقل'):passwordLength<12?t('Fair length','الطول متوسط'):t('Good length','الطول جيد')}</small>}
      {error&&<p role="alert" className="dash-error">{error}</p>}<button className="dash-primary" disabled={busy} aria-busy={busy}>{busy?t('Please wait…','يرجى الانتظار…'):registering?t('Create owner account','إنشاء حساب المالك'):t('Sign in','تسجيل الدخول')}</button>
    </form>
    {owner&&<button className="dash-plain" disabled={busy} onClick={()=>{setRegistering(v=>!v);setPasswordVisible(false);setPasswordLength(0);setError('');}}>{registering?t('Use an existing account','لدي حساب'):t('Become a host','كن مضيفًا')}</button>}
    <button className="dash-plain" onClick={switchLanguage}>{ar?'English':'العربية'}</button>
  </section></main>;
  const requests=bookings.filter(b=>b.status==='PENDING');
  const bookingStatuses=[...new Set(bookings.map(booking=>booking.status))];
  const chartRows=owner?bookingStatuses.map(value=>({status:value,count:bookings.filter(booking=>booking.status===value).length})):
    (overview?.bookings??[]).map(item=>({status:item.status,count:item._count._all}));
  const settled=owner?bookings.filter(booking=>['CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(booking.status)):[];
  const months=[...new Set(settled.map(booking=>booking.checkIn.slice(0,7)))].sort().reverse();
  const revenueRows=settled.filter(booking=>!revenueMonth||booking.checkIn.startsWith(revenueMonth));
  const matchingAccounts=accountResults?.accounts??[];
  const lastPage=Math.max(0,Math.ceil((accountResults?.total??0)/(accountResults?.pageSize??12))-1);
  const stats=owner?[
    [t('Pending requests','طلبات معلّقة'),requests.length,ClipboardList],[t('Published listings','عقارات منشورة'),listings.filter(p=>p.status==='PUBLISHED').length,Building2],
    [t('Confirmed stays','إقامات مؤكدة'),bookings.filter(b=>b.status==='CONFIRMED').length,CalendarDays],
    [t('Sandbox proceeds at check-in','مستحقات الوصول التجريبية'),money(settled.reduce((s,b)=>s+b.deposit-b.commission,0),ar),CircleDollarSign]
  ] as const:[
    [t('Customers','العملاء'),overview?.customers??'—',Users],[t('Owners','الملاك'),overview?.owners??'—',Building2],
    [t('Published listings','العقارات المنشورة'),overview?.properties??'—',Building2],
    [t('Pending reviews','المراجعات المعلّقة'),overview?.pending??'—',ClipboardList],
    [t('Booking requests','طلبات الحجز'),overview?overview.bookings.find(row=>row.status==='PENDING')?._count._all??0:'—',CalendarDays],
    [t('Confirmed reservations','الحجوزات المؤكدة'),overview?overview.bookings.find(row=>row.status==='CONFIRMED')?._count._all??0:'—',CalendarDays],
    [t('Completed stays','الإقامات المكتملة'),overview?overview.bookings.find(row=>row.status==='COMPLETED')?._count._all??0:'—',CheckCircle2],
    [t('Recorded sandbox deposits','العربون التجريبي المسجل'),overview?money(overview.deposit,ar):'—',CircleDollarSign],
    [t('Net sandbox commission','صافي العمولة التجريبية'),overview?money(overview.commission,ar):'—',CircleDollarSign]
  ] as const;
  function propertyActions(p:Property) {
    const path=propertyPath+'/'+p.id;
    const deleted=p.status==='ARCHIVED';
    const deletingTitle=deleted?t('Restore property?','هل تريد استعادة العقار؟'):t('Delete property?','هل تريد حذف العقار؟');
    function changeLifecycle() {
      const endpoint=path+(deleted?'/restore':'/archive');
      if(!owner)setAdminDecision({title:deletingTitle,run:reason=>api(endpoint,'POST',{reason})});
      else void confirm(deletingTitle).then(ok=>{if(ok)void work(()=>api(endpoint,'POST',{}));});
    }
    const moderate=(publish:boolean)=>setAdminDecision({
      title:publish?t('Publish this property?','هل تريد نشر هذا العقار؟'):t('Reject this property?','هل تريد رفض هذا العقار؟'),
      run:reason=>api(path+'/moderate','POST',{publish,reason})
    });
    const publication=(published:boolean)=>setAdminDecision({
      title:published?t('Republish property?','هل تريد إعادة نشر العقار؟'):t('Unpublish property?','هل تريد إلغاء نشر العقار؟'),
      run:reason=>api(path+'/publication','PUT',{published,reason})
    });
    return <>
      {owner&&['DRAFT','REJECTED'].includes(p.status)&&<button className="dash-primary" disabled={busy} onClick={()=>void work(()=>api(path+'/submit','POST',{}))}>{t('Submit for review','إرسال للمراجعة')}</button>}
      {!deleted&&(!owner||ownerEditable(p))&&<button className="dash-outline" disabled={busy} onClick={()=>{setDetail(null);editListing(p);}}>{t('Edit property','تعديل العقار')}</button>}
      {owner&&!deleted&&<button className="dash-outline" disabled={busy} onClick={()=>void work(()=>api(path+'/duplicate','POST',{}))}>{t('Duplicate as draft','نسخ كمسودة')}</button>}
      {owner&&['PUBLISHED','UNPUBLISHED'].includes(p.status)&&<button className="dash-outline" disabled={busy}
        onClick={()=>void work(()=>api(path+'/publication','PUT',{published:p.status==='UNPUBLISHED'}))}>
        {p.status==='PUBLISHED'?t('Unpublish','إلغاء النشر'):t('Republish','إعادة النشر')}
      </button>}
      {!owner&&['DRAFT','REVIEW'].includes(p.status)&&<>
        <button className="dash-primary" disabled={busy} onClick={()=>moderate(true)}>{t('Publish','نشر')}</button>
        <button className="dash-outline" disabled={busy} onClick={()=>moderate(false)}>{t('Reject','رفض')}</button>
      </>}
      {!owner&&['PUBLISHED','SUSPENDED'].includes(p.status)&&<button className="dash-outline" disabled={busy} onClick={()=>publication(p.status==='SUSPENDED')}>
        {p.status==='PUBLISHED'?t('Unpublish','إلغاء النشر'):t('Republish','إعادة النشر')}
      </button>}
      <button className="dash-outline" disabled={busy} onClick={changeLifecycle}>{deleted?t('Restore','استعادة'):t('Delete','حذف')}</button>
    </>;
  }
  function propertyPreview(p:Property) {
    return <>
      <h3>{localName(p)}</h3>
      <p>{ar?p.descriptionAr:p.description}</p>
      <div className="drawer-photos">{[...new Set([p.image,...(p.gallery??[])])].map((path,index)=><img key={path} src={path.startsWith('/api/')?apiPath(path.slice(4)):path}
        alt={localName(p)+' · '+t('Photo','صورة')+' '+(index+1)} loading="lazy"/>)}</div>
      {p.video&&<video className="listing-video" src={p.video.startsWith('/api/')?apiPath(p.video.slice(4)):p.video} controls playsInline preload="none"/>}
      <dl>
        <dt>{t('Location','الموقع')}</dt><dd>{localName(p.compound)}</dd>
        <dt>{t('Property type','نوع العقار')}</dt><dd>{p.type}</dd>
        <dt>{t('Nightly price','سعر الليلة')}</dt><dd>{money(p.nightly,ar)}</dd>
        <dt>{t('Capacity','السعة')}</dt><dd>{p.capacity}</dd>
        <dt>{t('Bedrooms','غرف النوم')}</dt><dd>{p.bedrooms}</dd>
        <dt>{t('Bathrooms','الحمامات')}</dt><dd>{p.bathrooms}</dd>
        <dt>{t('Stay limits','حدود الإقامة')}</dt><dd>{p.minNights}–{p.maxNights} {t('nights','ليالٍ')}</dd>
        {p.sizeSqm!=null&&<><dt>{t('Size','المساحة')}</dt><dd>{p.sizeSqm} m²</dd></>}
        <dt>{t('Amenities','المرافق')}</dt><dd>{p.amenities.join(', ')||'—'}</dd>
      </dl>
    </>;
  }
  function followNotice(notice:Notice) {
    setShowNotices(false);
    if(notice.bookingId)setDetail({kind:'booking',id:notice.bookingId});
    else if(notice.propertyId)setDetail({kind:'property',id:notice.propertyId});
    else if(notice.category==='HOST')navigate(owner?'/verification':'/hosting-applications');
    else if(notice.category==='IDENTITY')navigate('/verification');
    else if(notice.category==='SUPPORT')navigate('/support');
  }
  function bookingRows(items:Booking[],inDrawer=false){
    return items.length?items.map(b=><article className="dash-row" key={b.id} data-notice-target={highlight===b.id||undefined}><div><b>{localName(b.property)}</b><p>{date(b.checkIn)} – {date(b.checkOut)} · {b.guests} {t('guests','ضيوف')} · {money(b.total,ar)}</p></div><span className="tag">{status(b.status)}</span>{!inDrawer&&<button className="dash-outline" onClick={()=>setDetail({kind:'booking',id:b.id})}>{t('View details','عرض التفاصيل')}</button>}{owner&&<div className="dash-buttons">
      {({PENDING:['approve','reject'],CHECKED_IN:['checkout'],CHECKED_OUT:['complete']}[b.status]??[]).map(action=><button className={action==='reject'?'dash-outline':'dash-primary'} disabled={busy} key={action} onClick={()=>void work(()=>api('/bookings/'+b.id+'/action','POST',{action}))}>{ar?({approve:'قبول',reject:'رفض',checkin:'تسجيل الوصول',checkout:'تسجيل المغادرة',complete:'إكمال'}[action]):label(action)}</button>)}
    </div>}
    {!owner&&b.payments?.map((payment,index)=><div key={index}>
      <p>{t('Payment','الدفع')} · {payment.provider} · {payment.state&&label(payment.state)} {payment.amount!==undefined&&money(payment.amount,ar)}</p>
      {payment.refund&&<p>{t('Refund','رد المبلغ')} · {label(payment.refund.state)} · {money(payment.refund.amount,ar)}</p>}
    </div>)}
    {(b.status==='CONFIRMED'||!owner&&['PENDING','AWAITING_PAYMENT'].includes(b.status))&&<button className="dash-outline" onClick={()=>setCancelling(cancelling===b.id?null:b.id)}>{t('Cancel booking','إلغاء الحجز')}</button>}
    {!owner&&b.status==='PENDING'&&<button className="dash-outline" onClick={()=>setAdminDecision({
      title:t('Decline this booking request?','هل تريد رفض طلب الحجز؟'),
      run:reason=>api('/bookings/'+b.id+'/action','POST',{action:'reject',reason})
    })}>{t('Decline request','رفض الطلب')}</button>}
    {cancelling===b.id&&<form className="dash-form" onSubmit={e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason'));void work(async()=>{await api('/bookings/'+b.id+'/cancellation','POST',{reason});setCancelling(null);});}}>
      <label>{t('Cancellation reason','سبب الإلغاء')}<input name="reason" required minLength={3} maxLength={300}/></label>
      <button className="dash-outline" disabled={busy}>{t('Confirm cancellation','تأكيد الإلغاء')}</button>
    </form>}</article>):<p className="dash-empty">{t('No booking requests here yet.','لا توجد طلبات حجز هنا بعد.')}</p>;
  }
  const page=(title:string,body:ReactNode,action?:ReactNode)=><><div className="dash-title"><h1>{title}</h1>{action}</div>{body}</>;
  return <div className="dashboard" data-workspace={owner?'owner':'admin'}>
    <aside>{brand}<button className="dash-plain dash-nav-toggle" aria-expanded={navigationOpen} aria-controls="dashboard-navigation" onClick={()=>setNavigationOpen(open=>!open)}>{t('Navigation','التنقل')}</button><nav id="dashboard-navigation" hidden={!navigationOpen} aria-label={t('Dashboard navigation','التنقل في اللوحة')}>{modules.filter(([path])=>owner?!['/users','/settings','/places','/homepage','/audit','/hosting-applications'].includes(path):true).map(([path,Icon,en,arabic])=><NavLink to={path} key={path} end><Icon size={19}/>{t(en,arabic)}</NavLink>)}</nav></aside>
    <div className="dash-content">
      <header><span>{workspace}</span><div className="dash-buttons">{owner&&user.hostingEnabled&&<button className="dash-plain" disabled={busy} onClick={()=>void work(()=>switchPortal('CUSTOMER',import.meta.env.VITE_CUSTOMER_PUBLIC_URL??(window.location.protocol+'//'+window.location.hostname+':3000')),false)}>{t('Switch to Customer','??????? ??? ??????')}</button>}<button className="dash-plain" onClick={switchLanguage}>{ar?'English':'العربية'}</button><button className="dash-plain" aria-label={t('Notifications','الإشعارات')} aria-expanded={showNotices} onClick={()=>setShowNotices(!showNotices)}><Bell size={18}/>{notices.filter(n=>!n.readAt).length||''}</button><button className="dash-plain" onClick={()=>void work(async()=>{await api('/auth/logout','POST',{});setUser(null);setDetail(null);queryClient.clear();},false)}><LogOut size={18}/>{t('Sign out','خروج')}</button></div></header>
      <main>
        {showNotices&&<section className="dash-panel"><h2>{t('Notifications','الإشعارات')}</h2>
          <NotificationCenter ar={ar} notices={notices} feedback={notificationFeedback}
            mark={id=>void work(()=>api('/notifications/'+id+'/read','POST',{}))} markAll={()=>void work(()=>api('/notifications/read','POST',{}))}
            follow={followNotice}/>
          {import.meta.env.DEV&&<NavLink to="/deliveries">{t('Development deliveries','رسائل التطوير')}</NavLink>}
        </section>}
        {(error||listingError||bookingError||overviewError||settingsError)&&<p role="alert" className="dash-error">{error||listingError?.message||bookingError?.message||overviewError?.message||settingsError?.message}</p>}
        <Routes>
          <Route path="/" element={page(t('Welcome, ','مرحبًا، ')+user.name.split(' ')[0],<>
            <div className="dash-stats">{stats.map(([title,value,Icon])=><article key={title}><span className="stat-icon"><Icon size={20}/></span><span>{title}</span><strong>{value}</strong></article>)}</div>
            <section className="dash-panel"><h2>{t('Recent booking requests','طلبات الحجز الأخيرة')}</h2>{bookingRows(requests.slice(0,5))}</section>
            {!!chartRows.length&&<section className="dash-panel"><h2>{t('Booking status breakdown','توزيع حالات الحجوزات')}</h2>{chartRows.map(row=><div className="dash-row" key={row.status}>
              <button className="dash-outline" onClick={()=>{setBookingStatus(row.status);navigate('/bookings');}}>{status(row.status)}</button>
              <progress aria-label={status(row.status)} max={Math.max(...chartRows.map(item=>item.count))} value={row.count}/><b>{row.count}</b>
            </div>)}</section>}
            {owner&&!!months.length&&<section className="dash-panel">
              <h2>{t('Sandbox proceeds by stay','المستحقات التجريبية حسب الإقامة')}</h2>
              <label className="dash-filter">{t('Check-in month','شهر الوصول')}<select value={revenueMonth} onChange={e=>setRevenueMonth(e.target.value)}>
                <option value="">{t('All months','كل الشهور')}</option>
                {months.map(month=><option key={month} value={month}>{new Intl.DateTimeFormat(ar?'ar-EG':'en-EG',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01'))}</option>)}
              </select></label>
              {revenueRows.slice(0,8).map(booking=><div className="dash-row" key={booking.id}>
                <span>{localName(booking.property)} · {date(booking.checkIn)}</span>
                <progress aria-label={localName(booking.property)} value={booking.deposit-booking.commission} max={Math.max(1,...revenueRows.map(item=>item.deposit-item.commission))}/>
                <b>{money(booking.deposit-booking.commission,ar)}</b>
              </div>)}
            </section>}
          </>,listingActions)}/>
          <Route path="/bookings" element={page(t('Bookings','الحجوزات'),<section className="dash-panel">
            <label className="dash-filter">{t('Booking status','حالة الحجز')}<select value={bookingStatus} onChange={e=>{setBookingPage(0);setBookingStatus(e.target.value);}}><option value="">{t('All statuses','كل الحالات')}</option>{(owner?bookingStatuses:overview?.bookings.map(item=>item.status)??bookingStatuses).map(value=><option value={value} key={value}>{status(value)}</option>)}</select></label>
            {owner?bookingRows(bookings.filter(booking=>!bookingStatus||booking.status===bookingStatus)):<>
              <label className="dash-filter">{t('Search bookings','البحث في الحجوزات')}<input type="search" maxLength={100} value={bookingQuery} onChange={event=>setBookingQuery(event.target.value)}/></label>
              {reservations.isPending?<p role="status">{t('Loading reservations…','جارٍ تحميل الحجوزات…')}</p>:reservations.error?<p role="alert">{reservations.error.message}</p>:bookingRows(reservations.data?.reservations??[])}
              <div className="dash-buttons">
                {bookingPage>0&&<button className="dash-outline" disabled={reservations.isPending} onClick={()=>setBookingPage(page=>page-1)}>{t('Previous','السابق')}</button>}
                {!!reservations.data&&((bookingPage+1)*reservations.data.pageSize<reservations.data.total)&&<button className="dash-outline" onClick={()=>setBookingPage(page=>page+1)}>{t('Next','التالي')}</button>}
              </div>
            </>}
          </section>)}/>
          <Route path="/properties" element={page(t(owner?'My properties':'Property verification',owner?'عقاراتي':'التحقق من العقارات'),<section className="dash-panel">
            {owner&&!user.verified&&<NavLink to="/verification">{t('Submit identity verification','إرسال التحقق من الهوية')}</NavLink>}
            <button className="dash-outline" type="button" aria-pressed={showDeletedProperties} onClick={()=>{setShowDeletedProperties(value=>!value);setPropertyPage(0);}}>{t('Deleted properties','العقارات المحذوفة')}</button>
            {!owner&&<form className="dash-form" onSubmit={event=>{
              event.preventDefault();
              setPropertySearch(String(new FormData(event.currentTarget).get('query')).trim());setPropertyPage(0);
            }}>
              <label>{t('Search properties','البحث في العقارات')}<input name="query" type="search" maxLength={100} defaultValue={propertySearch}/></label>
              <button className="dash-outline">{t('Search','بحث')}</button>
            </form>}
            {!owner&&managedProperties.error&&<p role="alert" className="dash-error">{managedProperties.error.message}</p>}
            {[...(owner?(showDeletedProperties?deletedProperties:listings):managedProperties.data?.items??[])].sort((a,b)=>Number(b.status==='REVIEW')-Number(a.status==='REVIEW')).map(p=><article className="dash-row" key={p.id} data-notice-target={highlight===p.id||undefined}><img src={p.image.startsWith('/api/')?apiPath(p.image.slice(4)):p.image} alt="" loading="lazy"/><div><b>{localName(p)}</b><p>{localName(p.compound)} · {money(p.nightly,ar)}</p></div><span className="tag">{status(p.status)}</span><div className="dash-buttons">
              <button className="dash-outline" onClick={()=>setDetail({kind:'property',id:p.id})}>{!owner&&p.status==='REVIEW'?t('Review','مراجعة'):t('Preview','معاينة')}</button>
              {propertyActions(p)}
            </div></article>)}
            {!owner&&propertyPage>0&&<button className="dash-outline" onClick={()=>setPropertyPage(page=>page-1)}>{t('Previous','السابق')}</button>}
            {!owner&&managedProperties.data?.more&&<button className="dash-outline" onClick={()=>setPropertyPage(page=>page+1)}>{t('Next','التالي')}</button>}
          </section>,listingActions)}/>
          <Route path="/calendar" element={page(t('Availability calendar','تقويم التوافر'),<>
            <InventoryCalendar ar={ar} listings={listings} openBooking={id=>{setHighlight(id);setBookingStatus('');if(!owner){setBookingQuery(id);setBookingTerm(id);setBookingPage(0);}navigate('/bookings');}}/>
            {owner&&<section className="dash-panel">
            <h2>{t('Block dates','إغلاق التواريخ')}</h2><form className="dash-form horizontal" onSubmit={e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));void work(()=>api('/owner/properties/'+data.property+'/blackouts','POST',{checkIn:data.checkIn,checkOut:data.checkOut}));}}>
              <label>{t('Property','العقار')}<select name="property" required>{listings.map(p=><option value={p.id} key={p.id}>{localName(p)}</option>)}</select></label>
              <label>{t('From','من')}<input type="date" name="checkIn" required/></label><label>{t('Until','إلى')}<input type="date" name="checkOut" required/></label>
              <button className="dash-primary" disabled={busy}>{t('Block dates','إغلاق التواريخ')}</button></form>
            <h2>{t('Blocked dates','التواريخ المغلقة')}</h2>{listings.flatMap(p=>(p.blackouts??[]).map(b=><article className="dash-row" key={b.id}><b>{localName(p)}</b><span>{date(b.checkIn)} – {date(b.checkOut)}</span><button className="dash-outline" disabled={busy} onClick={async()=>{
              if(await confirm(t('Make these dates bookable again?','هل تريد إتاحة هذه التواريخ للحجز مجددًا؟')))void work(()=>api('/owner/blackouts/'+b.id,'DELETE'));
            }}>{t('Remove','إزالة')}</button></article>))}
            <h2>{t('Reservations','الحجوزات')}</h2>{bookingRows(bookings.filter(b=>['AWAITING_PAYMENT','CONFIRMED','CHECKED_IN'].includes(b.status)))}
          </section>}</>)}/>
          <Route path="/finances" element={page(t('Financial management','الإدارة المالية'),<><PayoutPanel admin={!owner} ar={ar}/><section className="dash-panel">
            <p>{t('Sandbox transactions','المعاملات التجريبية')}</p>{owner?bookingRows(bookings.filter(b=>['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(b.status))):
              payments.length?payments.map(p=><article className="dash-row" key={p.id}><div><b>{p.booking.property.name}</b><p>{t('Commission','العمولة')} {money(p.booking.commission,ar)}</p>{p.refund&&<p>{t('Sandbox refund','استرداد تجريبي')} {money(p.refund.amount,ar)}</p>}</div><span className="tag">{money(p.amount,ar)}</span><span>{p.booking.checkedInAt?t('Checked in','تم الوصول'):t('Awaiting check-in','في انتظار الوصول')}</span></article>):<p className="dash-empty">{t('There are no captured deposits.','لا توجد مبالغ عربون محصّلة.')}</p>}
          </section></>)}/>
          {owner&&<Route path="/reviews" element={page(t('Guest reviews','تقييمات الضيوف'),<section className="dash-panel">
            {listings.some(property=>property.reviews.length)?listings.flatMap(property=>property.reviews.map(review=><article className="dash-row" key={review.id}>
              <div><b>{localName(property)}</b><p>{review.name} · {review.stars}/5</p><p>{review.comment}</p></div>
            </article>)):<p className="dash-empty">{t('Guest reviews will appear here.','ستظهر تقييمات الضيوف هنا.')}</p>}
          </section>)}/>}
          {!owner&&<Route path="/reviews" element={page(t('Review moderation','مراجعة التقييمات'),<section className="dash-panel">
            <button className="dash-outline" aria-pressed={showRemovedReviews} onClick={()=>{setShowRemovedReviews(value=>!value);setReviewPage(0);}}>{t('Removed reviews','التقييمات المحذوفة')}</button>
            {reviewResults?.items.map(review=><article className="dash-row" key={review.id}>
              <div><b>{localName(review.property)}</b><p>{review.name} · {review.stars}/5</p><p>{review.comment}</p></div>
              <button className="dash-outline" disabled={busy} onClick={()=>setAdminDecision({
                title:showRemovedReviews?t('Restore this review?','هل تريد استعادة التقييم؟'):t('Remove this review?','هل تريد حذف التقييم؟'),
                run:reason=>api('/admin/reviews/'+review.id+'/moderation','PUT',{removed:!showRemovedReviews,reason})
              })}>{showRemovedReviews?t('Restore','استعادة'):t('Remove review','حذف التقييم')}</button>
            </article>)}
            {reviewPage>0&&<button className="dash-outline" onClick={()=>setReviewPage(page=>page-1)}>{t('Previous','السابق')}</button>}
            {reviewResults?.more&&<button className="dash-outline" onClick={()=>setReviewPage(page=>page+1)}>{t('Next','التالي')}</button>}
          </section>)}/>}
          {!owner&&<Route path="/users" element={page(t('Accounts','الحسابات'),<section className="dash-panel">
            <div className="dash-filters">
              <button className="dash-primary" disabled={busy} onClick={()=>{setError('');setCreateAccount(true);}}>{t('Create account','إنشاء حساب')}</button>
              <button className="dash-outline" aria-pressed={showDeletedAccounts} onClick={()=>{setShowDeletedAccounts(value=>!value);setAccountPage(0);setProfileEdit(null);setAccountDecision(null);}}>{t('Deleted accounts','الحسابات المحذوفة')}</button>
              <label className="dash-filter">{t('Search accounts','البحث في الحسابات')}<input type="search" maxLength={100} value={accountSearch} onChange={e=>setAccountSearch(e.target.value)}/></label>
              <label className="dash-filter">{t('Role','الدور')}<select aria-label={t('Role','الدور')} value={accountRole} onChange={e=>{setAccountRole(e.target.value);setAccountPage(0);}}>
                <option value="">{t('All roles','كل الأدوار')}</option><option value="CUSTOMER">{t('Customer','العميل')}</option><option value="OWNER">{t('Owner','المالك')}</option><option value="ADMIN">{t('Administrator','المسؤول')}</option>
              </select></label>
              <label className="dash-filter">{t('Sort by','الترتيب')}<select value={accountSort} onChange={e=>{setAccountSort(e.target.value);setAccountPage(0);}}><option value="name">{t('Name','الاسم')}</option><option value="email">{t('Email','البريد الإلكتروني')}</option></select></label>
            </div>
            {accountsPending?<p role="status">{t('Loading accounts…','جارٍ تحميل الحسابات…')}</p>:accountsError?<div><p role="alert">{accountsError.message}</p><button className="dash-outline" onClick={()=>void reloadAccounts()}>{t('Retry','إعادة المحاولة')}</button></div>:
              matchingAccounts.length?matchingAccounts.map(u=><article className="dash-row" key={u.id}><div><b>{u.name}</b><p>{u.email}</p>{u.phone&&<p>{u.phone}</p>}</div><span className="tag">{label(u.role)}</span>{u.suspendedAt&&<span className="tag">{t('Suspended','معلّق')}</span>}{u.verified&&<CheckCircle2 size={19} aria-label={t('Verified','موثّق')}/>}
                {u.role!=='ADMIN'&&<div className="dash-buttons">
                  <button className="dash-outline" aria-expanded={activityAccount===u.id} onClick={()=>setActivityAccount(current=>current===u.id?null:u.id)}>{t('Account history','سجل الحساب')}</button>
                  {!u.deletedAt&&<><button className="dash-outline" disabled={busy} aria-expanded={profileEdit===u.id} onClick={()=>{setAccountDecision(null);setProfileEdit(u.id);}}>{t('Edit profile','تعديل الملف الشخصي')}</button>
                  <button className="dash-outline" disabled={busy} aria-expanded={accountDecision===u.id} onClick={()=>{setProfileEdit(null);setAccountDecision(u.id);}}>{u.suspendedAt?t('Reactivate','إعادة التفعيل'):t('Suspend','تعليق')}</button></>}
                  <button className="dash-outline" disabled={busy} onClick={()=>setAdminDecision({
                    title:u.deletedAt?t('Restore account?','هل تريد استعادة الحساب؟'):t('Delete account?','هل تريد حذف الحساب؟'),
                    run:reason=>api('/admin/users/'+u.id+'/deletion','PUT',{deleted:!u.deletedAt,reason})
                  })}>{u.deletedAt?t('Restore','استعادة'):t('Delete','حذف')}</button>
                </div>}
                {activityAccount===u.id&&<AccountActivity id={u.id} ar={ar}/>}
                {profileEdit===u.id&&<form className="dash-form" onSubmit={event=>{
                  event.preventDefault();
                  const values=Object.fromEntries(new FormData(event.currentTarget));
                  void work(async()=>{await api('/admin/users/'+u.id+'/profile','PATCH',{...values,phone:values.phone||null});setProfileEdit(null);});
                }}>
                  <label>{t('Display name','الاسم المعروض')}<input name="name" defaultValue={u.name} minLength={2} maxLength={100} required/></label>
                  <label>{t('Phone','الهاتف')}<input name="phone" type="tel" defaultValue={u.phone??''}/></label>
                  <label>{t('Reason for this change','سبب هذا التغيير')}<input name="reason" minLength={3} maxLength={300} required/></label>
                  <div className="dash-buttons">
                    <button className="dash-primary" disabled={busy}>{t('Save profile','حفظ الملف الشخصي')}</button>
                    <button className="dash-outline" type="button" disabled={busy} onClick={()=>setProfileEdit(null)}>{t('Cancel','إلغاء')}</button>
                  </div>
                </form>}
                {accountDecision===u.id&&<form className="dash-form" onSubmit={event=>{
                  event.preventDefault();
                  const reason=new FormData(event.currentTarget).get('reason');
                  void work(async()=>{
                    await api('/admin/users/'+u.id+'/status','PUT',{suspended:!u.suspendedAt,reason});
                    setAccountDecision(null);
                  });
                }}>
                  <label>{t('Reason for this change','سبب هذا التغيير')}<input name="reason" minLength={3} maxLength={300} required/></label>
                  <div className="dash-buttons">
                    <button className="dash-primary" disabled={busy}>{u.suspendedAt?t('Confirm reactivation','تأكيد إعادة التفعيل'):t('Confirm suspension','تأكيد التعليق')}</button>
                    <button className="dash-outline" type="button" disabled={busy} onClick={()=>setAccountDecision(null)}>{t('Cancel','إلغاء')}</button>
                  </div>
                </form>}
              </article>):<p className="dash-empty">{t('No matching accounts','لا توجد حسابات مطابقة')}</p>}
            {(accountPage>0||lastPage>0)&&<div className="dash-buttons">
              <button className="dash-outline" disabled={accountPage===0||accountsPending} onClick={()=>setAccountPage(accountPage-1)}>{t('Previous','السابق')}</button>
              {!accountsPending&&<span role="status">{accountPage+1} / {Math.max(accountPage,lastPage)+1}</span>}
              <button className="dash-outline" disabled={accountPage>=lastPage||accountsPending} onClick={()=>setAccountPage(accountPage+1)}>{t('Next','التالي')}</button>
            </div>}
          </section>)}/>}
          {!owner&&<Route path="/settings" element={page(t('Marketplace settings','إعدادات المنصة'),<section className="dash-panel">
            {settings&&<form className="dash-form" onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));void work(()=>api('/admin/settings','PUT',Object.fromEntries(Object.entries(values).map(([key,value])=>[key,Number(value)]))));}}>
              <label>{t('Owner approval hours','ساعات موافقة المالك')}<input name="ownerApprovalHours" type="number" min="1" max="72" defaultValue={settings.ownerApprovalHours} required/></label>
              <label>{t('Payment hold hours','ساعات مهلة الدفع')}<input name="paymentHoldHours" type="number" min="1" max="48" defaultValue={settings.paymentHoldHours} required/></label>
              <label>{t('Above-budget tolerance (%)','هامش تجاوز الميزانية (%)')}<input name="budgetTolerance" type="number" min="0" max="10" defaultValue={settings.budgetTolerance} required/></label>
              <button className="dash-primary" disabled={busy}>{t('Save settings','حفظ الإعدادات')}</button>
            </form>}
          </section>)}/>}
          {!owner&&<Route path="/places" element={page(t('Locations and experiences','الوجهات والتجارب'),<PlacesPanel ar={ar}/>)}/>}
          {!owner&&<Route path="/homepage" element={page(t('Homepage content','محتوى الصفحة الرئيسية'),<HomepagePanel ar={ar}/>)}/>}
          {!owner&&<Route path="/audit" element={page(t('Audit log','سجل التدقيق'),<AuditPanel ar={ar}/>)}/>}
          {!owner&&<Route path="/hosting-applications" element={page(t('Host applications','طلبات الاستضافة'),<HostApplicationPanel ar={ar} admin refreshKey={notices.find(notice=>notice.category==='HOST')?.id}/>)}/>}
          <Route path="/verification" element={page(t('Identity verification','التحقق من الهوية'),<IdentityPanel admin={!owner} owner={owner} ar={ar} onApproved={()=>void api<User>('/auth/me').then(setUser)}/>)}/>
          {import.meta.env.DEV&&<Route path="/deliveries" element={page(t('Development deliveries','رسائل التطوير'),<DeliveryPanel ar={ar}/>)}/>}
          <Route path="/support"  element={page(t('Support tickets','طلبات الدعم'),<SupportPanel admin={!owner} ar={ar}/>)}/>
          <Route path="*"  element={<p>{t('Page unavailable','الصفحة غير متاحة')}</p>}/>
        </Routes>
      </main>
      <NoticeToasts ar={ar} toasts={notificationFeedback.toasts} dismiss={notificationFeedback.dismiss} follow={followNotice}/>
      {confirmation}
      {detail&&<AppDialog title={detail.kind==='booking'?t('Reservation details','تفاصيل الحجز'):t('Property details','تفاصيل العقار')} ar={ar} drawer
        close={()=>{setDetail(null);setCancelling(null);}}>
        {(detail.kind==='booking'?bookingDetail.error:propertyDetail.error)&&<p role="alert">{t('This record is unavailable.','هذا السجل غير متاح.')}</p>}
        {(detail.kind==='booking'?bookingDetail.isPending:propertyDetail.isPending)&&<p role="status">{t('Loading details…','جارٍ تحميل التفاصيل…')}</p>}
        {detail.kind==='booking'&&bookingDetail.data&&<>
          {bookingRows([bookingDetail.data],true)}
          <dl>
            {bookingDetail.data.customer&&<><dt>{t('Guest','الضيف')}</dt><dd>{bookingDetail.data.customer.name}{bookingDetail.data.customer.email&&<> · {bookingDetail.data.customer.email}</>}</dd></>}
            {bookingDetail.data.property.owner&&<><dt>{t('Owner','المالك')}</dt><dd>{bookingDetail.data.property.owner.name}{bookingDetail.data.property.owner.email&&<> · {bookingDetail.data.property.owner.email}</>}</dd></>}
            <dt>{t('Booking reference','مرجع الحجز')}</dt><dd>{bookingDetail.data.id}</dd>
            <dt>{t('Nights','الليالي')}</dt><dd>{bookingDetail.data.nights}</dd>
            <dt>{t('Booked nightly rate','سعر الليلة عند الحجز')}</dt><dd>{money(bookingDetail.data.nightly,ar)}</dd>
            <dt>{t('Deposit','العربون')}</dt><dd>{money(bookingDetail.data.deposit,ar)}</dd>
            <dt>{t('Balance after deposit','الرصيد بعد العربون')}</dt><dd>{money(bookingDetail.data.total-bookingDetail.data.deposit,ar)}</dd>
            {!owner&&<><dt>{t('Commission','العمولة')}</dt><dd>{money(bookingDetail.data.commission,ar)}</dd></>}
            {!bookingDetail.data.payments?.length&&<><dt>{t('Payment','الدفع')}</dt><dd>{t('No payment recorded','لا توجد دفعة مسجلة')}</dd></>}
          </dl>
          {bookingDetail.data.review?.comment&&<section><h3>{t('Guest review','تقييم الضيف')}</h3><p>{bookingDetail.data.review.name} · {bookingDetail.data.review.stars}/5</p><p>{bookingDetail.data.review.comment}</p></section>}
          {!owner&&<>
            <h3>{t('Booking timeline','التسلسل الزمني للحجز')}</h3>
            <ol>{bookingDetail.data.events.map(event=><li key={event.id}>
              <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString(ar?'ar-EG':'en-EG')}</time> · {status(event.status)}
              {event.actor&&<> · {event.actor.name} ({label(event.actor.role)})</>}{event.reason&&<> · {event.reason}</>}
            </li>)}</ol>
            {!!bookingDetail.data.audit?.length&&<><h3>{t('Audit records','سجلات التدقيق')}</h3>
              <ul>{bookingDetail.data.audit.map(entry=><li key={entry.id}>
                <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(ar?'ar-EG':'en-EG')}</time> · {label(entry.action)} · {entry.actorId}
                {entry.reason&&<> · {entry.reason}</>}
              </li>)}</ul></>}
          </>}
          {propertyPreview(bookingDetail.data.property)}
        </>}
        {detail.kind==='property'&&propertyDetail.data&&<>
          {propertyPreview(propertyDetail.data)}
          <dl><dt>{t('Owner','المالك')}</dt><dd>{propertyDetail.data.owner.name}</dd>
            <dt>{t('Status','الحالة')}</dt><dd>{status(propertyDetail.data.status)}</dd></dl>
          <div className="dash-buttons">{propertyActions(propertyDetail.data)}</div>
        </>}
        {error&&<p role="alert" className="dash-error">{error}</p>}
      </AppDialog>}
    </div>
    {adminDecision&&<AppDialog title={adminDecision.title} ar={ar} close={()=>setAdminDecision(null)}>
      <form className="dash-form" onSubmit={event=>{
        event.preventDefault();
        const reason=String(new FormData(event.currentTarget).get('reason'));
        void work(async()=>{await adminDecision.run(reason);setAdminDecision(null);});
      }}>
        <label>{t('Reason','السبب')}<input name="reason" required minLength={3} maxLength={300}/></label>
        {error&&<p role="alert" className="dash-error">{error}</p>}
        <div className="dash-buttons">
          <button className="dash-outline" type="button" disabled={busy} onClick={()=>setAdminDecision(null)}>{t('Cancel','إلغاء')}</button>
          <button className="dash-primary" disabled={busy}>{t('Confirm','تأكيد')}</button>
        </div>
      </form>
    </AppDialog>}
    {createAccount&&<AppDialog title={t('Create account','إنشاء حساب')} ar={ar} close={()=>setCreateAccount(false)}>
      <form className="dash-form" onSubmit={event=>{
        event.preventDefault();
        const values=Object.fromEntries(new FormData(event.currentTarget));
        void work(async()=>{await api('/admin/users','POST',{...values,phone:values.phone||undefined});setCreateAccount(false);});
      }}>
        <label>{t('Display name','الاسم المعروض')}<input name="name" minLength={2} maxLength={100} required/></label>
        <label>{t('Email address','البريد الإلكتروني')}<input name="email" type="email" required/></label>
        <label>{t('Phone','الهاتف')}<input name="phone" type="tel"/></label>
        <label>{t('Role','الدور')}<select name="role"><option value="CUSTOMER">{t('Customer','العميل')}</option><option value="OWNER">{t('Owner','المالك')}</option></select></label>
        <label>{t('Initial password','كلمة المرور الأولية')}<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label>
        <label>{t('Reason','السبب')}<input name="reason" minLength={3} maxLength={300} required/></label>
        {error&&<p role="alert" className="dash-error">{error}</p>}
        <button className="dash-primary" disabled={busy}>{t('Create account','إنشاء حساب')}</button>
      </form>
    </AppDialog>}
    {adding&&<div className="dash-overlay"><section className="dash-dialog" role="dialog" aria-modal="true" aria-label={wizardTitle}>
      <div className="dash-title"><h2>{wizardTitle}</h2><button className="dash-plain" disabled={busy} onClick={()=>owner?saveCurrent(step,true):closeWizard()}>{owner?t('Save and close','حفظ وإغلاق'):t('Close','إغلاق')}</button></div>
      <progress value={step+1} max={6} aria-label={t('Property listing progress','تقدم إدراج العقار')}/>
      <form ref={wizardForm} className="dash-form dash-step" onSubmit={submitWizard} key={step} onChange={()=>setSavedStatus(false)}>
      {step===0&&<>
        <h3>{t('Basic information','المعلومات الأساسية')}</h3>
        {!owner&&!editing&&<label>{t('Owner email','البريد الإلكتروني للمالك')}<input type="email" name="ownerEmail" required defaultValue={String(draft.ownerEmail??'')}/></label>}
        <label>{t('Name (English)','الاسم (الإنجليزية)')}<input name="name" minLength={2} required defaultValue={String(draft.name??'')}/></label>
        <label>{t('Name (Arabic)','الاسم (العربية)')}<input name="nameAr" minLength={2} required defaultValue={String(draft.nameAr??'')}/></label>
        <label>{t('Property type','نوع العقار')}<select name="type" defaultValue={String(draft.type??'')}>{types.map(type=><option key={type}>{type}</option>)}</select></label>
        <label>{t('Description (English)','الوصف (الإنجليزية)')}<textarea name="description" minLength={10} required defaultValue={String(draft.description??'')}/></label>
        <label>{t('Description (Arabic)','الوصف (العربية)')}<textarea name="descriptionAr" minLength={10} required defaultValue={String(draft.descriptionAr??'')}/></label>
      </>}
      {step===1&&<>
        <h3>{t('Location','الموقع')}</h3>
        <label>{t('Compound','المنتجع')}<select name="compoundId" required defaultValue={String(draft.compoundId??'')}>
          {editing&&!destinations.some(destination=>destination.compounds.some(compound=>compound.id===editing.compound.id))&&<option value={editing.compound.id}>{localName(editing.compound)}</option>}
          {destinations.map(destination=><optgroup key={destination.id} label={localName(destination)}>{destination.compounds.map(c=><option key={c.id} value={c.id}>{localName(c)}</option>)}</optgroup>)}
        </select></label>
      </>}
      {step===2&&<>
        <label>{t('Property size (m²)','مساحة العقار (م²)')}<input name="sizeSqm" type="number" min={1} max={100000} defaultValue={String(draft.sizeSqm??'')}/></label>
        <label>{t('Guest suitability','الفئات المناسبة')}<select name="condition" defaultValue={String(draft.condition??'Any group')}><option value="Any group">{t('Families and friends','العائلات والأصدقاء')}</option><option value="Families only">{t('Families only','العائلات فقط')}</option></select></label>
        <h3>{t('Property details','تفاصيل العقار')}</h3>
        {[['capacity','Guest capacity','عدد الضيوف',1,30],['bedrooms','Bedrooms','غرف النوم',0,20],['bathrooms','Bathrooms','الحمامات',1,20]].map(([key,en,arabic,min,max])=><label key={key}>{t(String(en),String(arabic))}<input name={String(key)} type="number" required min={min} max={max} defaultValue={String(draft[String(key)]??'')}/></label>)}
        <label>{t('Amenities (comma separated)','المرافق (مفصولة بفواصل)')}<input name="amenities" defaultValue={String(draft.amenities??'')}/></label>
      </>}
      {step===3&&<>
        <h3>{t('Pricing and stay limits','الأسعار وحدود الإقامة')}</h3>
        {[['nightly','Nightly price (EGP)','سعر الليلة (ج.م)',1,700000]].map(([key,en,arabic,min,max])=><label key={key}>{t(String(en),String(arabic))}<input name={String(key)} type="number" required min={min} max={max} defaultValue={String(draft[String(key)]??'')}/></label>)}
        <label>{t('Minimum nights','الحد الأدنى لليالي')}<input name="minNights" type="number" min={1} max={30} required defaultValue={String(draft.minNights??1)}/></label>
        <label>{t('Maximum nights','الحد الأقصى لليالي')}<input name="maxNights" type="number" min={1} max={30} required defaultValue={String(draft.maxNights??30)}/></label>
        <label>{t('Development cancellation policy','سياسة الإلغاء التجريبية')}<select name="cancellationPolicy" defaultValue={String(draft.cancellationPolicy??'MODERATE')}><option value="FLEXIBLE">{t('Flexible','مرنة')}</option><option value="MODERATE">{t('Moderate','متوسطة')}</option><option value="STRICT">{t('Strict','صارمة')}</option></select></label>
      </>}
      {step===4&&<>
        {savedPhotos.map((path,index)=><div className="dash-row" key={path+index}>
          <img src={path.startsWith('/api/')?apiPath(path.slice(4)):path} alt={t('Property photo','صورة العقار')+' '+(index+1)}/>
          {index===0?<span>{t('Cover','الغلاف')}</span>:<button type="button" className="dash-outline" disabled={busy} onClick={()=>updateSavedPhotos([path,...savedPhotos.filter((_,position)=>position!==index)])}>{t('Make cover','اختيار كغلاف')}</button>}
          {index<savedPhotos.length-1&&<button type="button" className="dash-outline" disabled={busy} onClick={()=>{
            const images=[...savedPhotos];[images[index],images[index+1]]=[images[index+1],images[index]];updateSavedPhotos(images);
          }}>{t('Move later','نقل للخلف')}</button>}
          <button type="button" className="dash-outline" disabled={busy||savedPhotos.length===1} onClick={()=>updateSavedPhotos(savedPhotos.filter((_,position)=>position!==index))}>{t('Remove','إزالة')}</button>
        </div>)}
        <h3>{t('Photos and video','الصور والفيديو')}</h3>
        {owner&&<><label>{t('Upload property photos','رفع صور العقار')}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{setPhotos(Array.from(e.target.files??[]).slice(0,8));setError((e.target.files?.length??0)>8?t('Only the first eight photos were selected.','تم اختيار أول ثماني صور فقط.'): '');}}/></label>
        {photos.map((file,index)=><div className="dash-row" key={file.name+index}>{photoUrls[index]&&<img src={photoUrls[index]} alt=""/>}<span>{index===0?t('Cover','الغلاف')+' · ':''}{file.name}</span>{index>0&&<button type="button" className="dash-outline" onClick={()=>setPhotos(values=>[file,...values.filter((_,i)=>i!==index)])}>{t('Make cover','اختيار كغلاف')}</button>}<button type="button" className="dash-outline" disabled={busy||index===0} onClick={()=>movePhoto(index,-1)}>{t("Move earlier","نقل للأمام")}</button><button type="button" className="dash-outline" disabled={busy||index===photos.length-1} onClick={()=>movePhoto(index,1)}>{t("Move later","نقل للخلف")}</button><button type="button" className="dash-outline" onClick={()=>setPhotos(values=>values.filter((_,i)=>i!==index))}>{t('Remove','إزالة')}</button></div>)}
        </>}{!savedPhotos.length&&<label>{t('Development photo','صورة تجريبية')}<select name="image" defaultValue={String(draft.image??'/images/stay-1.webp')}>{[1,2,3].map(n=><option key={n} value={'/images/stay-'+n+'.webp'}>{t('Sample photo','صورة نموذجية')} {n}</option>)}</select></label>}
        {owner&&<label>{t('Property video (optional MP4)','فيديو العقار (MP4 اختياري)')}<input type="file" accept="video/mp4" disabled={busy} onChange={event=>{
          const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)saveVideo(file);
        }}/></label>}
        {videoProgress!==null&&<progress max={100} value={videoProgress} aria-label={t('Video upload progress','تقدم رفع الفيديو')}/>}
        {video?<><video className="listing-video" src={apiPath(video.slice(4))} controls playsInline preload="metadata"/><button type="button" className="dash-outline" disabled={busy} onClick={()=>void work(async()=>{await persistProgress(draft,step,savedPhotos,null);setVideo(null);},false)}>{t('Remove video','إزالة الفيديو')}</button></>:<p>{t('No video added.','لم تتم إضافة فيديو.')}</p>}
      </>}
      {step===5&&<>
        <h3>{t('Review listing','مراجعة العقار')}</h3>
        {!owner&&<label>{t('Reason','السبب')}<input name="reason" minLength={3} maxLength={300} required defaultValue={String(draft.reason??'')}/></label>}
        <p><strong>{String(ar?draft.nameAr:draft.name)}</strong></p>
        <p>{String(ar?draft.descriptionAr:draft.description)}</p>
        <p>{money(Math.round(Number(draft.nightly)*100),ar)} ? {String(draft.capacity)} {t("guests","????")} ? {String(draft.minNights)}?{String(draft.maxNights)} {t("nights","?????")}</p>
        {savedPhotos.length>0&&<div className="dash-row">{savedPhotos.map((url,index)=><img src={url.startsWith('/api/')?apiPath(url.slice(4)):url} alt="" key={url+index}/>)}</div>}
        {video&&<video className="listing-video" src={apiPath(video.slice(4))} controls playsInline preload="metadata"/>}
      </>}
      {error&&<p role="alert" className="dash-error">{error}</p>}
      {savedStatus&&<p role="status">{t('Draft progress saved','تم حفظ تقدم المسودة')}</p>}
      <div className="dash-buttons">{step>0&&<button className="dash-outline" type="button" disabled={busy} onClick={()=>saveCurrent(step-1)}>{t('Back','رجوع')}</button>}<button className="dash-primary" disabled={busy} aria-busy={busy}>{step===5?(editing?t('Save changes','حفظ التغييرات'):t('Save draft','حفظ المسودة')):t('Continue','متابعة')}</button></div>
      </form>
    </section></div>}
  </div>;
}
