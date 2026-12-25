"use client";
import {paymentReportEligibility,paymentProofFingerprint,reportedPaymentAt,paymentReviewSummary} from "@/lib/payment-review";
import { useEffect, useState, type ReactNode } from "react";
import { videoDaysUntil,videoDayTone,pendingBookings, resultReturnedAt, type PendingKind } from "@/lib/staff-pending";
import { parseTaipeiDateTime } from "@/lib/taipei-time";
import "./pending-work.css";

const format = (value: string | number) => new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
}).format(typeof value === "number" ? new Date(value) : parseTaipeiDateTime(value));

export function VideoCountdown({slotStart,now}:{slotStart:string;now:number}){const days=videoDaysUntil(slotStart,now);if(days===null)return null;return <b className="videoPendingCountdown">{days===0?<span className="videoPendingNumber urgent">今天</span>:<><span className={'videoPendingNumber '+videoDayTone(days)}>{days}</span> 天後</>}視訊</b>;}

export function ResultReturnStatus({ booking, warning, onManual, busy }: { booking: any; warning?: string; onManual?: (booking: any) => void; busy?: boolean }) {
  const value = resultReturnedAt(booking);
  return <div className={`resultReturnStatus ${value ? "done" : "waiting"}`}>
    <strong>{value ? booking.consultation_result_manual_at && !booking.consultation_result_returned_at ? "已手動回傳諮詢結果" : "已回傳" : warning ? "待確認" : "尚未回傳"}</strong>
    {value ? <><time dateTime={value}>{format(value)}</time><small>{booking.consultation_result_returned_at ? "系統發送時間" : booking.consultation_result_manual_at ? "手動註記時間" : "資料夾首次偵測時間"}</small></> : warning ? <small>資料夾暫時無法確認</small> : <small>尚無回傳紀錄</small>}
    {!value && onManual && booking.payment_status === "paid" && !["cancelled","canceled","expired","refunded"].includes(booking.status) && <button type="button" disabled={busy} onClick={() => onManual(booking)}>{busy ? "儲存中…" : "標記結果已回傳"}</button>}
  </div>;
}

const categories: { kind: PendingKind; title: string; description: string }[] = [
  { kind: "payment", title: "待核帳", description: "用戶已回報轉帳、尚未確認入帳的訂單。點選核帳查看轉帳資料。" },
  {kind:"video-unwritten",title:"視訊尚未寫單",description:"未來已付款的視訊，只要諮詢結果尚未回傳就列入；已填資料也會顯示。天數依台灣日期計算。"},
  { kind: "video", title: "視訊待補資料", description: "視訊日前 7 天起仍未收到資料；已過視訊時間的未處理訂單也會保留。" },
  { kind: "text", title: "文字待補資料", description: "付款隔天中午 12:00 起，仍未收到問事資料。" },
  { kind: "result", title: "結果待回傳", description: "收到問事資料已滿 14 天，尚無結果回傳紀錄。手動收件以註記時間起算。" },
  { kind: "newborn", title: "新生兒命名", description: "已付款的新生兒命名訂單；無論是否填寫資料，在結果回傳前都會顯示。" },
  { kind: "special", title: "特殊事件", description: "已加入待處理的特殊情況；點星星可查看、編輯或取消待處理，備註仍保留。" },
];
export default function PendingWork({ bookings, submissionStatus, onManualResult, manualBusy, onViewUser, onPayment, documentActions, onRefresh, warning, loading,backgroundLoading=false,priorityLoading=false,priorityFailed=false }: {
  priorityFailed?:boolean;priorityLoading?:boolean;backgroundLoading?:boolean;bookings: any[]; submissionStatus: (booking: any) => ReactNode; onManualResult: (booking: any) => void; manualBusy: boolean;
  onViewUser: (booking: any) => void;
  onPayment: (booking: any) => void;
  documentActions: (booking: any) => ReactNode; onRefresh: () => Promise<void>; warning: string; loading: boolean;
}) {
  const [kind, setKind] = useState<PendingKind>("video-unwritten"),[tabChosen,setTabChosen]=useState(false);
  const [now, setNow] = useState(Date.now());
  const [resolving,setResolving]=useState(''),[resolveError,setResolveError]=useState(''),[localHandled,setLocalHandled]=useState<Record<string,string>>({});
  async function finishLatePayment(booking:any){
    if(resolving)return;
    if(!confirm('確認此筆逾期款項已處理完畢？儲存後移出待處理區，付款與預約狀態保持原紀錄。'))return;
    setResolving(booking.id);setResolveError('');
    try{const response=await fetch('/api/staff/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'resolve_late_payment',bookingNo:booking.booking_no,proof:paymentProofFingerprint(booking)})}),result=await response.json();if(!response.ok)throw Error(result.error||'儲存失敗');setLocalHandled(current=>({...current,[booking.id]:paymentProofFingerprint(booking)}));await onRefresh()}catch(error){setResolveError(error instanceof Error?error.message:'儲存失敗，請重試')}finally{setResolving('')}
  }
  async function missingProof(booking:any){
    if(resolving)return;
    const text=`您好，目前尚未查詢到您提供的轉帳末五碼（${booking.transfer_account_last5}）所對應的款項，再麻煩您提供轉帳成功的交易截圖，以便小編協助核對款項， 有任何問題歡迎再提出，謝謝您 by助理`;
    if(!confirm(`確認傳送以下訊息？\n\n${text}`))return;
    setResolving(booking.id);setResolveError('');
    try{const r=await fetch('/api/staff/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'missing_transfer_proof',bookingNo:booking.booking_no,confirm:true})}),j=await r.json();if(!r.ok)throw Error(j.error);alert(j.sent?'已傳送通知':'此筆通知已傳送或正在處理，未重複傳送');}catch(e){setResolveError(e instanceof Error?e.message:'發送失敗')}finally{setResolving('')}
  }
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const all = pendingBookings(bookings.filter(booking=>localHandled[booking.id]!==paymentProofFingerprint(booking)), now);
  const visibleKind=tabChosen||all.some(entry=>entry.kind===kind)?kind:categories.find(category=>all.some(entry=>entry.kind===category.kind))?.kind||kind;
  const entries=all.filter(entry=>entry.kind===visibleKind);
  useEffect(()=>{if(!tabChosen&&all.length){setKind(visibleKind);setTabChosen(true)}},[tabChosen,visibleKind,all.length]);
  return <section className="pendingWork" aria-labelledby="pending-work-title" aria-busy={loading}>
    <header><div><h2 id="pending-work-title">待處理區 <span>{new Set(all.map(entry=>entry.booking.id||entry.booking.booking_no)).size} 筆</span></h2><p>依台灣時間判斷・完成處理並更新後自動移出{backgroundLoading?"・歷史待處理數量仍在更新":""}</p></div>
      <button type="button" disabled={loading} onClick={() => void onRefresh()}>{loading ? "更新中…" : "重新整理狀態"}</button></header>
    <div className="pendingWorkTabs" role="group" aria-label="待處理類型">{categories.map(category =>
      <button type="button" key={category.kind} aria-pressed={visibleKind === category.kind} onClick={() => {setKind(category.kind);setTabChosen(true)}}>
        {category.title}<b>{all.filter(entry => entry.kind === category.kind).length}</b>
      </button>)}</div>
    <p className="pendingWorkRule">{categories.find(category => category.kind === visibleKind)?.description}</p>
    {warning && <p className="pendingWorkWarning" role="status">{warning}。結果待回傳清單暫供核對，請確認資料夾後再聯繫客人。</p>}
    {resolveError&&<p role="alert" className="pendingWorkWarning">{resolveError}</p>}
    <div className="pendingWorkList">
      {!!entries.length && <div className="pendingWorkColumns" aria-hidden="true"><b>用戶</b><b>{visibleKind === "result" ? "等待天數" : "待處理時間"}</b><b>資料回傳</b><b>訂單編號</b><b>諮詢單／結果回傳</b></div>}
      {entries.map(({ booking, dueAt }) => <article key={booking.id}>
      <button type="button" className="customerButton pendingWorkPerson" onClick={() => onViewUser(booking)} title="查看用戶資料">
        {booking.customers?.line_picture_url && <img src={booking.customers.line_picture_url} alt=""/>}
        <span>{[booking.customers?.line_display_name, booking.customers?.full_name].filter(Boolean).join("｜") || "未填姓名"}</span>
      </button>
      <div className="pendingWorkTiming">{visibleKind==="video-unwritten"&&<VideoCountdown slotStart={booking.slot_start} now={now}/>}<b className={visibleKind === "result" ? "pendingWorkDays" : undefined}>{visibleKind === "video-unwritten" ? `視訊時間：${format(booking.slot_start)}` : visibleKind === "special" ? "特殊情況待處理" : visibleKind === "payment" ? paymentReviewSummary(booking) : visibleKind === "video" ? `視訊時間：${format(booking.slot_start)}` : visibleKind === "text" ? `付款時間：${format(reportedPaymentAt(booking))}` : visibleKind === "newborn" ? `付款時間：${format(reportedPaymentAt(booking) || booking.created_at)}` : `收到資料後第 ${Math.max(0, Math.floor((now - parseTaipeiDateTime(booking.data_submitted_at).getTime()) / 86400000))} 天`}</b>
        {visibleKind === "payment" && <span>回報金額：NT$ {Number(booking.transfer_amount || 0).toLocaleString("zh-TW")}</span>}
        {visibleKind !== "result" && visibleKind!=="video-unwritten" && <span>列入待處理：{format(dueAt)}</span>}
        {visibleKind === "video" && parseTaipeiDateTime(booking.slot_start).getTime() < now && <em>已過視訊時間，仍待補資料</em>}</div>
      <div className="pendingWorkSubmission">{submissionStatus(booking)}</div>
      <div className="pendingWorkOrder"><small>{booking.booking_no}</small></div>
      <div className="pendingWorkActions">{visibleKind === "special" ? <><p className="pendingSpecialPreview">{booking.special_note?.content}</p>{documentActions(booking)}</> : visibleKind === "payment" ? <><button type="button" onClick={() => onPayment(booking)}>核帳／查看轉帳資料</button>{booking.payment_method!=="credit_card"&&/^\d{5}$/.test(booking.transfer_account_last5||"")&&<button disabled={Boolean(resolving)} onClick={()=>void missingProof(booking)}>未收到末五碼</button>}{paymentReportEligibility(booking).late&&<button type="button" disabled={Boolean(resolving)} onClick={()=>void finishLatePayment(booking)}>{resolving===booking.id?"儲存中…":"已處理完畢"}</button>}</> : visibleKind === "video-unwritten" || visibleKind === "result" || visibleKind === "newborn" ? <>{documentActions(booking)}<button type="button" disabled={manualBusy} onClick={() => onManualResult(booking)}>標記結果已回傳</button></> : <span>—</span>}</div>
    </article>)}</div>
    {!entries.length && <p className="pendingWorkEmpty">{loading||priorityLoading ? "正在優先載入近14天待處理訂單…" : priorityFailed?"近14天待處理資料尚未完整，請重試載入":backgroundLoading?"近14天此分類暫無待處理訂單；歷史及回傳狀態仍在更新":"此類目前沒有待處理訂單"}</p>}
  </section>;
}
