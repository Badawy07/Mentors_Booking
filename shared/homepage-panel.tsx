import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, apiPath, type Destination, type HomePromotion, type HomeSection, type HomepageContent, type Property } from './client';

const images=['hero','north','sokhna','stay-1','stay-2','stay-3'].map(name=>'/images/'+name+'.webp');
const defaultOrder:HomeSection[]=['promotions','destinations','stays','experiences'];
const kinds=['BANNER','OFFER','EVENT','ANNOUNCEMENT','FAQ','CONTACT','TERMS','PRIVACY','HOSTING'];
const emptyPromotion:HomePromotion={kind:'BANNER',title:'',titleAr:'',body:'',bodyAr:''};

export default function HomepagePanel({ar}:{ar:boolean}) {
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const {data,error,isPending,refetch}=useQuery({queryKey:['/homepage'],queryFn:()=>api<HomepageContent|null>('/homepage')});
  const {data:properties=[]}=useQuery({queryKey:['/admin/properties'],queryFn:()=>api<Property[]>('/admin/properties')});
  const {data:destinations=[]}=useQuery({queryKey:['/admin/destinations'],queryFn:()=>api<Destination[]>('/admin/destinations')});
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [failure,setFailure]=useState('');
  const pending=useRef(false);
  const [hero,setHero]=useState(images[0]),[background,setBackground]=useState('');
  const [promotions,setPromotions]=useState<HomePromotion[]>([]);
  const [order,setOrder]=useState<HomeSection[]>(defaultOrder);
  const [featuredProperties,setFeaturedProperties]=useState<string[]>([]);
  const [featuredDestinations,setFeaturedDestinations]=useState<string[]>([]);
  const [uploading,setUploading]=useState(false);
  useEffect(()=>{
    if(data===undefined)return;
    setHero(data?.image??images[0]);setBackground(data?.sections?.backgroundImage??'');
    setPromotions(data?.sections?.promotions??[]);setOrder(data?.sections?.order??defaultOrder);
    setFeaturedProperties(data?.sections?.featuredProperties??[]);setFeaturedDestinations(data?.sections?.featuredDestinations??[]);
  },[data]);
  async function upload(file:File,target:'hero'|'background'){
    if(uploading)return;
    setUploading(true);setFailure('');
    try{
      if(file.size>5*1024*1024)throw Error(t('Use an image up to 5 MB.','استخدم صورة بحجم لا يزيد عن ٥ ميغابايت.'));
      const response=await fetch(apiPath('/media/homepage'),{method:'POST',headers:{'Content-Type':file.type},body:file});
      const result=await response.json();
      if(!response.ok)throw Error(result.error??'Upload failed');
      (target==='hero'?setHero:setBackground)(result.url);
    }catch(e){setFailure(e instanceof Error?e.message:'Upload failed');}
    finally{setUploading(false);}
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(pending.current||uploading)return;
    pending.current=true;setSaving(true);setFeedback('');setFailure('');
    try {
      const form=new FormData(event.currentTarget);
      const values=Object.fromEntries(form);
      await api('/admin/homepage','PUT',{...values,image:hero,sections:{
        backgroundImage:background||undefined,featuredProperties,featuredDestinations,order,promotions
      }});
      await refetch();
      setFeedback(t('Homepage updated','تم تحديث الصفحة الرئيسية'));
    } catch(e) {
      setFailure(e instanceof Error?e.message:t('Update failed','تعذّر التحديث'));
    } finally {
      pending.current=false;setSaving(false);
    }
  }
  if(isPending)return <p role="status">{t('Loading homepage…','جارٍ تحميل الصفحة الرئيسية…')}</p>;
  if(error)return <section className="dash-panel"><p role="alert">{error.message}</p><button className="dash-outline" onClick={()=>void refetch()}>{t('Retry','إعادة المحاولة')}</button></section>;
  return <section className="dash-panel"><form className="dash-form" onSubmit={save}>
    <label>{t('Headline (English)','العنوان (الإنجليزية)')}<input name="headline" defaultValue={data?.headline} required maxLength={120}/></label>
    <label>{t('Headline (Arabic)','العنوان (العربية)')}<input name="headlineAr" defaultValue={data?.headlineAr} required maxLength={120}/></label>
    <label>{t('Description (English)','الوصف (الإنجليزية)')}<textarea name="description" defaultValue={data?.description} required maxLength={600}/></label>
    <label>{t('Description (Arabic)','الوصف (العربية)')}<textarea name="descriptionAr" defaultValue={data?.descriptionAr} required maxLength={600}/></label>
    {([['hero',hero,setHero],['background',background,setBackground]] as const).map(([target,value,setValue])=><fieldset key={target}>
      <legend>{target==='hero'?t('Hero image','صورة الواجهة'):t('Marketplace background','خلفية المنصة')}</legend>
      <label>{t('Image','الصورة')}<select value={value} onChange={event=>setValue(event.target.value)}>
        {target==='background'&&<option value="">{t('Default coastal background','الخلفية الساحلية الافتراضية')}</option>}
        {[...new Set([...images,...(value?[value]:[])])].map(image=><option key={image}>{image}</option>)}
      </select></label>
      <label>{t('Upload image','رفع صورة')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading||saving} onChange={event=>{
        const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void upload(file,target);
      }}/></label>
      {value&&<img className="homepage-preview" src={value.startsWith('/api/')?apiPath(value.slice(4)):value} alt={t('Selected image preview','معاينة الصورة المختارة')}/>}
    </fieldset>)}
    <label>{t('Featured properties','العقارات المميزة')}<select multiple value={featuredProperties} onChange={event=>setFeaturedProperties(Array.from(event.target.selectedOptions,option=>option.value))}>{properties.filter(property=>property.status==='PUBLISHED').map(property=><option key={property.id} value={property.id}>{ar?property.nameAr:property.name}</option>)}</select></label>
    <label>{t('Featured destinations','الوجهات المميزة')}<select multiple value={featuredDestinations} onChange={event=>setFeaturedDestinations(Array.from(event.target.selectedOptions,option=>option.value))}>{destinations.filter(destination=>destination.enabled).map(destination=><option key={destination.id} value={destination.id}>{ar?destination.nameAr:destination.name}</option>)}</select></label>
    <fieldset><legend>{t('Section visibility and order','ظهور الأقسام وترتيبها')}</legend>
      {[...order,...defaultOrder.filter(section=>!order.includes(section))].map(section=>{
        const index=order.indexOf(section);
        return <div className="dash-buttons" key={section}>
          <button type="button" className="dash-outline" aria-pressed={index>=0} onClick={()=>setOrder(current=>index>=0?current.filter(item=>item!==section):[...current,section])}>{section}</button>
          {index>0&&<button type="button" className="dash-plain" onClick={()=>setOrder(current=>{
            const next=[...current];[next[index-1],next[index]]=[next[index],next[index-1]];return next;
          })}>{t('Move earlier','نقل للأمام')}</button>}
        </div>;
      })}
    </fieldset>
    <fieldset><legend>{t('Promotions and public information','العروض والمعلومات العامة')}</legend>
      {promotions.map((entry,index)=><div className="dash-form" key={index}>
        <label>{t('Type','النوع')}<select value={entry.kind} onChange={event=>setPromotions(current=>current.map((item,position)=>position===index?{...item,kind:event.target.value}:item))}>{kinds.map(kind=><option key={kind}>{kind}</option>)}</select></label>
        {(['title','titleAr','body','bodyAr'] as const).map(field=><label key={field}>{({title:t('Title (English)','العنوان (الإنجليزية)'),titleAr:t('Title (Arabic)','العنوان (العربية)'),body:t('Text (English)','النص (الإنجليزية)'),bodyAr:t('Text (Arabic)','النص (العربية)')})[field]}
          <textarea required minLength={2} maxLength={field.startsWith('title')?120:1200} value={entry[field]} onChange={event=>setPromotions(current=>current.map((item,position)=>position===index?{...item,[field]:event.target.value}:item))}/>
        </label>)}
        <button type="button" className="dash-outline" onClick={()=>setPromotions(current=>current.filter((_,position)=>position!==index))}>{t('Remove content','إزالة المحتوى')}</button>
      </div>)}
      <button type="button" className="dash-outline" disabled={promotions.length>=12} onClick={()=>setPromotions(current=>[...current,{...emptyPromotion}])}>{t('Add content','إضافة محتوى')}</button>
    </fieldset>
    {feedback&&<p role="status">{feedback}</p>}{failure&&<p role="alert">{failure}</p>}
    <button className="dash-primary" disabled={saving||uploading} aria-busy={saving||uploading}>{saving?t('Saving…','جارٍ الحفظ…'):uploading?t('Uploading…','جارٍ الرفع…'):t('Publish homepage','نشر الصفحة الرئيسية')}</button>
  </form></section>;
}
