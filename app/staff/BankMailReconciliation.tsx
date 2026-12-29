'use client';
import {useState} from 'react';
import styles from './BankMailReconciliation.module.css';
const labels:Record<string,string>={invalid:'格式需確認',unverified:'來源未驗證',unmatched:'等待轉帳回報',matched:'已配對・尚未核帳',ambiguous:'多筆資料・人工核對',late:'逾期・人工處理',confirmed:'已自動核帳',duplicate:'重複通知已略過'};
const date=(v:string)=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'尚無紀錄';
export default function BankMailReconciliation(){
 const [open,setOpen]=useState(false),[data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function refresh(){const response=await fetch('/api/staff/bank-mail',{cache:'no-store'}),body=await response.json();if(!response.ok)throw Error(body.error);setData(body)}
 async function action(body:any){setBusy(true);setMessage('');try{const response=await fetch('/api/staff/bank-mail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),result=await response.json();if(!response.ok||result.error)throw Error(result.error||'操作未完成');setMessage(result.message||(body.action==='sync'?`收信完成：讀取 ${result.read||0} 封，自動核帳 ${result.confirmed||0} 筆`:'設定已儲存'));await refresh()}catch(error){setMessage(error instanceof Error?error.message:'操作未完成')}finally{setBusy(false)}}
 async function toggle(){setOpen(!open);if(!open&&!data){setBusy(true);try{await refresh()}catch(e){setMessage(e instanceof Error?e.message:'載入失敗')}finally{setBusy(false)}}}
 const update=(key:string,value:any)=>setData({...data,settings:{...data.settings,[key]:value}});
 return <section className={styles.panel}>
  <button type="button" className={styles.heading} onClick={toggle} aria-expanded={open}><span>郵局自動對帳</span><small>{open?'收合設定 −':'展開設定與對帳紀錄 ＋'}</small></button>
  {open&&<div className={styles.body}>
   <p className={styles.intro}>比對回報前 60 分鐘至回報後 5 分鐘的郵局入帳紀錄。先以「只比對」確認結果，再啟用自動核帳。</p>
   {data&&<><div className={styles.status}>{[['Yahoo信箱',data.environment.user],['應用程式密碼',data.environment.password],['郵局收款帳號',data.environment.account],['背景排程',data.health?.scheduled&&data.health?.secretMatches]].map(([label,ok])=><span key={String(label)}>{ok?'✓':'○'} {label}：{ok?'已設定':'待設定'}</span>)}</div>
   <div className={styles.settings}>
    <label>背景收信<select value={String(data.settings.enabled)} onChange={e=>update('enabled',e.target.value==='true')}><option value="false">暫停</option><option value="true">啟用</option></select></label>
    <label>對帳模式<select value={data.settings.mode} onChange={e=>update('mode',e.target.value)}><option value="review">只比對，不修改訂單</option><option value="auto">唯一配對後自動核帳</option></select></label>
    <label>檢查間隔<select value={data.settings.poll_minutes} onChange={e=>update('poll_minutes',Number(e.target.value))}>{[5,10,30].map(n=><option key={n} value={n}>每 {n} 分鐘</option>)}</select></label>
   </div>
   <div className={styles.actions}><button disabled={busy} onClick={()=>action({action:'test'})}>測試 Yahoo 連線</button><button className={styles.primary} disabled={busy} onClick={()=>{const auto=data.settings.enabled&&data.settings.mode==='auto';if(auto&&!confirm('啟用後，已保存及新收到的入帳通知，只要符合唯一有效訂單，就會自動核帳並接續付款通知。確定啟用？'))return;action({action:'settings',...data.settings,confirmAuto:auto})}}>儲存設定</button><button disabled={busy} onClick={()=>{if(!confirm('將依「已儲存」的設定收信與比對；若已啟用自動核帳，唯一配對的訂單會直接核帳。尚未儲存的選項不會套用。確定繼續？'))return;action({action:'sync'})}}>立即收信並比對</button></div>
   <p className={styles.note}>上次完成：{date(data.state.last_finished_at)} · 讀取 {data.state.last_read_count} 封 · 自動核帳 {data.state.last_confirmed_count} 筆</p>
   {data.state.last_error&&<p role="alert">{data.state.last_error}</p>}
   <h3>最近 50 筆入帳通知</h3><p className={styles.note}>來源未驗證、多筆符合、逾期及無法配對的款項，請由原訂單核帳區人工處理。首次讀取最近三天的信件，包含已讀信。</p>
   <div className={styles.receipts}>{data.receipts.length===0?<p>尚無入帳通知紀錄</p>:data.receipts.map((r:any)=><article key={r.id}><header><span className={r.state==='confirmed'?styles.good:styles.badge}>{labels[r.state]||r.state}</span><strong>NT$ {Number(r.amount||0).toLocaleString('zh-TW')}</strong></header><p>{date(r.bank_received_at)}　末五碼 {r.sender_last5||'—'}　{r.sender_bank||''}</p><p>{r.reason}</p>{r.candidate_booking_nos?.length>0&&<p>訂單：{r.candidate_booking_nos.join('、')}</p>}{r.last_effect_error&&<p role="alert">{r.last_effect_error}</p>}</article>)}</div></>}
   <p role="status" aria-live="polite">{busy?'處理中，請稍候…':message}</p>
   <button disabled={busy} onClick={async()=>{setBusy(true);try{await refresh();setMessage('已更新紀錄')}catch(e){setMessage(e instanceof Error?e.message:'載入失敗')}finally{setBusy(false)}}}>重新整理紀錄</button>
  </div>}
 </section>;
}
