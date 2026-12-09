import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api,date,label,type Property } from './client';

const dayMs=86400000;
type Range={checkIn:string;checkOut:string};
type Inventory={blackouts:Range[];bookings:(Range&{id:string;status:string})[]};
const cairoToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const shift=(day:string,days:number)=>new Date(Date.parse(day)+days*dayMs).toISOString().slice(0,10);
const contains=(range:Range,day:string)=>date(range.checkIn)<=day&&day<date(range.checkOut);

export default function InventoryCalendar({ar,listings,openBooking}:{ar:boolean;listings:Property[];openBooking:(id:string)=>void}){
  const [selected,setSelected]=useState('');
  const [start,setStart]=useState(cairoToday);
  const id=listings.find(property=>property.id===selected)?.id??listings[0]?.id;
  const span=new URLSearchParams({checkIn:start,checkOut:shift(start,14)});
  const {data,error,isPending}=useQuery({
    queryKey:['inventory',id,start],enabled:!!id,
    queryFn:({signal})=>api<Inventory>('/inventory/'+id+'?'+span,'GET',undefined,signal)
  });
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const days=Array.from({length:14},(_,index)=>shift(start,index));
  const formatter=new Intl.DateTimeFormat(ar?'ar-EG':'en-EG',{day:'numeric',month:'short',timeZone:'UTC'});
  return <section className="dash-panel">
    <h2>{t('Night-by-night availability','التوافر حسب الليلة')}</h2>
    {!id?<p>{t('No properties to show.','لا توجد عقارات لعرضها.')}</p>:<>
      <label className="dash-filter">{t('Calendar property','عقار التقويم')}<select value={id} onChange={event=>setSelected(event.target.value)}>{listings.map(property=><option key={property.id} value={property.id}>{ar?property.nameAr:property.name}</option>)}</select></label>
      <div className="dash-buttons">
        <button className="dash-outline" onClick={()=>setStart(shift(start,-14))}>{t('Previous dates','التواريخ السابقة')}</button>
        <button className="dash-outline" onClick={()=>setStart(shift(start,14))}>{t('Next dates','التواريخ التالية')}</button>
      </div>
      {error?<p role="alert">{error.message}</p>:isPending?<p role="status">{t('Loading availability…','جارٍ تحميل التوافر…')}</p>:data&&<div className="inventory-days">
        {days.map(day=>{
          const booking=data.bookings.find(range=>contains(range,day));
          const blocked=data.blackouts.some(range=>contains(range,day));
          const description=blocked?t('Owner-blocked','مغلق بواسطة المالك'):booking?
            ({AWAITING_PAYMENT:t('Payment hold','حجز مؤقت'),CHECKED_IN:t('Current stay','إقامة حالية'),CHECKED_OUT:t('Checked out','تمت المغادرة'),COMPLETED:t('Completed stay','إقامة مكتملة'),CONFIRMED:t('Reserved','محجوز')}[booking.status]??label(booking.status)):
            day<cairoToday()?t('Past date','تاريخ سابق'):t('Available','متاح');
          const content=<><time dateTime={day}>{formatter.format(new Date(day))}</time><small>{description}</small></>;
          return booking?<button className="dash-outline" key={day} onClick={()=>openBooking(booking.id)}>{content}</button>:<div key={day}>{content}</div>;
        })}
      </div>}
    </>}
  </section>;
}
