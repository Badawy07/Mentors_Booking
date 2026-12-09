'use client';
import { ArrowDownRight, ArrowLeft, ArrowRight, Bell, CalendarDays, Compass, Globe2, Heart, MapPin, Search, ShieldCheck, SlidersHorizontal, Star, Users, Waves, X, BedDouble, Bath, Menu, CheckCircle2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import Itinerary from './itinerary';
import StayCalendar from './stay-calendar';
import { DeliveryPanel, HostApplicationPanel, IdentityPanel } from '@mentors/shared/operations';
import SupportPanel from '@mentors/shared/support-panel';
import { NotificationCenter, NoticeToasts, useNoticeFeedback } from '@mentors/shared/notification-center';
import { api,date,label,money,readPortalSession,switchPortal,types,type AvailabilityRange,type Booking,type Destination,type Experience,type Notice,type Property,type User,type HomepageContent } from '@mentors/shared/client';

type Filters={destination:string;compound:string;checkIn:string;checkOut:string;guests:string;budget:string;minBudget:string;totalBudget:string;bedrooms:string;bathrooms:string;verified:string;strict:string;type:string;sort:string;q:string;amenities:string};
const defaults:Filters={destination:'',compound:'',checkIn:'',checkOut:'',guests:'',budget:'',minBudget:'',totalBudget:'',bedrooms:'',bathrooms:'',verified:'',strict:'',type:'',sort:'recent',q:'',amenities:''};
const guestCounts=Array.from({length:30},(_,index)=>index+1);
const searchStorageKey='mentors-search-filters';
type Initial={demo:boolean;ownerUrl:string;destinations:Destination[];properties:Property[];experiences:Experience[];homepage:HomepageContent|null};
type View='home'|'results'|'saved'|'bookings'|'notices'|'support'|'verification'|'hosting';
const stayTypes:Record<string,string>={Chalet:'شاليه',Villa:'فيلا',Apartment:'شقة',Duplex:'دوبلكس',Penthouse:'بنتهاوس',Studio:'استوديو','Beach house':'بيت شاطئي'};
const statuses:Record<string,string>={PENDING:'قيد المراجعة',AWAITING_PAYMENT:'بانتظار الدفع',CONFIRMED:'مؤكد',CANCELLED:'ملغى',EXPIRED:'منتهي',REJECTED:'مرفوض',CHECKED_IN:'تم الوصول',CHECKED_OUT:'تمت المغادرة',COMPLETED:'مكتمل'};
export default function Marketplace({initial}:{initial:Initial}) {
  const [ar,setAr]=useState(false),[view,setView]=useState<View>('home');
  const [filters,setFilters]=useState(defaults),[results,setResults]=useState(initial.properties);
  const [datedResults,setDatedResults]=useState(false);
  const [alternatives,setAlternatives]=useState<Property[]>([]),[favorites,setFavorites]=useState<Property[]>([]);
  const [activePhoto,setActivePhoto]=useState('');
  const [selected,setSelected]=useState<Property|null>(null),[user,setUser]=useState<User|null>(null);
  const [login,setLogin]=useState(false),[register,setRegister]=useState(false),[nextView,setNextView]=useState<View|null>(null);
  const [notices,setNotices]=useState<Notice[]>([]),[bookings,setBookings]=useState<Booking[]>([]);
  const [noticesReady,setNoticesReady]=useState(false);
  const [highlightBooking,setHighlightBooking]=useState<string|null>(null);
  const [reportedProperty,setReportedProperty]=useState<string|undefined>();
  const notificationFeedback=useNoticeFeedback(notices,noticesReady,user?.id);
  const [checkout,setCheckout]=useState<Booking|null>(null),[itinerary,setItinerary]=useState<string|null>(null);
  const filterPopover=useRef<HTMLDivElement>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(false),[mobileNav,setMobileNav]=useState(false),[moreFilters,setMoreFilters]=useState(false);
  const [experienceKind,setExperienceKind]=useState('event'),[experienceLocation,setExperienceLocation]=useState('');
  const [compare,setCompare]=useState<Property[]>([]),[showCompare,setShowCompare]=useState(false);
  const [requestKey,setRequestKey]=useState('');
  const [stayDates,setStayDates]=useState({checkIn:'',checkOut:''});
  const [availability,setAvailability]=useState<{key:string;ranges:AvailabilityRange[]|null}|null>(null);
  const [reviewing,setReviewing]=useState<string|null>(null);
  const [reviewed,setReviewed]=useState<string[]>([]);
  const [cancelling,setCancelling]=useState<string|null>(null);
  const inquiry=useRef<HTMLFormElement>(null);
  const searchRequest=useRef<AbortController|null>(null);
  const favoriteRequests=useRef(new Set<string>());
  const authRequest=useRef(false);
  const swipeStart=useRef<number|null>(null);
  const [searching,setSearching]=useState(false);
  const [passwordVisible,setPasswordVisible]=useState(false);
  const [password,setPassword]=useState('');
  const [locationInput,setLocationInput]=useState('');
  const photos=selected?[...new Set([selected.image,...(selected.gallery??[])])]:[];
  function movePhoto(offset:number) {
    const current=photos.indexOf(activePhoto);
    setActivePhoto(photos[(current+offset+photos.length)%photos.length]);
  }
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const name=(item:{name:string;nameAr?:string})=>ar&&item.nameAr?item.nameAr:item.name;
  const nights=Math.round((Date.parse(stayDates.checkOut)-Date.parse(stayDates.checkIn))/86400000);
  const validStay=!!selected&&nights>=selected.minNights&&nights<=selected.maxNights;
  const stayId=selected?.id;
  const availabilityKey=validStay?`${stayId}:${stayDates.checkIn}:${stayDates.checkOut}`:'';
  const checkedRanges=availability?.key===availabilityKey?availability?.ranges:undefined;
  const nextDate=checkedRanges?.reduce((latest,range)=>range.checkOut.slice(0,10)>latest?range.checkOut.slice(0,10):latest,'');
  useEffect(()=>{
    if(!availabilityKey)return;
    const controller=new AbortController();
    const query=new URLSearchParams(stayDates);
    api<AvailabilityRange[]>('/properties/'+stayId+'/availability?'+query,'GET',undefined,controller.signal)
      .then(ranges=>{if(!controller.signal.aborted)setAvailability({key:availabilityKey,ranges});})
      .catch(()=>{if(!controller.signal.aborted)setAvailability({key:availabilityKey,ranges:null});});
    return ()=>controller.abort();
  },[availabilityKey,stayId,stayDates.checkIn,stayDates.checkOut]);
  const quoted=validStay&&selected?selected.nightly*nights:0;
  function cancellationTerms(policy:string) {
    const limits=policy==='FLEXIBLE'?[3,1]:policy==='STRICT'?[30,14]:[14,7];
    return t(`Demo policy: full deposit refund at least ${limits[0]} days before check-in, half at least ${limits[1]} days before, and no refund after that.`,
      `السياسة التجريبية: استرداد كامل للعربون قبل ${limits[0]} أيام على الأقل، ونصفه قبل ${limits[1]} أيام على الأقل، ولا استرداد بعد ذلك.`);
  }
  const unread=notices.filter(n=>!n.readAt).length;
  const activeDestination=initial.destinations.find(d=>d.id===filters.destination);
  const locations=initial.destinations.flatMap(destination=>[
    {label:name(destination),destination:destination.id,compound:''},
    ...destination.compounds.map(compound=>({label:`${name(compound)} · ${name(destination)}`,destination:destination.id,compound:compound.id}))
  ]);
  const homeSections=initial.homepage?.sections;
  const homeOrder=homeSections?.order??['promotions','destinations','stays','experiences'];
  const homepageDestinations=homeSections?.featuredDestinations.length?
    homeSections.featuredDestinations.flatMap(id=>initial.destinations.filter(destination=>destination.id===id)):initial.destinations;
  const homepageStays=homeSections?.featuredProperties.length?(initial.homepage?.featuredStays??[]):
    [...initial.properties].sort((a,b)=>b.reviews.length-a.reviews.length).slice(0,3);
  const displayedExperiences=initial.experiences.filter(e=>e.kind===experienceKind&&(!experienceLocation||e.destinationId===experienceLocation)).slice(0,3);
  useEffect(()=>{
    setAr(localStorage.getItem('mentors-language')==='ar');
    readPortalSession().then(setUser).catch(e=>setError(e.message));
    try{
      const saved=new URLSearchParams(sessionStorage.getItem(searchStorageKey)??'');
      const restored={...defaults};
      for(const key of Object.keys(defaults) as (keyof Filters)[]){
        const value=saved.get(key);
        if(value!==null&&value.length<=(key==='amenities'?250:100))restored[key]=value;
      }
      const destination=initial.destinations.find(item=>item.id===restored.destination);
      if(!destination)restored.destination='';
      const compounds=destination?.compounds??initial.destinations.flatMap(item=>item.compounds);
      if(!compounds.some(item=>item.id===restored.compound))restored.compound='';
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(restored.checkIn<today||restored.checkOut<=restored.checkIn){
        restored.checkIn='';restored.checkOut='';restored.totalBudget='';
      }
      setFilters(restored);
    }catch{}
  },[]);
  useEffect(()=>{document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';},[ar]);
  useEffect(()=>()=>searchRequest.current?.abort(),[]);
  useEffect(()=>{setPasswordVisible(false);setPassword('');},[login,register]);
  useEffect(()=>{
    if(!user) return;
    if(user.role==='CUSTOMER') api<Property[]>('/favorites').then(setFavorites).catch(()=>{});
    const controller=new AbortController();
    let latest=0;
    const refresh=()=> {
      const request=++latest;
      return api<Notice[]>('/notifications','GET',undefined,controller.signal).then(items=>{
        if(!controller.signal.aborted&&request===latest){setNotices(items);setNoticesReady(true);}
      }).catch(()=>{});
    };
    const socket=io({transports:['polling'],addTrailingSlash:false,auth:{portal:'CUSTOMER'}});
    socket.on('notifications:changed',refresh);
    socket.on('connect',refresh);
    void refresh();
    return ()=>{controller.abort();socket.disconnect();};
  },[user?.id]);
  useEffect(()=>{
    if(!selected&&!login&&!checkout&&!showCompare) return;
    const dialog=Array.from(document.querySelectorAll<HTMLElement>('.overlay [role="dialog"]')).at(-1);
    if(!dialog) return;
    const previous=document.activeElement;
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary')).filter(element=>element.getClientRects().length);
    focusable()[0]?.focus({preventScroll:true});
    function keyboard(event:KeyboardEvent) {
      if(event.key==='Escape'){
        event.preventDefault();
        if(showCompare)setShowCompare(false);
        else if(checkout)setCheckout(null);
        else if(login){setLogin(false);setNextView(null);}
        else setSelected(null);
        setError('');
      }
      if(event.key==='Tab'){
        const fields=focusable();
        const first=fields.at(0),last=fields.at(-1);
        const active=document.activeElement;
        if(!dialog?.contains(active)||(event.shiftKey?active===first:active===last)){
          event.preventDefault();
          (event.shiftKey?last:first)?.focus();
        }
      }
    }
    window.addEventListener('keydown',keyboard);
    return ()=>{
      window.removeEventListener('keydown',keyboard);
      if(previous instanceof HTMLElement&&previous.isConnected) previous.focus({preventScroll:true});
    };
  },[selected?.id,login,checkout?.id,showCompare]);
  useEffect(()=>{
    if(view==='bookings'&&highlightBooking&&bookings.some(booking=>booking.id===highlightBooking)){
      document.querySelector('.booking-card[data-notice-target=true]')?.scrollIntoView({block:'nearest'});
    }
  },[view,highlightBooking,bookings]);

  async function work(task:()=>Promise<void>) {
    setLoading(true);setError('');
    try{await task();}catch(e){
      const message=e instanceof Error?e.message:t('Request failed','تعذّر إتمام الطلب');
      setError(message);notificationFeedback.notify('ERROR',message,'تعذّر إتمام الطلب. حاول مرة أخرى.');
    }
    finally{setLoading(false);}
  }
  function navigate(next:View) {filterPopover.current?.hidePopover();setMoreFilters(false);setView(next);setError('');setMobileNav(false);window.scrollTo({top:0,behavior:'instant'});}
  function requireUser(next:View) {
    if(!user){setNextView(next);setLogin(true);return;}
    navigate(next);
    if(next==='bookings') void work(async()=>setBookings(await api<Booking[]>('/bookings')));
  }
  function readNotice(id?:string) {
    void work(async()=>{
      await api(id?'/notifications/'+id+'/read':'/notifications/read','POST',{});
      setNotices(await api<Notice[]>('/notifications'));
    });
  }
  function followNotice(notice:Notice) {
    if(notice.bookingId) {
      const id=notice.bookingId;
      void work(async()=>{
        const booking=await api<Booking>('/bookings/'+encodeURIComponent(id));
        setBookings(items=>[booking,...items.filter(item=>item.id!==id)]);
        setHighlightBooking(id);
        navigate('bookings');
      });
    } else if(notice.category==='IDENTITY')requireUser('verification');
    else if(notice.category==='HOST')requireUser('hosting');
    else if(notice.category==='SUPPORT')requireUser('support');
  }
  const canFollowNotice=(notice:Notice)=>!!notice.bookingId||['IDENTITY','HOST','SUPPORT'].includes(notice.category);
  function jump(id:string) {
    setMobileNav(false);
    const behavior=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
    if(view!=='home'){navigate('home');setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior}),100);}
    else document.getElementById(id)?.scrollIntoView({behavior});
  }
  async function search(next:Filters) {
    setDatedResults(!!next.checkIn&&!!next.checkOut);
    try{sessionStorage.setItem(searchStorageKey,new URLSearchParams(next).toString());}catch{}
    searchRequest.current?.abort();
    const request=new AbortController();
    searchRequest.current=request;
    setFilters(next);
    if(view!=='results') navigate('results');
    filterPopover.current?.hidePopover();setSearching(true);setError('');setResults([]);setAlternatives([]);
    try {
      const params=new URLSearchParams(Object.entries(next).filter(([,v])=>v));
      const data=await api<{properties:Property[];alternatives:Property[]}>('/properties?'+params,'GET',undefined,request.signal);
      if(request.signal.aborted) return;
      setResults(data.properties);setAlternatives(data.alternatives);
    } catch(e) {
      if(!request.signal.aborted) setError(e instanceof Error?e.message:t('Search failed','تعذّر البحث'));
    } finally {
      if(searchRequest.current===request) setSearching(false);
    }
  }
  function setFilter<K extends keyof Filters>(key:K,value:Filters[K]) {
    setFilters(previous=>({...previous,[key]:value,...(key==='destination'?{compound:''}:{})}));
  }
  function openStay(property:Property) {
    setError('');setSelected(property);setActivePhoto(property.image);setRequestKey(crypto.randomUUID());
    setStayDates({checkIn:filters.checkIn,checkOut:filters.checkOut});
    void api<Property>('/properties/'+property.id).then(result=>setSelected(current=>current?.id===result.id?result:current)).catch(()=>{});
  }
  async function toggleFavorite(property:Property) {
    if(!user){setLogin(true);return;}
    if(favoriteRequests.current.has(property.id)) return;
    favoriteRequests.current.add(property.id);
    const saved=!favorites.some(p=>p.id===property.id);
    const update=(value:boolean)=>setFavorites(current=>value
      ? [...current.filter(p=>p.id!==property.id),property]
      : current.filter(p=>p.id!==property.id));
    setError('');
    update(saved);
    try {
      await api('/favorites/'+property.id,'PUT',{saved});
    } catch(e) {
      update(!saved);
      setError(e instanceof Error?e.message:t('Could not update saved stays','تعذّر تحديث الإقامات المحفوظة'));
    } finally {
      favoriteRequests.current.delete(property.id);
    }
  }
  function authenticate(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(authRequest.current) return;
    authRequest.current=true;
    const values=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{
      if(register) await api('/auth/register','POST',{name:values.name,email:values.email,password:values.password,role:'CUSTOMER'});
      const account=await api<User>('/auth/login','POST',{email:values.email,password:values.password});
      if(account.role!=='CUSTOMER'){await api('/auth/logout','POST',{});throw new Error('Use the dashboard for this account.');}
      setUser(account);setLogin(false);
      if(nextView){navigate(nextView);if(nextView==='bookings')setBookings(await api<Booking[]>('/bookings'));setNextView(null);}
    }).finally(()=>{authRequest.current=false;});
  }
  function bookingRequest(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!selected)return;
    if(!user){setLogin(true);return;}
    const values=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{
      await api('/bookings','POST',{propertyId:selected.id,checkIn:values.checkIn,checkOut:values.checkOut,guests:Number(values.guests),requestKey});
      setSelected(null);navigate('bookings');setBookings(await api<Booking[]>('/bookings'));
    });
  }
  const updateBookings=async()=>setBookings(await api<Booking[]>('/bookings'));
  function bookingAction(id:string,action:string){
    void work(async()=>{await api('/bookings/'+id+'/action','POST',{action});setCheckout(null);await updateBookings();});
  }
  function searchForm() {
    return <form className="searchbox" onSubmit={e=>{e.preventDefault();void search(filters);}}>
      <label><MapPin/><span>{t('Destination','الوجهة')}<select value={filters.destination} onChange={e=>setFilter('destination',e.target.value)}><option value="">{t('Where to?','إلى أين؟')}</option>{initial.destinations.map(d=><option key={d.id} value={d.id}>{name(d)}</option>)}</select></span></label>
      <label><Compass/><span>{t('Compound','المنتجع')}<select value={filters.compound} onChange={e=>setFilter('compound',e.target.value)}><option value="">{t('Any compound','أي منتجع')}</option>{(activeDestination?.compounds??initial.destinations.flatMap(d=>d.compounds)).map(c=><option key={c.id} value={c.id}>{name(c)}</option>)}</select></span></label>
      <label><CalendarDays/><span>{t('Check-in','الوصول')}<input aria-label={t('Check-in','الوصول')} type="date" value={filters.checkIn} onChange={e=>setFilter('checkIn',e.target.value)}/></span></label>
      <label><CalendarDays/><span>{t('Check-out','المغادرة')}<input aria-label={t('Check-out','المغادرة')} type="date" min={filters.checkIn} value={filters.checkOut} onChange={e=>setFilter('checkOut',e.target.value)}/></span></label>
      <label><Users/><span>{t('Guests','الضيوف')}<select value={filters.guests} onChange={e=>setFilter('guests',e.target.value)}><option value="">{t('Add guests','عدد الضيوف')}</option>{guestCounts.map(i=><option key={i}>{i}</option>)}</select></span></label>
      <button className="icon border filters" type="button" title={t('Filters','الفلاتر')} aria-label={t('Filters','الفلاتر')} popoverTarget="marketplace-filters" aria-expanded={moreFilters} aria-controls="marketplace-filters"><SlidersHorizontal size={19}/></button>
      <button className="primary search-btn"><Search size={19}/>{t('Search','بحث')}</button>
      <div id="marketplace-filters" ref={filterPopover} popover="auto" className="extra-filters" role="region"
        aria-label={t('Advanced filters','الفلاتر المتقدمة')}
        onToggle={event=>setMoreFilters(event.currentTarget.matches(':popover-open'))}>
        {moreFilters&&<>
        <label>{t('Find a destination or compound','ابحث عن وجهة أو منتجع')}<input list="marketplace-locations" value={locationInput} onChange={e=>{
          const value=e.target.value;
          setLocationInput(value);
          const match=locations.find(location=>location.label===value);
          if(match)setFilters(previous=>({...previous,destination:match.destination,compound:match.compound}));
        }}/></label>
        <datalist id="marketplace-locations">{locations.map(location=><option key={location.compound||location.destination} value={location.label}/>)}</datalist>
        <label>{t('Nightly budget (EGP)','ميزانية الليلة (ج.م)')}<input type="number" min="1" max="1000000" value={filters.budget} onChange={e=>setFilter('budget',e.target.value)}/></label>
        <label>{t('Minimum nightly price (EGP)','أدنى سعر لليلة (ج.م)')}<input type="number" min="1" max="1000000" value={filters.minBudget} onChange={e=>setFilter('minBudget',e.target.value)}/></label>
        <label>{t('Search listing text','البحث في نص العقار')}<input type="search" maxLength={100} value={filters.q} onChange={e=>setFilter('q',e.target.value)}/></label>
        <label>{t('Amenities (comma separated)','المرافق (مفصولة بفواصل)')}<input maxLength={250} value={filters.amenities} onChange={e=>setFilter('amenities',e.target.value)}/></label>
        <label>{t('Stay type','نوع الإقامة')}<select value={filters.type} onChange={e=>setFilter('type',e.target.value)}><option value="">{t('Any type','أي نوع')}</option>{types.map(type=><option key={type} value={type}>{ar?stayTypes[type]:type}</option>)}</select></label>
        <label>{t('Sort by','الترتيب')}<select value={filters.sort} onChange={e=>setFilter('sort',e.target.value)}><option value="recent">{t('Recommended','موصى به')}</option><option value="low">{t('Lowest price','الأقل سعرًا')}</option><option value="high">{t('Highest price','الأعلى سعرًا')}</option></select></label>
        <label>{t('Total budget (EGP)','إجمالي الميزانية (ج.م)')}<input type="number" min="1" value={filters.totalBudget} onChange={e=>setFilter('totalBudget',e.target.value)}/></label>
        <div className="room-filter">
          <label>{t('Minimum bedrooms','الحد الأدنى لغرف النوم')}<input type="number" min="0" max="20" value={filters.bedrooms} onChange={e=>setFilter('bedrooms',e.target.value)}/></label>
          <label>{t('Minimum bathrooms','الحد الأدنى للحمامات')}<input type="number" min="1" max="20" value={filters.bathrooms} onChange={e=>setFilter('bathrooms',e.target.value)}/></label>
        </div>
        <label className="check-filter"><input type="checkbox" checked={filters.verified==='true'} onChange={e=>setFilter('verified',e.target.checked?'true':'')}/>{t('Verified stays only','الإقامات الموثقة فقط')}</label>
        <label className="check-filter"><input type="checkbox" checked={filters.strict==='true'} onChange={e=>setFilter('strict',e.target.checked?'true':'')}/>{t('Keep results within budget','الالتزام بالميزانية')}</label>
        <button type="submit" className="primary">{t('Apply filters','تطبيق الفلاتر')}</button>
        </>}
      </div>
    </form>;
  }
  function cards(properties:Property[],comparison=false) {
    return <div className="stay-grid">{properties.map(p=>{
      const rating=p.reviews.length?p.reviews.reduce((sum,r)=>sum+r.stars,0)/p.reviews.length:null;
      const saved=favorites.some(item=>item.id===p.id);
      return <article className="stay-card" key={p.id}>
        <div className="stay-image"><button className="image-button" onClick={()=>openStay(p)} aria-label={name(p)}><img src={p.image} alt={name(p)} loading="lazy"/></button>
          {p.verified&&<span className="verified"><ShieldCheck size={14}/>{t('Verified','موثّق')}</span>}
          <button className={'heart '+(saved?'saved':'')} aria-label={saved?t('Remove from favorites','إزالة من المفضلة'):t('Save to favorites','حفظ في المفضلة')} onClick={()=>toggleFavorite(p)}><Heart size={19} fill={saved?'currentColor':'none'}/></button>
        </div>
        <div className="card-content">
          <div className="card-meta"><span><MapPin size={14}/>{name(p.compound.destination)}</span>{rating!==null&&<span className="rating"><Star size={14} fill="currentColor"/>{rating.toFixed(1)}</span>}</div>
          <button className="text-button stay-title" onClick={()=>openStay(p)}>{name(p)}</button>
          <div className="card-amenities"><span><BedDouble size={16}/>{p.bedrooms} {t('beds','غرف')}</span><span><Users size={15}/>{p.capacity} {t('guests','ضيوف')}</span></div>
          <div className="price-line"><strong>{money(p.nightly,ar)}</strong><span> / {t('night','ليلة')}</span>{comparison&&<label className="compare-check"><input type="checkbox" checked={compare.some(x=>x.id===p.id)} disabled={compare.length>=3&&!compare.some(x=>x.id===p.id)} onChange={e=>setCompare(prev=>e.target.checked?[...prev,p]:prev.filter(x=>x.id!==p.id))}/>{t('Compare','قارن')}</label>}</div>
          <small>{comparison&&datedResults?t('Available for searched dates','متاح في التواريخ التي بحثت عنها'):t('Open listing to check dates','افتح العقار للتحقق من التواريخ')}</small>
        </div>
      </article>;
    })}</div>;
  }
  return <>
    <header><div className="container navbar">
      <button className="text-button brand" onClick={()=>navigate('home')}><span className="brand-icon"><Waves size={23}/></span><span>Mentors<span className="brand-accent">Booking</span></span></button>
      <nav aria-label={t('Main navigation','التنقل الرئيسي')} className={mobileNav?'expanded':''}>
        <button className={view==='home'||view==='results'?'current':''} onClick={()=>void search(defaults)}>{t('Explore stays','استكشف الإقامات')}</button>
        {initial.destinations.filter(destination=>['north-coast','ain-sokhna'].includes(destination.id)).map(destination=><button key={destination.id} onClick={()=>void search({...defaults,destination:destination.id})}>{name(destination)}</button>)}
        {homeOrder.includes('destinations')&&<button onClick={()=>jump('destinations')}>{t('Destinations','الوجهات')}</button>}
        {homeOrder.includes('experiences')&&<button onClick={()=>jump('experiences')}>{t('Experiences','التجارب')}</button>}
        <button onClick={()=>homeOrder.includes('promotions')&&homeSections?.promotions.some(entry=>entry.kind==='OFFER')?
          jump('promotions'):void search({...defaults,budget:'3500',sort:'low'})}>{t('Offers','العروض')}</button>
        {user&&<button disabled={loading} onClick={()=>user.hostingEnabled?
          void work(()=>switchPortal('OWNER',initial.ownerUrl)):navigate('hosting')}>
          {user.hostingEnabled?t('Switch to Hosting','التبديل إلى الاستضافة'):t('Become a Host','كن مضيفًا')}
        </button>}
        <button className="mobile-notice-link" onClick={()=>requireUser('notices')}>{t('Notifications','الإشعارات')}{unread?' ('+unread+')':''}</button>
      </nav>
      <div className="nav-actions">
        <button className="icon menu" aria-label={t('Menu','القائمة')} onClick={()=>setMobileNav(v=>!v)}><Menu size={21}/></button>
        <button className="icon" aria-label={t('Favorites','المفضلة')} onClick={()=>requireUser('saved')}><Heart size={20}/></button>
        <button className="icon bell" aria-label={t('Notifications','الإشعارات')+(unread?' ('+unread+')':'')} onClick={()=>requireUser('notices')}><Bell size={19}/>{unread>0&&<i/>}</button>
        <button className="language" onClick={()=>{localStorage.setItem('mentors-language',ar?'en':'ar');setAr(!ar);}}><Globe2 size={17}/>{ar?'EN':'العربية'}</button>
        <button className="signin" onClick={()=>user?requireUser('bookings'):setLogin(true)}>{user?t('My bookings','حجوزاتي'):t('Sign in','تسجيل الدخول')}</button>
      </div>
    </div></header>
    <main className="marketplace-main" style={homeSections?.backgroundImage?{'--marketplace-image':`url("${homeSections.backgroundImage}")`} as CSSProperties:undefined}>
      {view==='home'&&<>
        <section className="hero">
          {initial.homepage&&<img className="hero-managed-image" src={initial.homepage.image} alt="" fetchPriority="high"/>}
          <div className="container hero-copy">
            <div className="hero-eyebrow"><span/>{t('THE EGYPTIAN COAST AWAITS','ساحل مصر بانتظارك')}</div>
            <h1>{initial.homepage?t(initial.homepage.headline,initial.homepage.headlineAr):<>{t('Your coast.','ساحلك.')}<br/><em>{t('Your escape.','ملاذك.')}</em></>}</h1>
            <p>{initial.homepage?t(initial.homepage.description,initial.homepage.descriptionAr):t('Discover handpicked stays and unforgettable experiences along Egypt’s most beautiful shores.','اكتشف إقامات مختارة وتجارب لا تُنسى على أجمل شواطئ مصر.')}</p>
          </div>
          <div className="container search-anchor">{searchForm()}</div>
        </section>
        <div className="trust-band"><div className="container trust">
          <span><ShieldCheck size={20}/>{t('Verified properties','عقارات موثّقة')}</span><span><MapPin size={20}/>{t('Handpicked destinations','وجهات مختارة')}</span><span><CheckCircle2 size={20}/>{t('Secure booking','حجز آمن')}</span><span><Waves size={20}/>{t('Made for Egypt','صُمم لمصر')}</span>
        </div></div>
        {homeOrder.map(section=><Fragment key={section}>
          {section==='promotions'&&!!homeSections?.promotions.length&&<section className="container section homepage-promotions" id="promotions">{homeSections.promotions.map((entry,index)=><article key={index}><h2>{t(entry.title,entry.titleAr)}</h2><p>{t(entry.body,entry.bodyAr)}</p></article>)}</section>}
          {section==='destinations'&&<section className="container section" id="destinations">
          <div className="section-heading"><div><div className="eyebrow">{t('FIND YOUR COAST','اختر ساحلك')}</div><h2>{t('Popular destinations','وجهات رائجة')}</h2><p>{t('Two coastlines, a world of ways to get away.','ساحلان وطرق لا حصر لها لقضاء عطلتك.')}</p></div><button className="outline" onClick={()=>void search(defaults)}>{t('Explore stays','استكشف الإقامات')}<ArrowRight size={17}/></button></div>
          <div className="destination-grid">{homepageDestinations.map(d=><button className="destination-card" key={d.id} style={{backgroundImage:'linear-gradient(0deg,#071f33b8,transparent 75%), url('+d.image+')'}} onClick={()=>void search({...defaults,destination:d.id})}><span><strong>{name(d)}</strong><small>{(ar?d.descriptionAr:d.description)||d.compounds.length+' '+t('compounds','منتجعات')}</small></span><span className="circle"><ArrowDownRight size={22}/></span></button>)}</div>
        </section>}
          {section==='stays'&&<section className="container section featured property-section" id="stays">
          <div className="section-heading"><div><div className="eyebrow">{t('STAY SOMEWHERE SPECIAL','إقامة مميزة')}</div><h2>{t('Handpicked stays','إقامات مختارة')}</h2><p>{t('From poolside villas to breezy beach chalets.','من الفيلات بجانب المسبح إلى الشاليهات الشاطئية.')}</p></div><button className="outline" onClick={()=>void search(defaults)}>{t('View all stays','كل الإقامات')}<ArrowRight size={17}/></button></div>
          {cards(homepageStays)}
          {!homepageStays.length&&<p className="empty">{t('Stays are unavailable right now. Try refreshing the page.','الإقامات غير متاحة الآن. جرّب تحديث الصفحة.')}</p>}
        </section>}
          {section==='experiences'&&<section className="experience-section" id="experiences"><div className="container section">
          <div className="section-heading"><div><div className="eyebrow">{t('BEYOND YOUR STAY','أبعد من إقامتك')}</div><h2>{t('Make it a trip to remember','اجعلها رحلة لا تُنسى')}</h2></div><select aria-label={t('Experience destination','وجهة التجربة')} value={experienceLocation} onChange={e=>setExperienceLocation(e.target.value)}><option value="">{t('Both destinations','كل الوجهات')}</option>{initial.destinations.map(d=><option key={d.id} value={d.id}>{name(d)}</option>)}</select></div>
          <div className="pills">{[['event','Events','فعاليات'],['restaurant','Food & drink','مطاعم ومقاهٍ'],['activity','Activities','أنشطة']].map(([key,en,arabic])=><button key={key} className={key===experienceKind?'active':''} onClick={()=>setExperienceKind(key)}>{t(en,arabic)}</button>)}</div>
          <div className="stay-grid">{displayedExperiences.map(e=><article className="stay-card" key={e.id}><div className="stay-image"><img src={e.image} alt="" loading="lazy"/></div><div className="card-content"><strong>{name(e)}</strong><p>{money(e.price,ar)}</p></div></article>)}</div>
        </div></section>}
        </Fragment>)}
      </>}
      {view!=='home'&&<section className={'container section subpage'+(view==='results'||view==='saved'?' property-section':'')}>
        <button className="back text-button" onClick={()=>navigate('home')}><ArrowLeft size={17}/>{t('Back to home','العودة للرئيسية')}</button>
        <h1>{view==='results'?t('Find your coastal stay','ابحث عن إقامتك'):view==='saved'?t('Saved stays','الإقامات المحفوظة'):view==='bookings'?t('My bookings','حجوزاتي'):view==='verification'?t('Identity verification','التحقق من الهوية'):view==='hosting'?t('Become a Host','كن مضيفًا'):view==='support'?t('Support tickets','طلبات الدعم'):t('Notifications','الإشعارات')}</h1>
        {error&&!selected&&!login&&!checkout&&<p role="alert" className="error">{error}</p>}
        {view==='results'&&<>{searchForm()}<div className="section-heading"><p role="status">{searching?t('Searching…','جارٍ البحث…'):`${results.length} ${t('stays found','إقامة')}`}</p>{compare.length>0&&<button className="outline" onClick={()=>setShowCompare(true)}>{t('Compare stays','مقارنة الإقامات')} ({compare.length})</button>}</div>
          <div aria-busy={searching}>{searching?<div className="stay-grid" aria-hidden="true">{[0,1,2].map(i=><div className="stay-card stay-skeleton" key={i}/>)}</div>:cards(results,true)}</div>
          {!searching&&!results.length&&!error&&<p className="empty">{t('No stays match your filters. Try a different date or budget.','لا توجد إقامات مطابقة. جرّب تواريخ أو ميزانية مختلفة.')}</p>}
          {!!alternatives.length&&<><h2>{t('Just above your budget','أعلى قليلًا من ميزانيتك')}</h2>{cards(alternatives,true)}</>}
        </>}
        {view==='verification'&&<IdentityPanel ar={ar} onApproved={()=>void api<User>('/auth/me').then(setUser)}/>}
        {view==='hosting'&&user&&<HostApplicationPanel ar={ar} verified={user.verified} refreshKey={notices.find(notice=>notice.category==='HOST')?.id} onVerify={()=>navigate('verification')} onApproved={()=>void api<User>('/auth/me').then(setUser)}/>}
        {view==='support'&&<SupportPanel key={reportedProperty??'support'} admin={false} ar={ar} propertyId={reportedProperty}/>}
        {view==='saved'&&(favorites.length?cards(favorites):<p className="empty">{t('Save a stay to find it here later.','احفظ إقامة للعثور عليها هنا لاحقًا.')}</p>)}
        {view==='notices'&&<><NotificationCenter ar={ar} notices={notices} mark={readNotice} markAll={()=>readNotice()} feedback={notificationFeedback} follow={followNotice} actionable={canFollowNotice}/>{initial.demo&&<DeliveryPanel ar={ar}/>}</>}
        {view==='bookings'&&<>
          {!user?.verified&&<button className="outline" onClick={()=>navigate('verification')}>{t('Identity verification','التحقق من الهوية')}</button>}
          <button className="outline" onClick={()=>void work(async()=>{await api('/auth/logout','POST',{});setUser(null);setNotices([]);setNoticesReady(false);setFavorites([]);setBookings([]);navigate('home');})}>{t('Sign out','تسجيل الخروج')}</button>
          {!bookings.length&&!loading&&<p className="empty">{t('Your booking requests will appear here.','ستظهر طلبات الحجز هنا.')}</p>}
          {bookings.map(b=><article key={b.id} className="booking-card" data-notice-target={highlightBooking===b.id||undefined}>
            <div><strong>{name(b.property)}</strong><p>{date(b.checkIn)} – {date(b.checkOut)} · {money(b.total,ar)}</p></div>
            <span className="verified static">{ar?statuses[b.status]??b.status:label(b.status)}</span>
            <div className="pills">
              {b.status==='AWAITING_PAYMENT'&&<button className="primary" onClick={()=>{setError('');setCheckout(b);}}>{t('Pay deposit','دفع العربون')}</button>}
              {['PENDING','AWAITING_PAYMENT'].includes(b.status)&&<button className="outline" disabled={loading} onClick={()=>bookingAction(b.id,'cancel')}>{t('Cancel request','إلغاء الطلب')}</button>}
              {['CONFIRMED','CHECKED_IN','CHECKED_OUT','COMPLETED'].includes(b.status)&&<button className="outline" disabled={loading} onClick={()=>void work(async()=>{if(!b.itinerary){await api('/bookings/'+b.id+'/itinerary','PUT',{});await updateBookings();}setItinerary(itinerary===b.id?null:b.id);})}>{t('My Vacation','عطلتي')}</button>}
            </div>
            {b.status==='CONFIRMED'&&<button className="outline" onClick={()=>bookingAction(b.id,'checkin')}>{t('Confirm check-in','تأكيد تسجيل الوصول')}</button>}
            {b.status==='CONFIRMED'&&<button className="outline" onClick={()=>setCancelling(cancelling===b.id?null:b.id)}>{t('Cancel booking','إلغاء الحجز')}</button>}
            {b.payments?.[0]?.refund&&<p>{t('Refund simulated','تمت محاكاة الاسترداد')}: {money(b.payments[0].refund.amount,ar)}</p>}
            {cancelling===b.id&&<form className="stack itinerary" onSubmit={e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason'));void work(async()=>{await api('/bookings/'+b.id+'/cancellation','POST',{reason});setCancelling(null);await updateBookings();});}}>
              <p>{cancellationTerms(b.cancellationPolicy)}</p>
              <label>{t('Cancellation reason','سبب الإلغاء')}<input name="reason" minLength={3} maxLength={300} required/></label>
              <button className="outline" disabled={loading}>{t('Confirm cancellation','تأكيد الإلغاء')}</button>
            </form>}
            {b.status==='COMPLETED'&&!b.review&&!reviewed.includes(b.id)&&<button className="outline" onClick={()=>setReviewing(reviewing===b.id?null:b.id)}>{t('Write a review','كتابة تقييم')}</button>}
            {reviewing===b.id&&<form className="stack itinerary" onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget);void work(async()=>{await api('/bookings/'+b.id+'/review','POST',{stars:Number(values.get('stars')),comment:values.get('comment')});setReviewed(items=>[...items,b.id]);setReviewing(null);});}}>
              <label>{t('Rating','التقييم')}<select name="stars" defaultValue="5">{[5,4,3,2,1].map(n=><option key={n}>{n}</option>)}</select></label>
              <label>{t('Review','التقييم المكتوب')}<textarea name="comment" minLength={5} maxLength={800} required/></label>
              <button className="primary" disabled={loading}>{t('Publish review','نشر التقييم')}</button>
            </form>}
            {itinerary===b.id&&b.itinerary&&<Itinerary booking={b} ar={ar} busy={loading} save={data=>void work(async()=>{await api('/bookings/'+b.id+'/itinerary','PUT',data);await updateBookings();})}/>}
          </article>)}
        </>}
      </section>}
    </main>
    <NoticeToasts ar={ar} toasts={notificationFeedback.toasts} dismiss={notificationFeedback.dismiss} follow={followNotice} actionable={canFollowNotice}/>
    <footer><div className="container footer-inner"><div className="brand"><span className="brand-icon"><Waves size={22}/></span>Mentors<span className="brand-accent">Booking</span></div><p>{t('Demonstration listings and sandbox bookings.','عقارات وعملية حجز تجريبية.')}</p><button className="text-button footer-support" onClick={()=>{setReportedProperty(undefined);requireUser('support');}}>{t('Support','الدعم')}</button><a href={initial.ownerUrl}>{t('List your property','أضف عقارك')}<ArrowRight size={16}/></a></div></footer>
    {selected&&<div className="overlay" onClick={()=>{setSelected(null);setError('');}}><section className="dialog property-dialog" role="dialog" aria-modal="true" aria-label={name(selected)} onClick={e=>e.stopPropagation()}>
      <button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>{setSelected(null);setError('');}}><X/></button>
      <div className="stay-gallery" onTouchStart={e=>{swipeStart.current=e.touches[0]?.clientX??null;}} onTouchEnd={e=>{
        const start=swipeStart.current;
        swipeStart.current=null;
        if(start===null||photos.length<2||!e.changedTouches.length) return;
        const distance=e.changedTouches[0].clientX-start;
        if(Math.abs(distance)>48) movePhoto((ar?distance>0:distance<0)?1:-1);
      }}>
        <img className="detail-photo" src={activePhoto||selected.image} alt={name(selected)}/>
        {photos.length>1&&<div className="gallery-controls">
          <button className="icon border" aria-label={t('Previous photo','الصورة السابقة')} onClick={()=>movePhoto(-1)}>{ar?<ArrowRight/>:<ArrowLeft/>}</button>
          <button className="icon border" aria-label={t('Next photo','الصورة التالية')} onClick={()=>movePhoto(1)}>{ar?<ArrowLeft/>:<ArrowRight/>}</button>
        </div>}
      </div>
      {photos.length>1&&<div className="photo-picker">{photos.map((image,index)=><button className="outline" key={image} aria-pressed={activePhoto===image} onClick={()=>setActivePhoto(image)} aria-label={t('Photo','الصورة')+' '+(index+1)}><img src={image} alt="" loading="lazy"/></button>)}</div>}
      <div className="dialog-body"><div className="eyebrow">{name(selected.compound)}{selected.demo?' · '+t('Demo listing','إقامة تجريبية'):''}</div><h2>{name(selected)}</h2><div className="card-amenities"><span><BedDouble size={17}/>{selected.bedrooms}</span><span><Bath size={17}/>{selected.bathrooms}</span><span><Users size={17}/>{selected.capacity}</span></div><p>{ar?selected.descriptionAr:selected.description}</p>
        {selected.video&&<video className="listing-video" src={selected.video} poster={selected.image} controls playsInline preload="none"/>}
        <button className="text-button" onClick={()=>{setReportedProperty(selected.id);setSelected(null);requireUser('support');}}>{t('Report this property','الإبلاغ عن هذا العقار')}</button>
        <div className="pills">{selected.amenities.map(a=><span key={a}>{ar?({'Beach access':'دخول الشاطئ','Wi-Fi':'واي فاي','Pool':'مسبح','Air conditioning':'تكييف'}[a]??a):a}</span>)}</div>
        <h3>{money(selected.nightly,ar)} <small>/ {t('night','ليلة')}</small></h3>
        <p>{t(`Stay length: ${selected.minNights}–${selected.maxNights} nights`,`مدة الإقامة: ${selected.minNights}–${selected.maxNights} ليلة`)}</p>
        <StayCalendar key={selected.id} id={selected.id} ar={ar} dates={stayDates} onChange={setStayDates} minNights={selected.minNights} maxNights={selected.maxNights}/>
        {validStay&&<p role="status">{checkedRanges===undefined?t('Checking selected dates…','جارٍ التحقق من التواريخ…'):checkedRanges===null?t('Availability could not be checked.','تعذّر التحقق من التوافر.'):checkedRanges.length?
          checkedRanges.some(range=>range.kind==='BLOCKED')?t('Selected dates include owner-blocked nights.','تتضمن التواريخ ليالي أغلقها المالك.'):t('Reserved for selected dates.','محجوز في التواريخ المختارة.'):t('Available for selected dates.','متاح في التواريخ المختارة.')}</p>}
        {!!nextDate&&<button type="button" className="outline" onClick={()=>setStayDates({checkIn:nextDate,checkOut:''})}>{t('Try dates from','جرّب التواريخ بدءًا من')} {nextDate}</button>}
        {error&&!login&&<p role="alert" className="error">{error}</p>}
        <form ref={inquiry} className="booking-form" onSubmit={bookingRequest}>
          <label>{t('Check-in','الوصول')}<input name="checkIn" type="date" value={stayDates.checkIn} onChange={e=>setStayDates(d=>({...d,checkIn:e.target.value}))} required/></label>
          <label>{t('Check-out','المغادرة')}<input name="checkOut" type="date" min={stayDates.checkIn} value={stayDates.checkOut} onChange={e=>setStayDates(d=>({...d,checkOut:e.target.value}))} required/></label>
          <label>{t('Guests','الضيوف')}<input name="guests" type="number" min="1" max={selected.capacity} defaultValue={filters.guests||'2'} required/></label>
          <button className="primary" disabled={loading||!validStay||checkedRanges===undefined||!!checkedRanges?.length}>{t('Request booking','طلب حجز')}</button>
        </form>
        {!!quoted&&<dl className="quote"><div><dt>{nights} {t('nights','ليالٍ')}</dt><dd>{money(quoted,ar)}</dd></div><div><dt>{t('Deposit (20%)','العربون (٢٠٪)')}</dt><dd>{money(Math.floor((quoted*20+50)/100),ar)}</dd></div><div><dt>{t('Balance at check-in','المتبقي عند الوصول')}</dt><dd>{money(quoted-Math.floor((quoted*20+50)/100),ar)}</dd></div></dl>}
        {!!selected.reviews.length&&<div className="reviews"><h3>{t('Guest reviews','تقييمات الضيوف')}</h3>{selected.reviews.map(r=><p key={r.id}><b>{r.name} · {r.stars}/5</b><br/>{r.comment}</p>)}</div>}
      </div></section></div>}
    {login&&<div className="overlay auth-overlay" onClick={()=>{setLogin(false);setNextView(null);setError('');}}><section className="dialog small" aria-modal="true" role="dialog" aria-label={t('Account','الحساب')} onClick={e=>e.stopPropagation()}>
      <button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>{setLogin(false);setNextView(null);setError('');}}><X/></button>
      <div className="dialog-body"><h2>{register?t('Create account','إنشاء حساب'):t('Sign in','تسجيل الدخول')}</h2><form className="stack" onSubmit={authenticate}>
        {register&&<label>{t('Full name','الاسم الكامل')}<input name="name" required maxLength={100}/></label>}
        <label>{t('Email address','البريد الإلكتروني')}<input name="email" type="email" autoComplete="email" defaultValue={register||!initial.demo?'':'customer@mentors.test'} required/></label>
        <label>{t('Password','كلمة المرور')}<input name="password" type={passwordVisible?'text':'password'} autoComplete={register?'new-password':'current-password'} minLength={8} maxLength={128} required onChange={e=>setPassword(e.target.value)} aria-describedby={register?'password-strength':undefined}/></label>
        <button className="text-button" type="button" aria-pressed={passwordVisible} onClick={()=>setPasswordVisible(v=>!v)}>{t('Show password','إظهار كلمة المرور')}</button>
        {register&&<small id="password-strength">{password.length<8?t('Use at least 8 characters','استخدم ٨ أحرف على الأقل'):password.length<12?t('Fair strength. A longer phrase helps.','القوة متوسطة. يُفضّل استخدام عبارة أطول.'):t('Good length','الطول جيد')}</small>}
        {error&&<p role="alert" className="error">{error}</p>}<button className="primary" disabled={loading} aria-busy={loading}>{loading?t('Signing in…','جارٍ تسجيل الدخول…'):register?t('Register and sign in','سجّل وادخل'):t('Sign in','تسجيل الدخول')}</button>
      </form><div className="auth-options"><button className="text-button switch-auth" disabled={loading} onClick={()=>{setRegister(v=>!v);setError('');}}>{register?t('Use an existing account','لدي حساب'):t('Create an account','إنشاء حساب جديد')}</button>
      <a className="text-button" href={initial.ownerUrl}>{t('Hosting account','حساب المضيف')}</a></div></div>
    </section></div>}
    {checkout&&<div className="overlay"><section className="dialog small" role="dialog" aria-modal="true" aria-label={t('Sandbox checkout','الدفع التجريبي')}><button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>{setCheckout(null);setError('');}}><X/></button><div className="dialog-body">
      <h2>{t('Sandbox checkout','الدفع التجريبي')}</h2><p>{name(checkout.property)}</p><p>{t('Deposit due','العربون المستحق')} <strong>{money(checkout.deposit,ar)}</strong></p><p>{t('Balance at check-in','المتبقي عند الوصول')} <strong>{money(checkout.total-checkout.deposit,ar)}</strong></p>
      <p>{cancellationTerms(checkout.cancellationPolicy)}</p>
      {error&&<p role="alert" className="error">{error}</p>}
      {user?.verified?<button className="primary" disabled={loading} onClick={()=>bookingAction(checkout.id,'pay')}>{t('Simulate deposit payment','محاكاة دفع العربون')}</button>:<button className="primary" disabled={loading} onClick={()=>{setCheckout(null);navigate('verification');}}>{t('Submit identity verification','إرسال التحقق من الهوية')}</button>}
    </div></section></div>}
    {showCompare&&<div className="overlay"><section className="dialog" role="dialog" aria-modal="true" aria-label={t('Compare stays','مقارنة الإقامات')}><button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>setShowCompare(false)}><X/></button><div className="dialog-body"><h2>{t('Compare stays','مقارنة الإقامات')}</h2>{compare.map(p=><p className="list-row" key={p.id}><b>{name(p)}</b><span>{money(p.nightly,ar)} · {p.capacity} {t('guests','ضيوف')}</span></p>)}</div></section></div>}
  </>;
}
