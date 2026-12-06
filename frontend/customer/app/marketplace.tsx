'use client';
import { ArrowDownRight, ArrowLeft, ArrowRight, Bell, CalendarDays, Compass, Globe2, Heart, MapPin, Search, ShieldCheck, SlidersHorizontal, Star, Users, Waves, X, BedDouble, Bath, Menu, CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import Itinerary from './itinerary';
import { DeliveryPanel, IdentityPanel } from '@mentors/shared/operations';
import SupportPanel from '@mentors/shared/support-panel';
import { api,date,label,money,types,type Booking,type Destination,type Experience,type Notice,type Property,type User } from '@mentors/shared/client';

type Filters={destination:string;compound:string;checkIn:string;checkOut:string;guests:string;budget:string;totalBudget:string;bedrooms:string;bathrooms:string;verified:string;strict:string;type:string;sort:string};
const defaults:Filters={destination:'',compound:'',checkIn:'',checkOut:'',guests:'',budget:'',totalBudget:'',bedrooms:'',bathrooms:'',verified:'',strict:'',type:'',sort:'recent'};
type Initial={demo:boolean;ownerUrl:string;destinations:Destination[];properties:Property[];experiences:Experience[]};
type View='home'|'results'|'saved'|'bookings'|'notices'|'support'|'verification';
const stayTypes:Record<string,string>={Chalet:'شاليه',Villa:'فيلا',Apartment:'شقة',Duplex:'دوبلكس',Penthouse:'بنتهاوس',Studio:'استوديو','Beach house':'بيت شاطئي'};
const statuses:Record<string,string>={PENDING:'قيد المراجعة',AWAITING_PAYMENT:'بانتظار الدفع',CONFIRMED:'مؤكد',CANCELLED:'ملغى',EXPIRED:'منتهي',REJECTED:'مرفوض',CHECKED_IN:'تم الوصول',CHECKED_OUT:'تمت المغادرة',COMPLETED:'مكتمل'};
export default function Marketplace({initial}:{initial:Initial}) {
  const [ar,setAr]=useState(false),[view,setView]=useState<View>('home');
  const [filters,setFilters]=useState(defaults),[results,setResults]=useState(initial.properties);
  const [alternatives,setAlternatives]=useState<Property[]>([]),[favorites,setFavorites]=useState<Property[]>([]);
  const [activePhoto,setActivePhoto]=useState('');
  const [selected,setSelected]=useState<Property|null>(null),[user,setUser]=useState<User|null>(null);
  const [login,setLogin]=useState(false),[register,setRegister]=useState(false),[nextView,setNextView]=useState<View|null>(null);
  const [notices,setNotices]=useState<Notice[]>([]),[bookings,setBookings]=useState<Booking[]>([]);
  const [checkout,setCheckout]=useState<Booking|null>(null),[itinerary,setItinerary]=useState<string|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(false),[mobileNav,setMobileNav]=useState(false),[moreFilters,setMoreFilters]=useState(false);
  const [experienceKind,setExperienceKind]=useState('event'),[experienceLocation,setExperienceLocation]=useState('');
  const [compare,setCompare]=useState<Property[]>([]),[showCompare,setShowCompare]=useState(false);
  const [requestKey,setRequestKey]=useState('');
  const [stayDates,setStayDates]=useState({checkIn:'',checkOut:''});
  const [reviewing,setReviewing]=useState<string|null>(null);
  const [reviewed,setReviewed]=useState<string[]>([]);
  const [cancelling,setCancelling]=useState<string|null>(null);
  const inquiry=useRef<HTMLFormElement>(null);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const name=(item:{name:string;nameAr?:string})=>ar&&item.nameAr?item.nameAr:item.name;
  const nights=Math.round((Date.parse(stayDates.checkOut)-Date.parse(stayDates.checkIn))/86400000);
  const quoted=selected&&nights>0&&nights<=30 ? selected.nightly*nights:0;
  function cancellationTerms(policy:string) {
    const limits=policy==='FLEXIBLE'?[3,1]:policy==='STRICT'?[30,14]:[14,7];
    return t(`Demo policy: full deposit refund at least ${limits[0]} days before check-in, half at least ${limits[1]} days before, and no refund after that.`,
      `السياسة التجريبية: استرداد كامل للعربون قبل ${limits[0]} أيام على الأقل، ونصفه قبل ${limits[1]} أيام على الأقل، ولا استرداد بعد ذلك.`);
  }
  const unread=notices.filter(n=>!n.readAt).length;
  const activeDestination=initial.destinations.find(d=>d.id===filters.destination);
  const displayedExperiences=initial.experiences.filter(e=>e.kind===experienceKind&&(!experienceLocation||e.destinationId===experienceLocation)).slice(0,3);
  useEffect(()=>{setAr(localStorage.getItem('mentors-language')==='ar');api<User|null>('/auth/me').then(setUser).catch(()=>{});},[]);
  useEffect(()=>{document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';},[ar]);
  useEffect(()=>{
    if(!user) return;
    if(user.role==='CUSTOMER') api<Property[]>('/favorites').then(setFavorites).catch(()=>{});
    const refresh=()=>api<Notice[]>('/notifications').then(setNotices).catch(()=>{});
    void refresh();
    const socket=io({transports:['polling']});
    socket.on('notifications:changed',refresh);
    return ()=>{socket.disconnect();};
  },[user]);
  useEffect(()=>{
    if(!selected&&!login&&!checkout&&!showCompare) return;
    function escape(event:KeyboardEvent) {if(event.key==='Escape'){setSelected(null);setLogin(false);setCheckout(null);setShowCompare(false);setError('');}}
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[selected,login,checkout,showCompare]);

  async function work(task:()=>Promise<void>) {
    setLoading(true);setError('');
    try{await task();}catch(e){setError(e instanceof Error?e.message:'Request failed');}
    finally{setLoading(false);}
  }
  function navigate(next:View) {setView(next);setError('');setMobileNav(false);window.scrollTo({top:0,behavior:'instant'});}
  function requireUser(next:View) {
    if(!user){setNextView(next);setLogin(true);return;}
    navigate(next);
    if(next==='bookings') void work(async()=>setBookings(await api<Booking[]>('/bookings')));
  }
  function jump(id:string) {
    setMobileNav(false);
    if(view!=='home'){navigate('home');setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth'}),100);}
    else document.getElementById(id)?.scrollIntoView({behavior:'smooth'});
  }
  async function search(next:Filters) {
    setFilters(next);navigate('results');setMoreFilters(false);setResults([]);setAlternatives([]);
    await work(async()=>{
      const params=new URLSearchParams(Object.entries(next).filter(([,v])=>v));
      const data=await api<{properties:Property[];alternatives:Property[]}>('/properties?'+params);
      setResults(data.properties);setAlternatives(data.alternatives);
    });
  }
  function setFilter<K extends keyof Filters>(key:K,value:Filters[K]) {
    setFilters(previous=>({...previous,[key]:value,...(key==='destination'?{compound:''}:{})}));
  }
  function openStay(property:Property) {
    setError('');setSelected(property);setActivePhoto(property.image);setRequestKey(crypto.randomUUID());
    setStayDates({checkIn:filters.checkIn,checkOut:filters.checkOut});
    void api<Property>('/properties/'+property.id).then(result=>setSelected(current=>current?.id===result.id?result:current)).catch(()=>{});
  }
  function toggleFavorite(property:Property) {
    if(!user){setLogin(true);return;}
    const saved=!favorites.some(p=>p.id===property.id);
    void work(async()=>{
      await api('/favorites/'+property.id,'PUT',{saved});
      setFavorites(current=>saved?[...current,property]:current.filter(p=>p.id!==property.id));
    });
  }
  function authenticate(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    void work(async()=>{
      if(register) await api('/auth/register','POST',{name:values.name,email:values.email,password:values.password,role:'CUSTOMER'});
      const account=await api<User>('/auth/login','POST',{email:values.email,password:values.password});
      if(account.role!=='CUSTOMER'){await api('/auth/logout','POST',{});throw new Error('Use the dashboard for this account.');}
      setUser(account);setLogin(false);
      if(nextView){navigate(nextView);if(nextView==='bookings')setBookings(await api<Booking[]>('/bookings'));setNextView(null);}
    });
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
      <label><Users/><span>{t('Guests','الضيوف')}<select value={filters.guests} onChange={e=>setFilter('guests',e.target.value)}><option value="">{t('Add guests','عدد الضيوف')}</option>{[1,2,3,4,5,6,7,8,10,12,16].map(i=><option key={i}>{i}</option>)}</select></span></label>
      <button className="icon border filters" type="button" title={t('Filters','الفلاتر')} aria-label={t('Filters','الفلاتر')} onClick={()=>setMoreFilters(v=>!v)}><SlidersHorizontal size={19}/></button>
      <button className="primary search-btn"><Search size={19}/>{t('Search','بحث')}</button>
      {moreFilters&&<div className="extra-filters">
        <label>{t('Nightly budget (EGP)','ميزانية الليلة (ج.م)')}<input type="number" min="1" max="1000000" value={filters.budget} onChange={e=>setFilter('budget',e.target.value)}/></label>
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
      </div>}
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
        </div>
      </article>;
    })}</div>;
  }
  return <>
    <header><div className="container navbar">
      <button className="text-button brand" onClick={()=>navigate('home')}><span className="brand-icon"><Waves size={23}/></span><span>Mentors<span className="brand-accent">Booking</span></span></button>
      <nav aria-label={t('Main navigation','التنقل الرئيسي')} className={mobileNav?'expanded':''}>
        <button className={view==='home'||view==='results'?'current':''} onClick={()=>void search(defaults)}>{t('Explore','استكشف')}</button>
        <button onClick={()=>jump('destinations')}>{t('Destinations','الوجهات')}</button>
        <button onClick={()=>jump('experiences')}>{t('Experiences','التجارب')}</button>
        <button onClick={()=>void search({...defaults,budget:'3500',sort:'low'})}>{t('Offers','العروض')}</button>
      </nav>
      <div className="nav-actions">
        <button className="icon menu" aria-label={t('Menu','القائمة')} onClick={()=>setMobileNav(v=>!v)}><Menu size={21}/></button>
        <button className="icon" aria-label={t('Favorites','المفضلة')} onClick={()=>requireUser('saved')}><Heart size={20}/></button>
        <button className="icon bell" aria-label={t('Notifications','الإشعارات')} onClick={()=>requireUser('notices')}><Bell size={19}/>{unread>0&&<i/>}</button>
        <button className="language" onClick={()=>{localStorage.setItem('mentors-language',ar?'en':'ar');setAr(!ar);}}><Globe2 size={17}/>{ar?'EN':'العربية'}</button>
        <button className="signin" onClick={()=>user?requireUser('bookings'):setLogin(true)}>{user?t('My bookings','حجوزاتي'):t('Sign in','تسجيل الدخول')}</button>
      </div>
    </div></header>
    <main>
      {view==='home'&&<>
        <section className="hero">
          <div className="container hero-copy">
            <div className="hero-eyebrow"><span/>{t('THE EGYPTIAN COAST AWAITS','ساحل مصر بانتظارك')}</div>
            <h1>{t('Your coast.','ساحلك.')}<br/><em>{t('Your escape.','ملاذك.')}</em></h1>
            <p>{t('Discover handpicked stays and unforgettable experiences along Egypt’s most beautiful shores.','اكتشف إقامات مختارة وتجارب لا تُنسى على أجمل شواطئ مصر.')}</p>
          </div>
          <div className="container search-anchor">{searchForm()}</div>
        </section>
        <div className="trust-band"><div className="container trust">
          <span><ShieldCheck size={20}/>{t('Verified properties','عقارات موثّقة')}</span><span><MapPin size={20}/>{t('Handpicked destinations','وجهات مختارة')}</span><span><CheckCircle2 size={20}/>{t('Secure booking','حجز آمن')}</span><span><Waves size={20}/>{t('Made for Egypt','صُمم لمصر')}</span>
        </div></div>
        <section className="container section" id="destinations">
          <div className="section-heading"><div><div className="eyebrow">{t('FIND YOUR COAST','اختر ساحلك')}</div><h2>{t('Popular destinations','وجهات رائجة')}</h2><p>{t('Two coastlines, a world of ways to get away.','ساحلان وطرق لا حصر لها لقضاء عطلتك.')}</p></div><button className="outline" onClick={()=>void search(defaults)}>{t('Explore stays','استكشف الإقامات')}<ArrowRight size={17}/></button></div>
          <div className="destination-grid">{initial.destinations.map(d=><button className="destination-card" key={d.id} style={{backgroundImage:'linear-gradient(0deg,#071f33b8,transparent 75%), url('+d.image+')'}} onClick={()=>void search({...defaults,destination:d.id})}><span><strong>{name(d)}</strong><small>{d.compounds.length} {t('compounds','منتجعات')}</small></span><span className="circle"><ArrowDownRight size={22}/></span></button>)}</div>
        </section>
        <section className="container section featured" id="stays">
          <div className="section-heading"><div><div className="eyebrow">{t('STAY SOMEWHERE SPECIAL','إقامة مميزة')}</div><h2>{t('Handpicked stays','إقامات مختارة')}</h2><p>{t('From poolside villas to breezy beach chalets.','من الفيلات بجانب المسبح إلى الشاليهات الشاطئية.')}</p></div><button className="outline" onClick={()=>void search(defaults)}>{t('View all stays','كل الإقامات')}<ArrowRight size={17}/></button></div>
          {cards([...initial.properties].sort((a,b)=>b.reviews.length-a.reviews.length).slice(0,3))}
          {!initial.properties.length&&<p className="empty">{t('Stays are unavailable right now. Try refreshing the page.','الإقامات غير متاحة الآن. جرّب تحديث الصفحة.')}</p>}
        </section>
        <section className="experience-section" id="experiences"><div className="container section">
          <div className="section-heading"><div><div className="eyebrow">{t('BEYOND YOUR STAY','أبعد من إقامتك')}</div><h2>{t('Make it a trip to remember','اجعلها رحلة لا تُنسى')}</h2></div><select aria-label={t('Experience destination','وجهة التجربة')} value={experienceLocation} onChange={e=>setExperienceLocation(e.target.value)}><option value="">{t('Both destinations','كل الوجهات')}</option>{initial.destinations.map(d=><option key={d.id} value={d.id}>{name(d)}</option>)}</select></div>
          <div className="pills">{[['event','Events','فعاليات'],['restaurant','Food & drink','مطاعم ومقاهٍ'],['activity','Activities','أنشطة']].map(([key,en,arabic])=><button key={key} className={key===experienceKind?'active':''} onClick={()=>setExperienceKind(key)}>{t(en,arabic)}</button>)}</div>
          <div className="stay-grid">{displayedExperiences.map(e=><article className="stay-card" key={e.id}><div className="stay-image"><img src={e.image} alt="" loading="lazy"/></div><div className="card-content"><strong>{name(e)}</strong><p>{money(e.price,ar)}</p></div></article>)}</div>
        </div></section>
      </>}
      {view!=='home'&&<section className="container section subpage">
        <button className="back text-button" onClick={()=>navigate('home')}><ArrowLeft size={17}/>{t('Back to home','العودة للرئيسية')}</button>
        <h1>{view==='results'?t('Find your coastal stay','ابحث عن إقامتك'):view==='saved'?t('Saved stays','الإقامات المحفوظة'):view==='bookings'?t('My bookings','حجوزاتي'):view==='verification'?t('Identity verification','التحقق من الهوية'):view==='support'?t('Support tickets','طلبات الدعم'):t('Notifications','الإشعارات')}</h1>
        {error&&!selected&&!login&&!checkout&&<p role="alert" className="error">{error}</p>}
        {view==='results'&&<>{searchForm()}<div className="section-heading"><p>{loading?t('Searching…','جارٍ البحث…'):`${results.length} ${t('stays found','إقامة')}`}</p>{compare.length>0&&<button className="outline" onClick={()=>setShowCompare(true)}>{t('Compare stays','مقارنة الإقامات')} ({compare.length})</button>}</div>{cards(results,true)}
          {!loading&&!results.length&&!error&&<p className="empty">{t('No stays match your filters. Try a different date or budget.','لا توجد إقامات مطابقة. جرّب تواريخ أو ميزانية مختلفة.')}</p>}
          {!!alternatives.length&&<><h2>{t('Just above your budget','أعلى قليلًا من ميزانيتك')}</h2>{cards(alternatives,true)}</>}
        </>}
        {view==='verification'&&<IdentityPanel ar={ar} onApproved={()=>void api<User>('/auth/me').then(setUser)}/>}
        {view==='support'&&<SupportPanel admin={false} ar={ar}/>}
        {view==='saved'&&(favorites.length?cards(favorites):<p className="empty">{t('Save a stay to find it here later.','احفظ إقامة للعثور عليها هنا لاحقًا.')}</p>)}
        {view==='notices'&&<>{initial.demo&&<DeliveryPanel ar={ar}/>}<button className="outline" onClick={()=>void work(async()=>{await api('/notifications/read','POST',{});setNotices(await api<Notice[]>('/notifications'));})}>{t('Mark all as read','تحديد الكل كمقروء')}</button>{notices.length?notices.map(n=><p className="list-row" key={n.id}>{ar?n.messageAr:n.message}{!n.readAt&&<span>•</span>}</p>):<p className="empty">{t('No notifications yet.','لا توجد إشعارات بعد.')}</p>}</>}
        {view==='bookings'&&<>
          {!user?.verified&&<button className="outline" onClick={()=>navigate('verification')}>{t('Identity verification','التحقق من الهوية')}</button>}
          <button className="outline" onClick={()=>void work(async()=>{await api('/auth/logout','POST',{});setUser(null);setNotices([]);setFavorites([]);setBookings([]);navigate('home');})}>{t('Sign out','تسجيل الخروج')}</button>
          {!bookings.length&&!loading&&<p className="empty">{t('Your booking requests will appear here.','ستظهر طلبات الحجز هنا.')}</p>}
          {bookings.map(b=><article key={b.id} className="booking-card">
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
    <footer><div className="container footer-inner"><div className="brand"><span className="brand-icon"><Waves size={22}/></span>Mentors<span className="brand-accent">Booking</span></div><p>{t('Demonstration listings and sandbox bookings.','عقارات وعملية حجز تجريبية.')}</p><button className="text-button footer-support" onClick={()=>requireUser('support')}>{t('Support','الدعم')}</button><a href={initial.ownerUrl}>{t('List your property','أضف عقارك')}<ArrowRight size={16}/></a></div></footer>
    {selected&&<div className="overlay" onClick={()=>{setSelected(null);setError('');}}><section className="dialog property-dialog" role="dialog" aria-modal="true" aria-label={name(selected)} onClick={e=>e.stopPropagation()}>
      <button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>{setSelected(null);setError('');}}><X/></button><img className="detail-photo" src={activePhoto||selected.image} alt={name(selected)}/>
      {!!selected.gallery?.length&&<div className="photo-picker">{[selected.image,...selected.gallery].map((image,index)=><button className="outline" key={image+index} aria-pressed={activePhoto===image} onClick={()=>setActivePhoto(image)} aria-label={t('Photo','الصورة')+' '+(index+1)}><img src={image} alt=""/></button>)}</div>}
      <div className="dialog-body"><div className="eyebrow">{name(selected.compound)}{selected.demo?' · '+t('Demo listing','إقامة تجريبية'):''}</div><h2>{name(selected)}</h2><div className="card-amenities"><span><BedDouble size={17}/>{selected.bedrooms}</span><span><Bath size={17}/>{selected.bathrooms}</span><span><Users size={17}/>{selected.capacity}</span></div><p>{ar?selected.descriptionAr:selected.description}</p>
        <div className="pills">{selected.amenities.map(a=><span key={a}>{ar?({'Beach access':'دخول الشاطئ','Wi-Fi':'واي فاي','Pool':'مسبح','Air conditioning':'تكييف'}[a]??a):a}</span>)}</div>
        <h3>{money(selected.nightly,ar)} <small>/ {t('night','ليلة')}</small></h3>
        {error&&!login&&<p role="alert" className="error">{error}</p>}
        <form ref={inquiry} className="booking-form" onSubmit={bookingRequest}>
          <label>{t('Check-in','الوصول')}<input name="checkIn" type="date" value={stayDates.checkIn} onChange={e=>setStayDates(d=>({...d,checkIn:e.target.value}))} required/></label>
          <label>{t('Check-out','المغادرة')}<input name="checkOut" type="date" min={stayDates.checkIn} value={stayDates.checkOut} onChange={e=>setStayDates(d=>({...d,checkOut:e.target.value}))} required/></label>
          <label>{t('Guests','الضيوف')}<input name="guests" type="number" min="1" max={selected.capacity} defaultValue={filters.guests||'2'} required/></label>
          <button className="primary" disabled={loading}>{t('Request booking','طلب حجز')}</button>
        </form>
        {!!quoted&&<dl className="quote"><div><dt>{nights} {t('nights','ليالٍ')}</dt><dd>{money(quoted,ar)}</dd></div><div><dt>{t('Deposit (20%)','العربون (٢٠٪)')}</dt><dd>{money(Math.floor((quoted*20+50)/100),ar)}</dd></div><div><dt>{t('Balance at check-in','المتبقي عند الوصول')}</dt><dd>{money(quoted-Math.floor((quoted*20+50)/100),ar)}</dd></div></dl>}
        {!!selected.reviews.length&&<div className="reviews"><h3>{t('Guest reviews','تقييمات الضيوف')}</h3>{selected.reviews.map(r=><p key={r.id}><b>{r.name} · {r.stars}/5</b><br/>{r.comment}</p>)}</div>}
      </div></section></div>}
    {login&&<div className="overlay auth-overlay" onClick={()=>{setLogin(false);setNextView(null);setError('');}}><section className="dialog small" aria-modal="true" role="dialog" aria-label={t('Account','الحساب')} onClick={e=>e.stopPropagation()}>
      <button className="close icon" aria-label={t('Close','إغلاق')} onClick={()=>{setLogin(false);setNextView(null);setError('');}}><X/></button>
      <div className="dialog-body"><h2>{register?t('Create account','إنشاء حساب'):t('Sign in','تسجيل الدخول')}</h2><form className="stack" onSubmit={authenticate}>
        {register&&<label>{t('Full name','الاسم الكامل')}<input name="name" required maxLength={100}/></label>}
        <label>{t('Email address','البريد الإلكتروني')}<input name="email" type="email" autoComplete="email" defaultValue={register||!initial.demo?'':'customer@mentors.test'} required/></label>
        <label>{t('Password','كلمة المرور')}<input name="password" type="password" autoComplete={register?'new-password':'current-password'} minLength={12} required/></label>
        {error&&<p role="alert" className="error">{error}</p>}<button className="primary" disabled={loading}>{register?t('Register and sign in','سجّل وادخل'):t('Sign in','تسجيل الدخول')}</button>
      </form><button className="text-button switch-auth" onClick={()=>{setRegister(v=>!v);setError('');}}>{register?t('Use an existing account','لدي حساب'):t('Create an account','إنشاء حساب جديد')}</button></div>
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
