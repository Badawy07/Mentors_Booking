import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, money, type Destination, type Experience } from './client';

const photographs=['/images/north.webp','/images/sokhna.webp','/images/dine.webp','/images/sail.webp'];
type Kind='destinations'|'compounds'|'experiences';
type RecordData={id:string;name:string;nameAr:string;image?:string;price?:number;kind?:string;destinationId?:string;enabled?:boolean;description?:string;descriptionAr?:string};
export default function PlacesPanel({ar}:{ar:boolean}) {
  const [kind,setKind]=useState<Kind>('destinations'),[editing,setEditing]=useState<RecordData|null>(null),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState('');
  const client=useQueryClient();
  const {data:destinations=[]}=useQuery({queryKey:['/admin/destinations'],queryFn:()=>api<Destination[]>('/admin/destinations')});
  const {data:experiences=[]}=useQuery({queryKey:['/experiences'],queryFn:()=>api<Experience[]>('/experiences'),enabled:kind==='experiences'});
  const rows:RecordData[]=kind==='destinations'?destinations:kind==='compounds'?destinations.flatMap(d=>d.compounds):experiences;
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const options={destinations:t('Destinations','الوجهات'),compounds:t('Compounds','المنتجعات'),experiences:t('Experiences','التجارب')};
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);setFeedback('');
    try {
      const {id,price,...values}=Object.fromEntries(new FormData(e.currentTarget));
      const data=kind==='experiences'?{...values,price:Math.round(Number(price)*100)}:
        kind==='destinations'?{...values,enabled:values.enabled==='on'}:values;
      await api('/admin/'+kind+'/'+id,'PUT',data);
      await client.invalidateQueries();
      setEditing(null);setFeedback(t('Saved','تم الحفظ'));
    } catch(error) {setFeedback(error instanceof Error?error.message:'Update failed');}
    finally{setBusy(false);}
  }
  return <section className="dash-panel">
    <div className="dash-buttons">{(Object.keys(options) as Kind[]).map(key=><button key={key} className={key===kind?'dash-primary':'dash-outline'} onClick={()=>{setKind(key);setEditing(null);setFeedback('');}}>{options[key]}</button>)}
      <button className="dash-outline" onClick={()=>{setEditing({id:'',name:'',nameAr:''});setFeedback('');}}>{t('Add record','إضافة سجل')}</button></div>
    {feedback&&<p role="status">{feedback}</p>}
    {editing&&<form key={editing.id} className="dash-form" onSubmit={save}>
      <label>{t('URL identifier','معرّف الرابط')}<input name="id" pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={editing.id} readOnly={!!editing.id} required/></label>
      <label>{t('Name (English)','الاسم (الإنجليزية)')}<input name="name" defaultValue={editing.name} required/></label>
      <label>{t('Name (Arabic)','الاسم (العربية)')}<input name="nameAr" defaultValue={editing.nameAr} required/></label>
      {kind==='destinations'&&<>
        <label>{t('Description (English)','الوصف (الإنجليزية)')}<textarea name="description" maxLength={600} defaultValue={editing.description}/></label>
        <label>{t('Description (Arabic)','الوصف (العربية)')}<textarea name="descriptionAr" maxLength={600} defaultValue={editing.descriptionAr}/></label>
        <label>{t('Available in the marketplace','متاحة في المنصة')}<input name="enabled" type="checkbox" defaultChecked={editing.enabled??true}/></label>
      </>}
      {kind!=='destinations'&&<label>{t('Destination','الوجهة')}<select name="destinationId" defaultValue={editing.destinationId} required>{destinations.map(d=><option key={d.id} value={d.id}>{ar?d.nameAr:d.name}</option>)}</select></label>}
      {kind==='experiences'&&<>
        <label>{t('Category','الفئة')}<select name="kind" defaultValue={editing.kind}><option value="restaurant">{t('Restaurant','مطعم')}</option><option value="activity">{t('Activity','نشاط')}</option><option value="event">{t('Event','فعالية')}</option></select></label>
        <label>{t('Price (EGP)','السعر (ج.م)')}<input name="price" type="number" min="0" max="1000000" step="0.01" defaultValue={(editing.price??0)/100} required/></label>
      </>}
      {kind!=='compounds'&&<label>{t('Photo','الصورة')}<select name="image" defaultValue={editing.image}>{photographs.map(photo=><option key={photo}>{photo}</option>)}</select></label>}
      <div className="dash-buttons"><button className="dash-primary" disabled={busy}>{t('Save','حفظ')}</button><button className="dash-outline" type="button" onClick={()=>setEditing(null)}>{t('Cancel','إلغاء')}</button></div>
    </form>}
    {rows.map(row=><article className="dash-row" key={row.id}><div><b>{ar?row.nameAr:row.name}</b><p>{row.id}{row.price!==undefined?' · '+money(row.price,ar):''}</p></div><button className="dash-outline" onClick={()=>setEditing(row)}>{t('Edit','تعديل')}</button></article>)}
  </section>;
}
