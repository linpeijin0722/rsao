'use client';
import {useEffect,useRef,useState} from 'react';
import styles from './unpaid-reminder-status.module.css';
export default function UnpaidReminderStatus(){
 const [data,setData]=useState<any>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),active=useRef(true);
 async function load(){setLoading(true);setError('');try{const response=await fetch('/api/staff/unpaid-reminder-status',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('暫時無法確認提醒狀態');const result=await response.json();if(active.current)setData(result)}catch{if(active.current)setError('暫時無法確認提醒狀態，請稍後重新整理。')}finally{if(active.current)setLoading(false)}}
 useEffect(()=>{active.current=true;void load();return()=>{active.current=false}},[]);
 const ready=data?.configured&&data?.scheduled&&data?.secretMatches,recent=Date.now()-Date.parse(data?.lastCheckAt||'')<45*60000,healthy=ready&&recent&&data?.lastResult!=='error';
 const title=loading&&!data?'正在確認提醒狀態…':error?'提醒狀態待確認':healthy?'自動提醒已啟用':ready?'排程已設定，等待確認執行':data?.scheduled&&!data?.secretMatches?'提醒驗證設定待確認':'自動提醒尚未啟用';
 return <details className={styles.panel}><summary><span>未付款5小時提醒</span><strong className={healthy?styles.enabled:styles.pending}>{title}</strong></summary><div className={styles.body}><p>每30分鐘檢查未付款訂單。原定提醒落在21:40至翌日08:00，順延至09:40後的下一次檢查。</p>{(error||data?.error)&&<p className={styles.warning}>{error||data.error}</p>}{data?.scheduled&&!data?.secretMatches&&<p className={styles.warning}>請確認Vault的rsao_cron_secret與Vercel的CRON_SECRET一致。</p>}{data?.lastCheckAt&&<p>上次檢查：{new Date(data.lastCheckAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}{data.lastResult==='quiet'?'（夜間暫停發送）':''}</p>}{data?.lastError&&<p className={styles.warning}>上次執行未完成：{data.lastError}</p>}{data?.lastCheckAt&&<p>上次成功發送 {data.sentCount||0} 筆・失敗 {data.failedCount||0} 筆</p>}<button type="button" disabled={loading} onClick={()=>void load()}>{loading?'確認中…':'重新確認狀態'}</button></div></details>;
}
