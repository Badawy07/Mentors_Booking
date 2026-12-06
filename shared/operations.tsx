import { useEffect, useState, type FormEvent } from 'react';
import { api, money } from './client';

export async function uploadPhoto(file:File) {
  if(file.size>5*1024*1024)throw new Error('Photos must be 5 MB or smaller');
  const response=await fetch('/api/media',{method:'POST',headers:{'Content-Type':file.type},body:file});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return result.url as string;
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

export function IdentityPanel({admin=false,owner=false,ar,onApproved}:{admin?:boolean;owner?:boolean;ar:boolean;onApproved?:()=>void}) {
  const [review,setReview]=useState<Review|null>(null),[reviews,setReviews]=useState<Review[]>([]);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>{
    const load=admin?api<Review[]>('/verification/reviews').then(setReviews):api<Review|null>('/verification/me').then(item=>{setReview(item);if(item?.status==='APPROVED')onApproved?.();});
    load.then(()=>setReady(true)).catch(e=>setError(e.message));
    // Initial load for the current panel role.
  },[admin]);
  async function submit(e:FormEvent<HTMLFormElement>,item?:Review) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const decision=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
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
  const states:Record<string,string>={PENDING:t('Pending review','قيد المراجعة'),APPROVED:t('Approved','معتمد'),REJECTED:t('Rejected','مرفوض'),RESUBMISSION_REQUIRED:t('Resubmission required','مطلوب إعادة التقديم')};
  return <section className="dash-panel">
    {error&&<p role="alert" className="error dash-error">{error}</p>}
    {admin&&ready&&reviews.length===0&&<p>{t('No submissions to review.','لا توجد طلبات للمراجعة.')}</p>}
    {admin&&reviews.map(item=><article className="dash-panel" key={item.userId}>
      <h3>{item.legalName}</h3><p>{states[item.status]}</p>{item.note&&<p>{item.note}</p>}
      {item.status==='PENDING'&&<>
        <div className="pills"><a className="outline dash-outline" href={'/api/verification/reviews/'+item.userId+'/identity'} target="_blank" rel="noreferrer">{t('View ID','عرض الهوية')}</a>
        {item.user?.role==='OWNER'&&<a className="outline dash-outline" href={'/api/verification/reviews/'+item.userId+'/authorization'} target="_blank" rel="noreferrer">{t('View rental authorization','عرض إثبات حق التأجير')}</a>}</div>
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
    {!admin&&ready&&(!review||['REJECTED','RESUBMISSION_REQUIRED'].includes(review.status))&&<form className="stack dash-form" onSubmit={e=>void submit(e)}>
      <p>{t('Use fictional documents in the development environment.','استخدم مستندات وهمية في بيئة التطوير.')}</p>
      <label>{t('Legal name','الاسم القانوني')}<input name="legalName" minLength={3} maxLength={120} required/></label>
      <label>{t('Identity image','صورة الهوية')}<input type="file" name="identity" accept="image/jpeg,image/png,image/webp" required/></label>
      {owner&&<label>{t('Proof of rental authorization','إثبات حق التأجير')}<input type="file" name="authorization" accept="image/jpeg,image/png,image/webp" required/></label>}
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
