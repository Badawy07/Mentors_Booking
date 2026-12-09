'use client';

import { useEffect, useState } from 'react';
import { api, type AvailabilityRange } from '@mentors/shared/client';

type StayDates={checkIn:string;checkOut:string};
const dayMs=86400000;
const iso=(day:Date)=>day.toISOString().slice(0,10);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

export default function StayCalendar({id,ar,dates,onChange,minNights,maxNights}:{id:string;ar:boolean;dates:StayDates;onChange:(dates:StayDates)=>void;minNights:number;maxNights:number}) {
  const [start,setStart]=useState(()=>dates.checkIn>=today()?dates.checkIn:today());
  const [ranges,setRanges]=useState<AvailabilityRange[]|null>(null);
  const [failed,setFailed]=useState(false);
  const [open,setOpen]=useState(false);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const days=Array.from({length:28},(_,index)=>new Date(Date.parse(start)+index*dayMs));
  const end=iso(new Date(Date.parse(start)+28*dayMs));
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setRanges(null);setFailed(false);
    const query=new URLSearchParams({checkIn:start,checkOut:end});
    api<AvailabilityRange[]>('/properties/'+id+'/availability?'+query,'GET',undefined,controller.signal)
      .then(result=>{if(!controller.signal.aborted)setRanges(result);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[id,start,end,open]);
  const display=new Intl.DateTimeFormat(ar?'ar-EG':'en-EG',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
  const move=(days:number)=>{
    if(dates.checkIn&&!dates.checkOut) onChange({checkIn:'',checkOut:''});
    setStart(iso(new Date(Math.max(Date.parse(today()),Date.parse(start)+days*dayMs))));
  };
  return <details className="stay-calendar" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{t('Check available dates','عرض التواريخ المتاحة')}</summary>
    <div className="calendar-navigation">
      <button className="outline" type="button" disabled={start<=today()} onClick={()=>move(-28)}>{t('Previous dates','التواريخ السابقة')}</button>
      <button className="outline" type="button" onClick={()=>move(28)}>{t('Next dates','التواريخ التالية')}</button>
    </div>
    {failed?<p role="alert">{t('Availability could not be loaded.','تعذّر تحميل التوافر.')}</p>:!ranges?<p role="status">{t('Checking availability…','جارٍ التحقق من التوافر…')}</p>:
      <><p>{t('Available · Reserved · Owner-blocked','متاح · محجوز · مغلق بواسطة المالك')}</p>
      <div className="stay-calendar-grid">{days.map(day=>{
        const value=iso(day);
        const unavailable=ranges.find(range=>range.checkIn.slice(0,10)<=value&&value<range.checkOut.slice(0,10));
        const checkingOut=!!dates.checkIn&&!dates.checkOut&&value>dates.checkIn;
        const conflicts=checkingOut&&ranges.some(range=>range.checkIn.slice(0,10)<value&&dates.checkIn<range.checkOut.slice(0,10));
        const nights=(Date.parse(value)-Date.parse(dates.checkIn))/dayMs;
        const disabled=checkingOut?conflicts||nights<minNights||nights>maxNights:!!unavailable;
        return <button key={value} className="outline" type="button" disabled={disabled} data-availability={unavailable?.kind??'AVAILABLE'}
          aria-pressed={value===dates.checkIn||value===dates.checkOut}
          onClick={()=>onChange(checkingOut?{...dates,checkOut:value}:{checkIn:value,checkOut:''})}>
          {display.format(day)}<small>{checkingOut&&!disabled?t('Checkout','مغادرة'):unavailable?.kind==='BLOCKED'?t('Owner-blocked','مغلق بواسطة المالك'):unavailable?t('Reserved','محجوز'):disabled?t('Unavailable','غير متاح'):t('Available','متاح')}</small>
        </button>;
      })}</div></>}
  </details>;
}
