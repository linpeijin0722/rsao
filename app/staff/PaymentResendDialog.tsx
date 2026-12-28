'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import styles from './payment-resend.module.css';
export default function PaymentResendDialog({booking,busy,onChoose,onClose}:{booking:any;busy:boolean;onChoose:(mode:'original'|'renew12')=>Promise<void>;onClose:()=>void}){
 const [sending,setSending]=useState(false),[openedAt]=useState(Date.now),id=useId(),dialog=useRef<HTMLDivElement>(null),title=useRef<HTMLHeadingElement>(null),locked=useRef(false),callbacks=useRef({busy,onClose});callbacks.current={busy:busy||sending,onClose};
 useEffect(()=>{const focus=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;document.body.style.overflow='hidden';title.current?.focus();function keys(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(!callbacks.current.busy)callbacks.current.onClose();}if(e.key==='Tab'){const list=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled)')||[]),first=list[0],last=list[list.length-1];if(!first){e.preventDefault();return;}if(!dialog.current?.contains(document.activeElement)||(!e.shiftKey&&document.activeElement===last)){e.preventDefault();first.focus()}else if(e.shiftKey&&(document.activeElement===first||document.activeElement===title.current)){e.preventDefault();last.focus()}}}window.addEventListener('keydown',keys,true);return()=>{window.removeEventListener('keydown',keys,true);document.body.style.overflow=overflow;if(focus&&document.contains(focus))focus.focus()};},[]);
 const expires=Date.parse(booking?.expires_at||''),expired=!Number.isFinite(expires)||expires<=Date.now(),waiting=busy||sending;
 const date=(value:number)=>new Date(value).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 async function choose(mode:'original'|'renew12'){if(locked.current||callbacks.current.busy||expired)return;locked.current=true;setSending(true);try{await onChoose(mode)}finally{locked.current=false;setSending(false)}}
 if(typeof document==='undefined')return null;
 return createPortal(<div className={styles.overlay}><div ref={dialog} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-busy={waiting}>
  <div className={styles.header}><span className={styles.icon} aria-hidden="true">↻</span><div><p>再次傳送付款訊息</p><h2 ref={title} tabIndex={-1} id={`${id}-title`}>請選擇付款期限</h2></div><button className={styles.close} type="button" aria-label="關閉付款期限選擇" disabled={waiting} onClick={onClose}>×</button></div>
  <div className={styles.body}><div className={styles.order}><span>訂單編號</span><strong>{booking?.booking_no||'找不到訂單'}</strong></div><p className={styles.intro}>選擇後，會將付款通知再次傳送給用戶。</p>{expired&&<p className={styles.warning} role="alert">原付款期限已過，請先確認訂單與預約安排，不能直接恢復原預約。</p>}
   <div className={styles.options}><button type="button" className={styles.option} disabled={waiting||expired} onClick={()=>void choose('original')}><span className={styles.optionHeading}>使用原期限<span aria-hidden="true">→</span></span><strong>{Number.isFinite(expires)?date(expires):'未設定付款期限'}</strong><small>{expired?'原期限已過或未設定':'保留原本的付款截止時間'}</small></button>
   <button type="button" className={styles.option} disabled={waiting||expired} onClick={()=>void choose('renew12')}><span className={styles.optionHeading}>期限重新計算12小時<span aria-hidden="true">→</span></span><strong>預估至 {date(openedAt+12*3600000)}</strong><small>新的期限以實際傳送時間起算</small></button></div><p className={styles.note}>{waiting?'正在傳送，請稍候…':'以上時間皆為台灣時間。'}</p></div>
  <div className={styles.footer}><button className={styles.cancel} type="button" disabled={waiting} onClick={onClose}>取消，返回付款資料</button></div>
 </div></div>,document.body);
}
