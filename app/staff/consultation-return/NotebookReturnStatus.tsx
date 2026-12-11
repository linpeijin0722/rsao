"use client";
import {useEffect,useRef,useState} from "react";
export default function NotebookReturnStatus({bookingNo,documentId}:{bookingNo:string;documentId:string}){
 const [status,setStatus]=useState<{state:string;text:string}|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{
  const clear=()=>{if(timer.current)clearTimeout(timer.current)};
  const start=()=>{clear();setStatus({state:'working',text:'諮詢結果已傳送，正在連接 LINE 記事本…'});timer.current=setTimeout(()=>setStatus({state:'failed',text:'記事本尚未收到外掛回應，請確認已啟用 LINE 助手 1.10.7 並重新整理兩個頁面。諮詢結果已傳送，請勿重送。'}),8000)};
  const receive=(event:Event)=>{try{const value=JSON.parse((event as CustomEvent<string>).detail);if(value.bookingNo!==bookingNo||value.documentId!==documentId||!['working','failed','saved'].includes(value.state))return;clear();setStatus(value);if(value.state==='working')timer.current=setTimeout(()=>setStatus({state:'failed',text:'記事本尚未確認完成，請查看 LINE 頁面的處理提示；不需要重送諮詢結果。'}),180000)}catch{}};
  window.addEventListener('rsao-consultation-returned',start);window.addEventListener('rsao-notebook-retry',start);window.addEventListener('rsao-notebook-status',receive);
  return()=>{clear();window.removeEventListener('rsao-consultation-returned',start);window.removeEventListener('rsao-notebook-retry',start);window.removeEventListener('rsao-notebook-status',receive)};
 },[bookingNo,documentId]);
 if(!status)return null;
 return <div role="status" style={{padding:'12px 16px',background:status.state==='saved'?'#edf6f0':'#f5f3ed',color:'#24574b',fontSize:14}}>{status.text}{status.state==='failed'&&<button type="button" style={{marginLeft:12}} onClick={()=>{setStatus({state:'working',text:'正在重試記事本，諮詢結果不會重送…'});window.dispatchEvent(new Event('rsao-notebook-retry'))}}>只重試記事本</button>}</div>;
}
