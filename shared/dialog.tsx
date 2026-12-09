import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function AppDialog({title,close,children,drawer=false,ar=false}:{
  title:string;close:()=>void;children:ReactNode;drawer?:boolean;ar?:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const heading=useId();
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    return ()=>element?.close();
  },[]);
  function dismiss() {
    dialog.current?.close();
    close();
  }
  return <dialog ref={dialog} className={drawer?'app-dialog details-drawer':'app-dialog'} aria-labelledby={heading}
    onCancel={event=>{event.preventDefault();dismiss();}}>
    <div className="app-dialog-heading">
      <h2 id={heading}>{title}</h2>
      <button className="notice-button" type="button" onClick={dismiss}>{ar?'إغلاق':'Close'}</button>
    </div>
    {children}
  </dialog>;
}

export function useConfirmation(ar:boolean) {
  const pending=useRef<((accepted:boolean)=>void)|null>(null);
  const [message,setMessage]=useState('');
  function finish(accepted:boolean) {
    pending.current?.(accepted);
    pending.current=null;
    setMessage('');
  }
  useEffect(()=>()=>{pending.current?.(false);pending.current=null;},[]);
  function confirm(question:string) {
    if(pending.current)return Promise.resolve(false);
    return new Promise<boolean>(resolve=>{pending.current=resolve;setMessage(question);});
  }
  const confirmation=message&&<AppDialog title={message} ar={ar} close={()=>finish(false)}>
    <div className="notice-actions">
      <button className="notice-button" type="button" onClick={()=>finish(false)}>{ar?'إلغاء':'Cancel'}</button>
      <button className="notice-button" type="button" onClick={()=>finish(true)}>{ar?'تأكيد':'Confirm'}</button>
    </div>
  </AppDialog>;
  return {confirm,confirmation};
}
