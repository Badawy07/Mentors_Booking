import { useConfirmation } from './dialog';
import { useEffect, useState, type FormEvent } from 'react';
import { api, apiPath, money } from './client';

export async function uploadPhoto(file:File) {
  if(file.size>5*1024*1024)throw new Error('Photos must be 5 MB or smaller');
  const response=await fetch(apiPath('/media'),{method:'POST',headers:{'Content-Type':file.type},body:file});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return result.url as string;
}
export function uploadVideo(file:File,onProgress:(percent:number)=>void) {
  if(file.size>25*1024*1024||file.type!=='video/mp4')return Promise.reject(new Error('Choose an MP4 video up to 25 MB'));
  return new Promise<string>((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open('POST',apiPath('/media/video'));
    request.responseType='json';
    request.timeout=120_000;
    request.setRequestHeader('Content-Type','video/mp4');
    request.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));};
    request.onload=()=>{
      if(request.status>=200&&request.status<300&&typeof request.response?.url==='string')resolve(request.response.url);
      else reject(new Error(request.response?.error??'Video upload failed'));
    };
    request.onerror=request.ontimeout=()=>reject(new Error('Video upload interrupted'));
    request.send(file);
  });
}
function encode(file:File) {
  if(file.size>5*1024*1024)throw new Error('Documents must be 5 MB or smaller');
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('Could not read the image'));
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}
type Review={userId:string;legalName:string;status:string;note?:string;user?:{role:string}};

function DocumentInput({name,label}:{name:string;label:string}) {
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    if(!file)return;
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <label>{label}
    <input type="file" name={name} accept="image/jpeg,image/png,image/webp" required onChange={event=>{
      setPreview('');
      const selected=event.target.files?.[0];
      setFile(selected&&['image/jpeg','image/png','image/webp'].includes(selected.type)&&selected.size<=5*1024*1024?selected:null);
    }}/>
    {preview&&<img src={preview} alt={label} style={{maxWidth:'100%',maxHeight:160,objectFit:'contain',objectPosition:'start'}}/>}
  </label>;
}
type HostApplication={userId:string;status:string;note?:string;user?:{name:string;email:string}};
export function HostApplicationPanel({ar,admin,verified,onVerify,onApproved,refreshKey}:{
  ar:boolean;admin?:boolean;verified?:boolean;onVerify?:()=>void;onApproved?:()=>void;refreshKey?:string;
}){
  const [items,setItems]=useState<HostApplication[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const {confirm,confirmation}=useConfirmation(ar);
  const states:Record<string,string>={PENDING:t('Pending review','قيد المراجعة'),APPROVED:t('Hosting approved','تمت الموافقة على الاستضافة'),REJECTED:t('Rejected','مرفوض'),RESUBMISSION_REQUIRED:t('Resubmission required','مطلوب إعادة التقديم')};
  async function load(){
    if(admin)setItems(await api<HostApplication[]>('/verification/host/reviews'));
    else{
      const item=await api<HostApplication|null>('/verification/host/me');
      setItems(item?[item]:[]);
      if(item?.status==='APPROVED')onApproved?.();
    }
  }
  useEffect(()=>{void load().catch(e=>setError(e.message));},[admin,refreshKey]);
  async function submit(event:FormEvent<HTMLFormElement>,item?:HostApplication){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    const action=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    if(item&&!await confirm(t('Submit the hosting decision?','هل تريد إرسال قرار الاستضافة؟')))return;
    setBusy(true);setError('');
    try{
      if(item)await api('/verification/host/reviews/'+item.userId,'POST',{status:action?.value,note:values.get('note')||undefined});
      else await api('/verification/host/me','POST',{authorization:await encode(values.get('authorization') as File)});
      await load();
    }catch(e){setError(e instanceof Error?e.message:t('Request failed','تعذّر إتمام الطلب'));}
    finally{setBusy(false);}
  }
  const current=items?.[0];
  return <section className="dash-panel">
    {confirmation}
    {error&&<p role="alert" className="dash-error error">{error}</p>}
    {!items&&!error&&<p role="status">{t('Loading hosting application…','جارٍ تحميل طلب الاستضافة…')}</p>}
    {admin&&items?.length===0&&<p>{t('No host applications yet.','لا توجد طلبات استضافة بعد.')}</p>}
    {admin&&items?.map(item=><article className="dash-panel" key={item.userId}>
      <h3>{item.user?.name}</h3><p>{item.user?.email}</p><p>{states[item.status]}</p>{item.note&&<p>{item.note}</p>}
      {item.status==='PENDING'&&<form className="dash-form" onSubmit={e=>void submit(e,item)}>
        <a className="dash-outline" href={apiPath('/verification/host/reviews/'+item.userId+'/authorization')} target="_blank" rel="noreferrer">{t('View rental authorization','عرض إثبات حق التأجير')}</a>
        <label>{t('Review note','ملاحظة المراجعة')}<input name="note" maxLength={300}/></label>
        <div className="dash-buttons">
          <button className="dash-primary" value="APPROVED" disabled={busy}>{t('Approve hosting','اعتماد الاستضافة')}</button>
          <button className="dash-outline" value="REJECTED" disabled={busy}>{t('Reject','رفض')}</button>
          <button className="dash-outline" value="RESUBMISSION_REQUIRED" disabled={busy}>{t('Request resubmission','طلب إعادة التقديم')}</button>
        </div>
      </form>}
    </article>)}
    {!admin&&current&&<><p role="status">{states[current.status]}</p>{current.note&&<p>{current.note}</p>}</>}
    {!admin&&items&&(!current||['REJECTED','RESUBMISSION_REQUIRED'].includes(current.status))&&(
      verified?<form className="stack" onSubmit={e=>void submit(e)}>
        <DocumentInput name="authorization" label={t('Proof of rental authorization','إثبات حق التأجير')}/>
        <button className="primary" disabled={busy}>{t('Submit host application','إرسال طلب الاستضافة')}</button>
      </form>:<button className="outline" onClick={onVerify}>{t('Complete identity verification','أكمل التحقق من الهوية')}</button>
    )}
  </section>;
}

export function IdentityPanel({admin=false,owner=false,ar,onApproved}:{admin?:boolean;owner?:boolean;ar:boolean;onApproved?:()=>void}) {
  const [review,setReview]=useState<Review|null>(null),[reviews,setReviews]=useState<Review[]>([]);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
  const [draftSaved,setDraftSaved]=useState(false);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const {confirm,confirmation}=useConfirmation(ar);
  useEffect(()=>{
    const load=admin?api<Review[]>('/verification/reviews').then(setReviews):api<Review|null>('/verification/me').then(item=>{setReview(item);if(item?.status==='APPROVED')onApproved?.();});
    load.then(()=>setReady(true)).catch(e=>setError(e.message));
    // Initial load for the current panel role.
  },[admin]);
  async function submit(e:FormEvent<HTMLFormElement>,item?:Review) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const decision=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    if(item&&!await confirm(t('Submit this identity review decision?','هل تريد إرسال قرار مراجعة الهوية؟')))return;
    setDraftSaved(false);
    setBusy(true);setError('');
    try{
      if(item){
        await api('/verification/reviews/'+item.userId,'POST',{status:decision?.value,note:data.get('note')});
        setReviews(await api<Review[]>('/verification/reviews'));
      }else{
        const identity=data.get('identity') as File,authorization=data.get('authorization') as File|null;
        setReview(await api<Review>('/verification/me','POST',{legalName:data.get('legalName'),identity:await encode(identity),authorization:authorization?await encode(authorization):undefined}));
      }
    }catch(e){setError(e instanceof Error?e.message:'Request failed');}
    finally{setBusy(false);}
  }
  async function saveDraft(form:HTMLFormElement|null) {
    if(!form||busy)return;
    const name=form.elements.namedItem('legalName');
    if(!(name instanceof HTMLInputElement)||!name.reportValidity())return;
    setBusy(true);setError('');setDraftSaved(false);
    try{
      setReview(await api<Review>('/verification/me/draft','PUT',{legalName:name.value}));
      setDraftSaved(true);
    }catch(e){setError(e instanceof Error?e.message:t('Could not save draft','تعذّر حفظ المسودة'));}
    finally{setBusy(false);}
  }
  const states:Record<string,string>={DRAFT:t('Draft','مسودة'),PENDING:t('Pending review','قيد المراجعة'),APPROVED:t('Approved','معتمد'),REJECTED:t('Rejected','مرفوض'),RESUBMISSION_REQUIRED:t('Resubmission required','مطلوب إعادة التقديم')};
  return <section className="dash-panel">
    {confirmation}
    {error&&<p role="alert" className="error dash-error">{error}</p>}
    {admin&&ready&&reviews.length===0&&<p>{t('No submissions to review.','لا توجد طلبات للمراجعة.')}</p>}
    {admin&&reviews.map(item=><article className="dash-panel" key={item.userId}>
      <h3>{item.legalName}</h3><p>{states[item.status]}</p>{item.note&&<p>{item.note}</p>}
      {item.status==='PENDING'&&<>
        <div className="pills"><a className="outline dash-outline" href={apiPath('/verification/reviews/'+item.userId+'/identity')} target="_blank" rel="noreferrer">{t('View ID','عرض الهوية')}</a>
        {item.user?.role==='OWNER'&&<a className="outline dash-outline" href={apiPath('/verification/reviews/'+item.userId+'/authorization')} target="_blank" rel="noreferrer">{t('View rental authorization','عرض إثبات حق التأجير')}</a>}</div>
        <form className="stack dash-form" onSubmit={e=>void submit(e,item)}>
          <label>{t('Review note','ملاحظة المراجعة')}<input name="note" maxLength={300}/></label>
          <div className="dash-buttons">
            <button className="primary dash-primary" disabled={busy} value="APPROVED">{t('Approve','اعتماد')}</button>
            <button className="outline dash-outline" disabled={busy} value="REJECTED">{t('Reject','رفض')}</button>
            <button className="outline dash-outline" disabled={busy} value="RESUBMISSION_REQUIRED">{t('Request resubmission','طلب إعادة التقديم')}</button>
          </div>
        </form>
      </>}
    </article>)}
    {!admin&&review&&<p><strong>{states[review.status]}</strong>{review.note&&<> · {review.note}</>}</p>}
    {!admin&&ready&&(!review||['DRAFT','REJECTED','RESUBMISSION_REQUIRED'].includes(review.status))&&<form className="stack dash-form" onSubmit={e=>void submit(e)}>
      <p>{t('Use fictional documents in the development environment.','استخدم مستندات وهمية في بيئة التطوير.')}</p>
      <label>{t('Legal name','الاسم القانوني')}<input name="legalName" minLength={3} maxLength={120} defaultValue={review?.legalName} required/></label>
      <DocumentInput name="identity" label={t('Identity image','صورة الهوية')}/>
      {owner&&<DocumentInput name="authorization" label={t('Proof of rental authorization','إثبات حق التأجير')}/>}
      {owner&&(!review||review.status==='DRAFT')&&<button className="outline dash-outline" type="button" disabled={busy} onClick={e=>void saveDraft(e.currentTarget.form)}>{t('Save application draft','حفظ مسودة الطلب')}</button>}
      {draftSaved&&<p role="status">{t('Name saved. Attach documents when you’re ready to submit.','تم حفظ الاسم. أرفق المستندات عندما تكون مستعدًا للإرسال.')}</p>}
      <button className="primary dash-primary" disabled={busy}>{t('Submit for identity review','إرسال للتحقق من الهوية')}</button>
    </form>}
  </section>;
}

export function PayoutPanel({admin,ar}:{admin:boolean;ar:boolean}) {
  type Payout={id:string;amount:number;state:string;property:{name:string;nameAr:string}};
  const [rows,setRows]=useState<Payout[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const refresh=()=>api<Payout[]>('/payouts').then(setRows);
  useEffect(()=>{refresh().catch(e=>setError(e.message));},[]);
  async function simulate(id:string){
    setBusy(true);setError('');
    try{await api('/payouts/'+id+'/simulate','POST',{});await refresh();}
    catch(e){setError(e instanceof Error?e.message:'Request failed');}
    finally{setBusy(false);}
  }
  return <section className="dash-panel"><h2>{ar?'دفعات الملاك التجريبية':'Sandbox owner payouts'}</h2>
    {error&&<p role="alert" className="dash-error">{error}</p>}
    {!rows.length&&<p>{ar?'تظهر الدفعات بعد تأكيد وصول الضيف.':'Payouts appear after the guest confirms check-in.'}</p>}
    {rows.map(row=><article className="dash-row" key={row.id}><strong>{ar?row.property.nameAr:row.property.name}</strong><span>{money(row.amount,ar)}</span>
      <span>{row.state==='SIMULATED'?(ar?'تمت المحاكاة':'Simulated'):(ar?'مؤهل':'Eligible')}</span>
      {admin&&row.state==='ELIGIBLE'&&<button className="dash-primary" disabled={busy} onClick={()=>void simulate(row.id)}>{ar?'محاكاة الدفعة':'Simulate payout'}</button>}
    </article>)}
  </section>;
}

export function DeliveryPanel({ar}:{ar:boolean}) {
  type Delivery={notificationId:string;channel:string;notification:{message:string;messageAr:string}};
  const [rows,setRows]=useState<Delivery[]>([]),[error,setError]=useState('');
  const refresh=()=>api<Delivery[]>('/development/deliveries').then(setRows).catch(e=>setError(e.message));
  useEffect(()=>{void refresh();},[]);
  return <section className="dash-panel">
    <h3>{ar?'رسائل التطوير':'Development deliveries'}</h3>
    <button className="outline dash-outline" onClick={()=>void refresh()}>{ar?'تحديث':'Refresh'}</button>
    {error&&<p role="alert">{error}</p>}
    {rows.map(row=><p key={row.notificationId+row.channel}><strong>{row.channel.toUpperCase()}</strong> · {ar?row.notification.messageAr:row.notification.message}</p>)}
  </section>;
}
