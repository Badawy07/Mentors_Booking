'use client';
import { ArrowDown, ArrowUp, CalendarDays, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { date, money, type Booking, type ItineraryItem } from '@mentors/shared/client';

type Props={booking:Booking;ar:boolean;busy:boolean;save:(data:{items?:ItineraryItem[];budget?:number;interests?:string[]})=>void};
export default function Itinerary({booking,ar,busy,save}:Props) {
  const [editing,setEditing]=useState(false),[items,setItems]=useState(booking.itinerary??[]);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const list=editing?items:booking.itinerary??[];
  function move(index:number,direction:number) {
    const target=index+direction;
    if(target<0||target>=items.length)return;
    const updated=items.slice();
    [updated[index],updated[target]]=[updated[target],updated[index]];
    setItems(updated);
  }
  function regenerate(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const budget=Number(data.get('activityBudget'));
    save({budget:budget>0?Math.round(budget*100):undefined,interests:data.getAll('interest').map(String)});
  }
  return <div className="itinerary">
    <h3>{t('Your vacation itinerary','برنامج عطلتك')}</h3>
    <p>{t('Estimated activity total','إجمالي الأنشطة التقديري')} · <b>{money(list.reduce((sum,item)=>sum+(item.price??0),0),ar)}</b></p>
    {list.map((item,index)=><div className="itinerary-item" key={index}>
      <p><CalendarDays size={16}/>{item.day} · {ar&&item.nameAr?item.nameAr:item.name}{item.price?<> · {money(item.price,ar)}</>:null}</p>
      {editing&&<span className="itinerary-actions">
        <button type="button" className="icon" disabled={index===0} aria-label={t('Move earlier','نقل للأعلى')} onClick={()=>move(index,-1)}><ArrowUp size={16}/></button>
        <button type="button" className="icon" disabled={index===items.length-1} aria-label={t('Move later','نقل للأسفل')} onClick={()=>move(index,1)}><ArrowDown size={16}/></button>
        <button type="button" className="icon" aria-label={t('Remove activity','حذف النشاط')} onClick={()=>setItems(prev=>prev.filter((_,i)=>i!==index))}><X size={16}/></button>
      </span>}
    </div>)}
    {editing?<><form className="pills itinerary-form" onSubmit={e=>{
      e.preventDefault();
      const fields=new FormData(e.currentTarget);
      setItems(prev=>[...prev,{day:String(fields.get('day')),name:String(fields.get('name'))}]);
      e.currentTarget.reset();
    }}>
      <label>{t('Date','التاريخ')} <input type="date" name="day" min={date(booking.checkIn)} max={new Date(Date.parse(date(booking.checkOut))-86400000).toISOString().slice(0,10)} required/></label>
      <label>{t('Activity','النشاط')} <input name="name" maxLength={120} required/></label>
      <button className="outline" disabled={items.length>=90}>{t('Add','إضافة')}</button>
    </form><button className="primary" disabled={busy} onClick={()=>{save({items});setEditing(false);}}>{t('Save itinerary','حفظ البرنامج')}</button></>:
      <div className="pills"><button className="outline" onClick={()=>{setItems(list);setEditing(true);}}>{t('Edit itinerary','تعديل البرنامج')}</button>
      <details><summary>{t('Regenerate with preferences','إعادة التوليد حسب التفضيلات')}</summary><form className="stack itinerary-form" onSubmit={regenerate}>
        <label>{t('Activity budget (EGP)','ميزانية الأنشطة (ج.م)')}<input type="number" name="activityBudget" min="1" max="1000000"/></label>
        <div className="pills">{[['restaurant','Food','الطعام'],['activity','Activities','الأنشطة'],['event','Events','الفعاليات']].map(([value,en,arabic])=><label key={value}><input type="checkbox" name="interest" value={value}/> {t(en,arabic)}</label>)}</div>
        <button className="primary" disabled={busy}>{t('Generate itinerary','توليد البرنامج')}</button>
      </form></details></div>}
  </div>;
}
