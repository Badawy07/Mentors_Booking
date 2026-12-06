import { useEffect, useState, type FormEvent } from 'react';
import { api, date } from './client';

type Ticket={id:string;subject:string;description:string;resolution:string|null;resolvedAt:string|null;createdAt:string};
export default function SupportPanel({admin,ar}:{admin:boolean;ar:boolean}) {
  const [tickets,setTickets]=useState<Ticket[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>{api<Ticket[]>('/support').then(setTickets).catch(e=>setError(e.message));},[]);
  async function submit(e:FormEvent<HTMLFormElement>,id?:string) {
    e.preventDefault();
    const form=e.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    setBusy(true);setError('');
    try{
      await api(id?'/support/'+id+'/resolve':'/support','POST',values);
      setTickets(await api<Ticket[]>('/support'));
      form.reset();
    }catch(e){setError(e instanceof Error?e.message:'Could not update the ticket');}
    finally{setBusy(false);}
  }
  return <section className="support-panel">
    {error&&<p role="alert" className="dash-error error">{error}</p>}
    {!admin&&<form className="dash-form stack" onSubmit={e=>void submit(e)}>
      <label>{t('Subject','الموضوع')}<input name="subject" minLength={3} maxLength={100} required/></label>
      <label>{t('How can we help?','كيف يمكننا مساعدتك؟')}<textarea name="description" minLength={10} maxLength={2000} required/></label>
      <button className="dash-primary primary" disabled={busy}>{t('Send ticket','إرسال طلب الدعم')}</button>
    </form>}
    {tickets.length===0&&<p className="empty dash-empty">{t('No support tickets yet.','لا توجد طلبات دعم بعد.')}</p>}
    {tickets.map(ticket=><article className="booking-card dash-panel" key={ticket.id}>
      <div><h3>{ticket.subject}</h3><p>{date(ticket.createdAt)} · {ticket.resolvedAt?t('Resolved','تم الحل'):t('Open','مفتوح')}</p><p>{ticket.description}</p>{ticket.resolution&&<p><b>{t('Support response','رد الدعم')}</b> {ticket.resolution}</p>}</div>
      {admin&&!ticket.resolvedAt&&<form className="dash-form stack" onSubmit={e=>void submit(e,ticket.id)}>
        <label>{t('Resolution','الحل')}<textarea name="resolution" minLength={3} maxLength={2000} required/></label>
        <button className="dash-primary primary" disabled={busy}>{t('Resolve ticket','حل الطلب')}</button>
      </form>}
    </article>)}
  </section>;
}
