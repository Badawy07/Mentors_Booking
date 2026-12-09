import { useEffect, useId, useRef, useState } from 'react';
import type { Notice } from './client';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

const soundKey='mentors-notification-sound';
const lastSoundKey='mentors-last-notification-sound';
const categories:Record<string,[string,string]>={
  BOOKING:['Booking','حجز'],PAYMENT:['Payment','دفع'],PROPERTY:['Property','عقار'],IDENTITY:['Identity review','مراجعة الهوية'],SUPPORT:['Support','الدعم'],INFO:['Update','تحديث'],
  SUCCESS:['Success','نجاح'],ERROR:['Error','خطأ'],WARNING:['Warning','تنبيه'],HOST:['Hosting','الاستضافة'],REVIEW:['Guest review','تقييم ضيف']
};
const icons={SUCCESS:CircleCheck,ERROR:CircleAlert,WARNING:TriangleAlert,INFO:Info};
const visibleLimit=3;

export function useNoticeFeedback(notices:Notice[],ready:boolean,userId?:string) {
  const [toasts,setToasts]=useState<Notice[]>([]);
  const [sound,setSound]=useState(false);
  const [unlocked,setUnlocked]=useState(false);
  const seen=useRef<Set<string>|null>(null);
  const audio=useRef<AudioContext|null>(null);
  const clip=useRef<Promise<AudioBuffer>|null>(null);
  useEffect(()=>{
    setSound(localStorage.getItem(soundKey)==='on');
    const sync=(event:StorageEvent)=>{if(event.key===soundKey)setSound(event.newValue==='on');};
    window.addEventListener('storage',sync);
    return ()=>{
      window.removeEventListener('storage',sync);
      void audio.current?.close().catch(()=>{});
      audio.current=null;clip.current=null;
    };
  },[]);
  useEffect(()=>{
    seen.current=null;setToasts([]);
  },[userId]);
  function dismiss(id:string) {
    setToasts(items=>items.filter(item=>item.id!==id));
  }
  function enqueue(incoming:Notice[]) {
    setToasts(items=>{
      const ids=new Set(items.map(item=>item.id));
      return [...items,...incoming.filter(item=>{
        if(ids.has(item.id))return false;
        ids.add(item.id);
        return true;
      })];
    });
  }
  function notify(category:keyof typeof icons,message:string,messageAr=message) {
    const id='local:'+category+':'+message;
    enqueue([{id,category,message,messageAr,readAt:null,bookingId:null,propertyId:null,createdAt:new Date().toISOString()}]);
  }
  async function play(context:AudioContext) {
    const buffer=await clip.current;
    if(!buffer||context.state!=='running')return;
    const source=context.createBufferSource();
    source.buffer=buffer;source.connect(context.destination);source.start();
  }
  async function unlockSound(preview=false) {
    if(!window.AudioContext)return;
    try {
      const context=audio.current??new AudioContext();
      audio.current=context;
      await context.resume();
      if(context.state!=='running')return;
      clip.current??=fetch('/notification.wav').then(response=>{
        if(!response.ok)throw Error('Notification audio unavailable');
        return response.arrayBuffer();
      }).then(buffer=>context.decodeAudioData(buffer));
      await clip.current;
      setUnlocked(true);
      if(preview)await play(context);
    } catch { clip.current=null;setUnlocked(false); }
  }
  const testSound=()=>unlockSound(true);
  useEffect(()=>{
    if(!sound||unlocked)return;
    const unlock=()=>void unlockSound();
    window.addEventListener('click',unlock,{once:true});
    window.addEventListener('keydown',unlock,{once:true});
    return ()=>{window.removeEventListener('click',unlock);window.removeEventListener('keydown',unlock);};
  },[sound,unlocked]);
  function toggleSound() {
    const enabled=!sound;
    localStorage.setItem(soundKey,enabled?'on':'off');
    setSound(enabled);
    if(enabled)void unlockSound();
  }
  useEffect(()=>{
    if(!userId||!ready)return;
    const current=new Set(notices.map(notice=>notice.id));
    const previous=seen.current;
    seen.current=previous?new Set([...previous,...current]):current;
    if(!previous)return;
    const incoming=notices.filter(notice=>!notice.readAt&&!previous.has(notice.id));
    if(!incoming.length)return;
    enqueue(incoming);
    const relevant=incoming[0];
    const context=audio.current;
    if(!sound||context?.state!=='running')return;
    const chime=async()=>{
      if(localStorage.getItem(soundKey)!=='on'||localStorage.getItem(lastSoundKey)===relevant.id)return;
      localStorage.setItem(lastSoundKey,relevant.id);
      return play(context);
    };
    void (navigator.locks?navigator.locks.request(lastSoundKey,chime):chime()).catch(()=>{});
  },[notices,ready,userId,sound]);
  return {toasts,dismiss,notify,sound,unlocked,toggleSound,testSound};
}

type NoticeAction={follow:(notice:Notice)=>void;actionable?:(notice:Notice)=>boolean};
export const hasNoticeAction=(notice:Notice)=>!!(notice.bookingId||notice.propertyId||['IDENTITY','SUPPORT','HOST'].includes(notice.category));

function Toast({notice,ar,dismiss,open}:{notice:Notice;ar:boolean;dismiss:()=>void;open?:()=>void}) {
  const [leaving,setLeaving]=useState(false);
  const description=useId();
  const variant=Object.hasOwn(icons,notice.category)?notice.category as keyof typeof icons:'INFO';
  const Icon=icons[variant];
  const message=ar?notice.messageAr:notice.message;
  function exit() {
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)dismiss();
    else setLeaving(true);
  }
  return <article className="notice-toast" tabIndex={open?undefined:0} data-variant={variant} data-leaving={leaving||undefined}
    onAnimationEnd={event=>{if(event.target===event.currentTarget&&event.animationName==='notice-exit')dismiss();}}>
    <span className="notice-status-icon"><Icon size={17} aria-hidden="true"/></span>
    <div className="notice-toast-content">
      <strong>{(categories[notice.category]??categories.INFO)[ar?1:0]}</strong>
      <p id={description}>{message}</p>
      {open&&<button type="button" className="notice-toast-action" aria-describedby={description} disabled={leaving}
        onClick={()=>{open();exit();}}>{ar?'عرض التفاصيل':'View details'}</button>}
    </div>
    <div className="notice-progress" aria-hidden="true" onAnimationEnd={exit}/>
  </article>;
}

export function NoticeToasts({ar,toasts,dismiss,follow,actionable=hasNoticeAction}:{ar:boolean;toasts:Notice[];dismiss:(id:string)=>void}&Partial<NoticeAction>) {
  return <div className="notice-toasts" dir={ar?'rtl':'ltr'} aria-live="polite" aria-relevant="additions">
    {toasts.slice(0,visibleLimit).map(notice=><Toast key={notice.id} notice={notice} ar={ar}
      dismiss={()=>dismiss(notice.id)} open={follow&&actionable(notice)?()=>follow(notice):undefined}/>)}
  </div>;
}

export function NotificationCenter({ar,notices,mark,markAll,follow,feedback,actionable=hasNoticeAction}:{
  ar:boolean;notices:Notice[];mark:(id:string)=>void;markAll:()=>void;
  feedback:ReturnType<typeof useNoticeFeedback>;
}&NoticeAction) {
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const time=new Intl.DateTimeFormat(ar?'ar-EG':'en-EG',{dateStyle:'medium',timeStyle:'short'});
  return <div className="notice-center">
    <div className="notice-actions">
      <button type="button" className="notice-button" disabled={!notices.some(notice=>!notice.readAt)} onClick={markAll}>{t('Mark all as read','تحديد الكل كمقروء')}</button>
      <button type="button" className="notice-button" aria-pressed={feedback.sound} onClick={feedback.toggleSound}>{t('Notification sound','صوت الإشعارات')}</button>
      <button type="button" className="notice-button" onClick={()=>void feedback.testSound()}>{feedback.sound&&!feedback.unlocked?t('Enable audio for this tab','تفعيل الصوت في هذه الصفحة'):t('Test sound','اختبار الصوت')}</button>
    </div>
    {notices.length===0&&<p>{t('No notifications yet.','لا توجد إشعارات بعد.')}</p>}
    {notices.map(notice=><article className="notice-row" key={notice.id}>
      <div><strong>{(categories[notice.category]??categories.INFO)[ar?1:0]}</strong> · <time dateTime={notice.createdAt}>{time.format(new Date(notice.createdAt))}</time></div>
      <p>{ar?notice.messageAr:notice.message}</p>
      <div className="notice-actions">
        {!notice.readAt&&<button type="button" className="notice-button" onClick={()=>mark(notice.id)}>{t('Mark as read','تحديد كمقروء')}</button>}
        {actionable(notice)&&<button type="button" className="notice-button" onClick={()=>follow(notice)}>{t('View details','عرض التفاصيل')}</button>}
      </div>
    </article>)}
  </div>;
}
