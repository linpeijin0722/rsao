"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {lunarProfile} from '@/lib/lunar-profile';
import styles from './customer-edit.module.css';
const fields=[['full_name','姓名'],['gender','性別'],['phone','聯絡電話'],['full_address','地址'],['birth_date','國曆生日'],['lunar_birth_text','農曆生日'],['zodiac','生肖'],['birth_shichen','出生時辰']] as const;
type Profile=Record<string,any>;
const snapshot=(customer:Profile)=>Object.fromEntries(fields.map(([key])=>[key,customer[key]??null]));
const differences=(before:Profile,draft:Profile)=>fields.filter(([key])=>(before[key]??'')!==(draft[key]??''));
function EditIcon(){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 4 5 5M4 20l4-1L20 7a2 2 0 0 0-4-4L4 15v5ZM13 20h7"/></svg>}
export default function CustomerEdit({customer,onSaved}:{customer:any;onSaved:(profile:any)=>void}){
 const [before,setBefore]=useState<Profile>(()=>snapshot(customer)),[draft,setDraft]=useState<Profile|null>(null),[unlock,setUnlock]=useState(''),[opened,setOpened]=useState(false),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDivElement>(null),scroll=useRef<HTMLDivElement>(null),title=useRef<HTMLHeadingElement>(null),unlockInput=useRef<HTMLInputElement>(null),trigger=useRef<HTMLButtonElement>(null),busyRef=useRef(false),id=useId();
 const stage=!draft?0:review?2:1,changes=draft?differences(before,draft):[],ready=unlock.trim()==='修改';
 useEffect(()=>{
  if(!opened)return;
  const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  function keyboard(event:KeyboardEvent){
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();if(!busyRef.current)setOpened(false);return;}
   if(event.key!=='Tab')return;
   const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')||[]);
   if(!nodes.length){event.preventDefault();return;}
   const first=nodes[0],last=nodes[nodes.length-1],active=document.activeElement;
   if(!dialog.current?.contains(active)||(!event.shiftKey&&active===last)){event.preventDefault();first.focus();}else if(event.shiftKey&&(active===first||active===title.current)){event.preventDefault();last.focus();}
  }
  window.addEventListener('keydown',keyboard,true);
  return()=>{window.removeEventListener('keydown',keyboard,true);document.body.style.overflow=previousOverflow;trigger.current?.focus();};
 },[opened]);
 useEffect(()=>{if(!opened)return;scroll.current?.scrollTo({top:0});if(stage===0)unlockInput.current?.focus();else title.current?.focus();},[opened,stage]);
 function open(){setBefore(snapshot(customer));setOpened(true);setUnlock('');setDraft(null);setReview(false);setError('');}
 function begin(event:FormEvent){event.preventDefault();if(!ready)return;setUnlock(unlock.trim());setDraft({...before});setError('');}
 function next(event:FormEvent){event.preventDefault();if(!draft)return;const normalized=Object.fromEntries(fields.map(([key])=>[key,String(draft[key]??'').trim()]));if(normalized.birth_date)Object.assign(normalized,lunarProfile(normalized.birth_date));setDraft(normalized);if(!differences(before,normalized).length){setError('資料尚未變更，請先修改要更新的欄位。');return;}setError('');setReview(true);}
 async function save(){
  if(busyRef.current||!draft||!changes.length)return;busyRef.current=true;setBusy(true);setError('');
  try{const response=await fetch('/api/staff/customer',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:customer.id,unlock:unlock.trim(),confirm:true,before,profile:draft})}),result=await response.json();if(!response.ok)throw Error(result.error||'更新失敗');onSaved(result.profile);setOpened(false);setDraft(null);setReview(false);setUnlock('');}
  catch(e){setError(e instanceof Error?e.message:'儲存失敗，請重試。');}
  finally{busyRef.current=false;setBusy(false);}
 }
 function field(key:typeof fields[number][0],label:string){
  const value=String(draft?.[key]??''),derived=Boolean(draft?.birth_date)&&['lunar_birth_text','zodiac'].includes(key),full=['phone','full_address','lunar_birth_text','zodiac'].includes(key);
  const update=(nextValue:string)=>{setError('');setDraft(current=>({...current,[key]:nextValue,...(key==='birth_date'?lunarProfile(nextValue):{})}));};
  return <div className={`${styles.field} ${full?styles.fullWidth:''}`} key={key}><label htmlFor={`${id}-${key}`}>{label}{derived&&<span className={styles.derivedTag}>自動換算</span>}</label>{derived?<div id={`${id}-${key}`} className={styles.derivedValue}>{value||'尚未填寫'}</div>:key==='gender'?<select id={`${id}-${key}`} value={value} onChange={e=>update(e.target.value)} required><option value="">請選擇性別</option><option value="男">男</option><option value="女">女</option></select>:<input id={`${id}-${key}`} type={key==='birth_date'?'date':key==='phone'?'tel':'text'} value={value} maxLength={key==='full_name'||key==='lunar_birth_text'?100:key==='full_address'?500:50} min={key==='birth_date'?'1900-01-01':undefined} max={key==='birth_date'?'2100-12-31':undefined} placeholder={key==='birth_shichen'?'例如：午時（11:00–12:59）':key==='phone'?'請輸入聯絡電話':undefined} onChange={e=>update(e.target.value)} required={key==='full_name'}/> }</div>;
 }
 const close=()=>{if(!busyRef.current)setOpened(false)};
 return <><button ref={trigger} type="button" className={styles.editTrigger} onClick={open}><EditIcon/>編輯用戶資料</button>{opened&&typeof document!=='undefined'&&createPortal(<div className={styles.overlay}><div ref={dialog} className={`${styles.dialog} ${stage===0?styles.compact:''}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-busy={busy}>
  <div className={styles.header}><span className={styles.headerIcon}><EditIcon/></span><div><p className={styles.eyebrow}>用戶基本資料</p><h2 ref={title} tabIndex={-1} id={`${id}-title`}>{stage===0?'確認後開始編輯':stage===1?'編輯用戶資料':'確認更新內容'}</h2></div><button type="button" className={styles.closeButton} aria-label="關閉編輯用戶資料" onClick={close} disabled={busy}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
  <ol className={styles.steps} aria-label="編輯流程">{['確認編輯','修改資料','確認儲存'].map((text,index)=><li key={text} className={index===stage?styles.currentStep:index<stage?styles.completedStep:''} aria-current={index===stage?'step':undefined}><span>{index+1}</span>{text}</li>)}</ol>
  <div className={styles.person}><span className={styles.avatar}>{customer.line_picture_url?<img src={customer.line_picture_url} alt=""/>:<span>{String(customer.full_name||customer.line_display_name||'用').slice(0,1)}</span>}</span><div><span className={styles.personLabel}>正在編輯的用戶</span><p>{customer.full_name||customer.line_display_name||'尚未填寫姓名'}</p>{customer.full_name&&customer.line_display_name&&<small>LINE：{customer.line_display_name}</small>}</div></div>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  {!draft?<form className={styles.stageForm} onSubmit={begin}><div className={styles.body} ref={scroll}><p className={styles.intro}>為避免誤改用戶資料，請在下方輸入這兩個字：</p><div className={styles.confirmWord}>修改</div><label className={styles.unlockLabel} htmlFor={`${id}-unlock`}>請輸入「修改」</label><input ref={unlockInput} id={`${id}-unlock`} className={styles.unlockInput} value={unlock} onChange={e=>setUnlock(e.target.value)} placeholder="在這裡輸入：修改" autoComplete="off" maxLength={12} aria-describedby={`${id}-unlock-hint`}/><p id={`${id}-unlock-hint`} className={ready?styles.readyHint:styles.hint}>{ready?'確認完成，可以開始編輯。':'輸入正確後，下方「開始編輯資料」按鈕就會開啟。'}</p></div><div className={styles.footer}><button type="button" className={styles.secondaryButton} onClick={close}>取消</button><button type="submit" className={styles.primaryButton} disabled={!ready}>開始編輯資料</button></div></form>:review?<><div className={styles.body} ref={scroll}><p className={styles.intro}>共 {changes.length} 項資料將更新，請核對修改前後的內容。</p><div className={styles.comparisonHead}><span>原本資料</span><span>更新後</span></div><div className={styles.comparisons}>{changes.map(([key,label])=><div className={styles.comparison} key={key}><h3>{label}</h3><div className={styles.comparisonValues}><p><small>原本資料</small>{String(before[key]||'未填寫')}</p><p><small>更新後</small>{String(draft[key]||'未填寫')}</p></div></div>)}</div><p className={styles.hint}>按下「是，更新資料」後才會儲存。返回編輯會保留目前填寫的內容。</p></div><div className={styles.footer}><button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{setReview(false);setError('')}}>否，繼續編輯</button><button type="button" className={styles.primaryButton} disabled={busy||!changes.length} onClick={()=>void save()}>{busy?'正在儲存…':'是，更新資料'}</button></div></>:<form className={styles.stageForm} onSubmit={next}><div className={styles.body} ref={scroll}><section className={styles.fieldSection}><h3>基本資料</h3><div className={styles.fieldGrid}>{fields.filter(([key])=>['full_name','gender','phone','full_address'].includes(key)).map(([key,label])=>field(key,label))}</div></section><section className={styles.fieldSection}><h3>出生資料</h3><p className={styles.sectionNote}>填寫國曆生日後，農曆生日與生肖會自動換算。</p><div className={styles.fieldGrid}>{(['birth_date','birth_shichen','lunar_birth_text','zodiac'] as const).map(key=>field(key,fields.find(([name])=>name===key)![1]))}</div></section><p className={styles.hint}>這裡只更新用戶基本資料，既有Google諮詢文件不會改寫。</p></div><div className={styles.footer}><button type="button" className={styles.secondaryButton} onClick={close}>取消編輯</button><button type="submit" className={styles.primaryButton} disabled={!changes.length}>下一步：確認變更</button></div></form>}
 </div></div>,document.body)}</>;
}
