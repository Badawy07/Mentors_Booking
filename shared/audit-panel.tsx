import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

type Entry={id:string;actorId:string;action:string;resourceId:string;reason:string|null;createdAt:string;details?:Record<string,unknown>|null};

export default function AuditPanel({ar}:{ar:boolean}){
  const [resource,setResource]=useState('');
  const [history,setHistory]=useState<string[]>([]);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const cursor=history.at(-1);
  const params=new URLSearchParams();
  if(resource)params.set('resourceId',resource);
  if(cursor)params.set('before',cursor);
  const {data,error,isPending,refetch}=useQuery({
    queryKey:['/admin/audit',params.toString()],
    queryFn:({signal})=>api<{entries:Entry[];next:string|null}>('/admin/audit?'+params,'GET',undefined,signal)
  });
  const time=new Intl.DateTimeFormat(ar?'ar-EG':'en-EG',{dateStyle:'medium',timeStyle:'short'});
  return <section className="dash-panel">
    <form className="dash-form" onSubmit={event=>{
      event.preventDefault();
      setResource(String(new FormData(event.currentTarget).get('resource')??'').trim());
      setHistory([]);
    }}>
      <label>{t('Resource ID','معرّف المورد')}<input name="resource" maxLength={120}/></label>
      <button className="dash-outline">{t('Filter audit records','تصفية سجل التدقيق')}</button>
    </form>
    {isPending&&<p role="status">{t('Loading audit records…','جارٍ تحميل سجل التدقيق…')}</p>}
    {error&&<><p role="alert">{error.message}</p><button className="dash-outline" onClick={()=>void refetch()}>{t('Retry','إعادة المحاولة')}</button></>}
    {data?.entries.length===0&&<p className="dash-empty">{t('No audit records match this filter.','لا توجد سجلات مطابقة.')}</p>}
    {data?.entries.map(entry=><article className="dash-row" key={entry.id}>
      <div><b>{entry.action}</b><p>{t('Resource','المورد')} <bdi>{entry.resourceId}</bdi> · {t('Administrator','المشرف')} <bdi>{entry.actorId}</bdi></p>{entry.reason&&<p>{entry.reason}</p>}
        {entry.details&&<details><summary>{t('Change details','تفاصيل التغيير')}</summary><dl>{Object.entries(entry.details).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{Array.isArray(value)?value.join(', '):String(value??'—')}</dd></div>)}</dl></details>}
      </div>
      <time dateTime={entry.createdAt}>{time.format(new Date(entry.createdAt))}</time>
    </article>)}
    <div className="dash-buttons">
      {history.length>0&&<button className="dash-outline" onClick={()=>setHistory(previous=>previous.slice(0,-1))}>{t('Previous','السابق')}</button>}
      {data?.next&&<button className="dash-outline" onClick={()=>setHistory(previous=>[...previous,data.next!])}>{t('Next','التالي')}</button>}
    </div>
  </section>;
}
