"use client";
import CustomerEdit from "./CustomerEdit";
import "./staff-settings-update.css";
import {loadStaffBookingsProgressively,mergeStaffBookingPages} from "@/lib/staff-booking-pages";
import {paymentReportEligibility,reportedPaymentAt,paymentReviewSummary,paymentProofLabel,isCreditReview} from "@/lib/payment-review";
import {mergeReturnedBookings} from "@/lib/staff-pending";
import {revenueBookingEligible} from "@/lib/monthly-revenue";
import MonthlyRevenue from "./MonthlyRevenue";
import TextCapacityBadge from "./TextCapacityBadge";
import SpecialNoteDialog,{SpecialNoteButton} from "./SpecialNote";
import SubmissionStatus from "./SubmissionStatus";
import PendingWork, { ResultReturnStatus } from "./PendingWork";

import { taipeiDateKey, taipeiDateTimeInput, taipeiYear } from "@/lib/taipei-time";
import { paymentProviderLabel } from "@/lib/payment-label";
import { useEffect, useMemo, useRef, useState } from "react";
import StaffAnswerEditorV2 from "./StaffAnswerEditorV2";
import QuickConsultationReply from "./QuickConsultationReply";
const key = (v: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(
    new Date(v),
  );
const shiftMonth = (value: string, amount: number) => {
  const [year, month] = value.split("-").map(Number),
    serial = year * 12 + month - 1 + amount;
  return `${Math.floor(serial / 12)}-${String((serial % 12) + 1).padStart(2, "0")}`;
};
const asArray = (value: any): any[] =>
  Array.isArray(value) ? value : value ? [value] : [];
const profileIdentity = (profile: any) => {
  const type = profile?.profile_type || "person";
  const name = String(profile?.name || "").trim().toLowerCase();
  const relationship = String(profile?.relationship || profile?.relationship_detail || "").trim().toLowerCase();
  if (type === "person" && (relationship === "本人" || profile?.is_self)) return "person|self";
  return [type, name, relationship, profile?.owner_profile_id || ""].join("|");
};
const uniquePeople = (profiles: any[]) =>
  profiles.filter((profile: any, index: number, all: any[]) => profile && all.findIndex((candidate: any) => profileIdentity(candidate) === profileIdentity(profile)) === index);
const uniqueProfilesById = (profiles: any[]) =>
  profiles.filter((profile: any, index: number, all: any[]) => profile?.id && all.findIndex((candidate: any) => candidate?.id === profile.id) === index);
const isComplete = (x: any) => Boolean(x.data_submitted_at);
const sheetLinks = (x: any) => asArray(x.booking_details).map((detail: any) => ({...detail,consultation_url:detail.google_document_url||detail.google_sheet_url})).filter((detail: any) => detail.consultation_url);
const returnedData = (x: any) =>
  asArray(x.booking_details).flatMap((detail: any) => {
    const answerProfiles = asArray(detail.booking_consultation_answers).flatMap((answer: any) => {
      const direct = asArray(answer.consultation_profiles);
      const participants = asArray(answer.booking_answer_participants)
        .sort((a: any, b: any) => Number(a.position || 0) - Number(b.position || 0))
        .flatMap((participant: any) => asArray(participant.consultation_profiles));
      const profiles = [...direct, ...participants].filter(
        (profile: any, index: number, all: any[]) =>
          profile && all.findIndex((candidate: any) => candidate?.id === profile.id) === index,
      );
      const primaryProfileId = direct[0]?.id || answer.profile_id || profiles[0]?.id || "";
      const orderedProfileIds = [
        primaryProfileId,
        ...participants.map((profile: any) => profile?.id),
        ...profiles.map((profile: any) => profile?.id),
      ].filter((id: any, index: number, all: any[]) => id && all.indexOf(id) === index);
      return profiles.map((profile: any) => ({
        ...profile,
        answerId: answer.id,
        targetProfileId: primaryProfileId,
        targetProfileIds: orderedProfileIds,
        questions: asArray(answer.questions),
        extra_data: answer.extra_data || {},
        item_code: detail.booking_items?.code || "",
        item_title: detail.item_title,
        sub_items: asArray(detail.booking_detail_sub_items).map((sub: any) => sub.sub_item_title).filter(Boolean),
      }));
    });
    const linkedProfiles = asArray(detail.booking_detail_profiles)
      .flatMap((link: any) => asArray(link.consultation_profiles))
      .filter(Boolean)
      .map((profile: any) => ({
        ...profile,
        answerId: null,
        questions: [],
        extra_data: {},
        item_code: detail.booking_items?.code || "",
        item_title: detail.item_title,
        sub_items: asArray(detail.booking_detail_sub_items).map((sub: any) => sub.sub_item_title).filter(Boolean),
      }));
    return [...answerProfiles, ...linkedProfiles].filter(
      (entry: any, index: number, all: any[]) =>
        all.findIndex((candidate: any) =>
          candidate.id === entry.id && candidate.answerId === entry.answerId,
        ) === index,
    );
  });
const submissionTime = (value:string) => {
  const parts=new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).formatToParts(new Date(value));
  const part=(type:string)=>parts.find(entry=>entry.type===type)?.value||"";
  const hour=Number(new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Taipei",hour:"numeric",hourCycle:"h23"}).format(new Date(value)));
  const period=hour===12?"中午":hour>=13?"下午":hour>=5?"上午":"凌晨";
  return `${part("year")}/${part("month")}/${part("day")} ${period}${hour===0?12:hour>12?hour-12:hour}:${part("minute")}`;
};
const statusKey = (x: any) =>
  x.status === "cancelled"
    ? "cancelled"
    : x.status === "expired"
      ? "expired"
      : x.payment_status === "paid"
        ? "paid"
        : "pending";
const statusText = (x: any) =>
  x.status === "cancelled"
    ? (x.cancellation_reason === "手動取消" || x.cancellation_reason === "手動退款" ? "手動退款" : "取消訂單")
    : ({ paid: "已付款", pending: "待付款", expired: "已失效" } as Record<string,string>)[statusKey(x)];
const paymentMethodText=(x:any)=>x.payment_method==="transfer"&&x.payment_provider==="newebpay"?"藍新轉帳":paymentProviderLabel(x.payment_provider_type,x.payment_method);
const shortText = (value: unknown, limit = 20) => {
  const chars = Array.from(String(value || ""));
  return chars.length > limit ? `${chars.slice(0, limit).join("")}…` : chars.join("");
};
const bookingItemRows = (booking: any) => asArray(booking.booking_details).map((detail: any) => {
  const subs = asArray(detail.booking_detail_sub_items).map((sub: any) => sub.sub_item_title).filter(Boolean);
  const quantity = Math.max(1, Number(detail.quantity) || 1);
  const amount = Number(detail.line_total ?? ((Number(detail.unit_price || 0) * quantity) || 0));
  return { label: shortText([detail.item_title, ...subs].filter(Boolean).join(" "), 60), amount };
});
const bookingItemLines = (booking: any) => bookingItemRows(booking).map((row) => row.label);
const videoDateTimeText = (value: string) => {
  const parts = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value || "";
  const weekday = part("weekday").replace(/星期|週/g, "");
  const period = part("dayPeriod").replace("凌晨", "上午");
  return `${part("month")}/${part("day")}(${weekday})${period}${part("hour").padStart(2, "0")}:${part("minute")}`;
};
export default function Staff() {
  const loadSequence=useRef(0),loadAbort=useRef<AbortController|null>(null),backgroundInFlight=useRef(false);
  const [pendingPriorityRows,setPendingPriorityRows]=useState<any[]>([]),[priorityLoading,setPriorityLoading]=useState(true),[priorityFailed,setPriorityFailed]=useState(false),[historySyncLoading,setHistorySyncLoading]=useState(false);
  const [historyLoading,setHistoryLoading]=useState(false),[historyError,setHistoryError]=useState(''),[historyCount,setHistoryCount]=useState(0);
  useEffect(()=>()=>{loadSequence.current++;loadAbort.current?.abort()},[]);
  const [staffToolsOpen,setStaffToolsOpen]=useState(false);
  const [specialNoteTarget,setSpecialNoteTarget]=useState<any>(null);
  const [password, setPassword] = useState(""),
    [submissionActions,setSubmissionActions]=useState<any>(null),
    [submissionBusy,setSubmissionBusy]=useState(false),
    [rows, setRows] = useState<any[]>([]),
    [resultSyncWarning,setResultSyncWarning]=useState(""),
    [manualResultBusy,setManualResultBusy]=useState(false),
    [bookingsLoading,setBookingsLoading]=useState(true),
    [showVideoReturn,setShowVideoReturn]=useState(false),
    [showTextReturn,setShowTextReturn]=useState(false),
    [items, setItems] = useState<any[]>([]),
    [methods, setMethods] = useState<any[]>([]),
    [manualCustomers, setManualCustomers] = useState<any[]>([]),
    [manualUserSearch, setManualUserSearch] = useState(""),
    [manualUserPage, setManualUserPage] = useState(1),
    [customerProfiles, setCustomerProfiles] = useState<any[]>([]),
    [manualOpen, setManualOpen] = useState(false),
    [manualMethod, setManualMethod] = useState<"video"|"text">("text"),
    [manualCustomerId, setManualCustomerId] = useState(""),
    [manualSlotStart, setManualSlotStart] = useState(""),
    [manualVideoYear, setManualVideoYear] = useState(() => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Taipei", year:"numeric"}).format(new Date())),
    [manualVideoMonth, setManualVideoMonth] = useState(() => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Taipei", month:"2-digit"}).format(new Date())),
    [manualVideoDay, setManualVideoDay] = useState(""),
    [manualVideoTime, setManualVideoTime] = useState(""),
    [manualLines, setManualLines] = useState<any[]>([]),
    [manualCustomTotal, setManualCustomTotal] = useState<number|null>(null),
    [manualTotalEditor, setManualTotalEditor] = useState(false),
    [manualTotalValue, setManualTotalValue] = useState(""),
    [manualNotifyPayment, setManualNotifyPayment] = useState(true),
    [manualSaving, setManualSaving] = useState(false),
    [error, setError] = useState(""),
    [month, setMonth] = useState(taipeiDateKey().slice(0, 7)),
    [selectedDate, setSelectedDate] = useState(""),
    [editing, setEditing] = useState<any>(null),
    [resendChoice,setResendChoice]=useState<string|null>(null),
    [userView, setUserView] = useState<any>(null),
    [dataView, setDataView] = useState<any[]>([]),
    [dataBooking, setDataBooking] = useState<any>(null),
    [resendingData, setResendingData] = useState(false),
    [dataViewMode, setDataViewMode] = useState<"menu"|"view"|"user"|"answers">("menu"),
    [selectedSubmission,setSelectedSubmission]=useState<any>(null),
    [returnedEdit, setReturnedEdit] = useState<any>(null),
    [returnedEditMode, setReturnedEditMode] = useState<"user"|"answers">("user"),
    [profileEditor, setProfileEditor] = useState<any>(null),
    [answerEditor, setAnswerEditor] = useState<any>(null),
    [editTime, setEditTime] = useState(""),
    [editLines, setEditLines] = useState<any[]>([]),
    [statusFilter, setStatusFilter] = useState("all"),
    [dataFilter, setDataFilter] = useState("all"),
    [sortBy, setSortBy] = useState("paid_desc"),
    [customerSearch,setCustomerSearch]=useState(""),
    [bookingSearch,setBookingSearch]=useState(""),
    [documentSearch,setDocumentSearch]=useState(""),
    [textDateFrom,setTextDateFrom]=useState(""),
    [textDateTo,setTextDateTo]=useState(""),
    [showTextItems,setShowTextItems]=useState(false),
    [showTextAmount,setShowTextAmount]=useState(false),
    [showDocumentNumber,setShowDocumentNumber]=useState(false),
    [textPageSize,setTextPageSize]=useState(20),
    [textPage,setTextPage]=useState(1),
    [staffMobile,setStaffMobile]=useState(false),
    [videoPage,setVideoPage]=useState(1),
    [videoStatusFilter,setVideoStatusFilter]=useState("all"),
    [videoDataFilter,setVideoDataFilter]=useState("all"),
    [videoSortBy,setVideoSortBy]=useState("paid_desc"),
    [videoCustomerSearch,setVideoCustomerSearch]=useState(""),
    [videoBookingSearch,setVideoBookingSearch]=useState(""),
    [videoDateFrom,setVideoDateFrom]=useState(""),
    [videoDateTo,setVideoDateTo]=useState(""),
    [showVideoItems,setShowVideoItems]=useState(false),
    [showVideoAmount,setShowVideoAmount]=useState(false),
    [showUpcomingVideo,setShowUpcomingVideo]=useState(false),
    [showNewVideo,setShowNewVideo]=useState(false),
    [rememberPassword, setRememberPassword] = useState(false),
    [generatingDocument, setGeneratingDocument] = useState(""),
    [addPicker, setAddPicker] = useState<any>(null),
    [pickedSubId, setPickedSubId] = useState(""),
    [documentLinkEdit,setDocumentLinkEdit]=useState<any>(null),
    [documentLinkValue,setDocumentLinkValue]=useState(""),
    [documentRebuild,setDocumentRebuild]=useState<any>(null),
    [documentVersionPicker,setDocumentVersionPicker]=useState<any>(null),
    [teacherOverwrite,setTeacherOverwrite]=useState<any>(null),
    [overwritePhrase,setOverwritePhrase]=useState(""),
    [lineContact,setLineContact]=useState<any>(null),
    [lineMessage,setLineMessage]=useState(""),
    [savedMessages,setSavedMessages]=useState<string[]>([]),
    [editingSavedMessage,setEditingSavedMessage]=useState<number|null>(null),
    [videoReminderConfirm,setVideoReminderConfirm]=useState(false),
    [priceEdit,setPriceEdit]=useState<any>(null),
    [priceValue,setPriceValue]=useState(""),
    [paymentActions,setPaymentActions]=useState<any>(null),
    [paymentActionBusy,setPaymentActionBusy]=useState(false),
    [paymentSettings,setPaymentSettings]=useState<any>(null),
    [bankAccounts,setBankAccounts]=useState<any[]>([]),
    [bankAction,setBankAction]=useState<any>(null),
    [bankPassword,setBankPassword]=useState(""),
    [bankActionBusy,setBankActionBusy]=useState(false),
    [bankActionError,setBankActionError]=useState(""),
    [bankEditorOpen,setBankEditorOpen]=useState(false),
    [bankForm,setBankForm]=useState<any>({label:"",bank_name:"",bank_code:"",account_number:"",account_name:"",note:""}),
    [quickReplyTarget,setQuickReplyTarget]=useState<{bookingNo:string;documentId:string}|null>(null),
    [excludeVideoBase,setExcludeVideoBase]=useState(false),
    [profileCopyToast,setProfileCopyToast]=useState("");
  async function staffPost(body:any,retry=true){
    let response=await fetch("/api/staff/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    if(response.status===401&&retry){
      const savedPassword=localStorage.getItem("lin_a_sao_staff_password");
      if(savedPassword){
        const loginResponse=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:savedPassword,remember:true})});
        if(loginResponse.ok)return staffPost(body,false);
      }
    }
    return response;
  }
  async function changePaymentMode(mode:string){
    const labels:any={bank_transfer:"銀行轉帳",newebpay:"藍新金流"};
    if(!confirm(`確定要將目前付款方式切換為「${labels[mode]}」嗎？`))return;
    const r=await staffPost({action:"set_payment_mode",mode}),j=await r.json();if(!r.ok)return alert(j.error);setPaymentSettings((current:any)=>({...current,payment_mode:mode}));
  }
  function requestBankAction(action:any){setBankPassword("");setBankActionError("");setBankAction(action);}
  async function selectBankAccount(account:any){if(account.id!==paymentSettings?.bank_account_key)requestBankAction({action:"select",accountId:account.id,label:account.label});}
  async function saveBankAccount(){requestBankAction({action:"save",account:{...bankForm},label:bankForm.label||"新帳號"});}
  async function deleteBankAccount(account:any){requestBankAction({action:"delete",accountId:account.id,label:account.label+"（末五碼 "+String(account.account_number).slice(-5)+"）"});}
  async function confirmBankAction(){
    if(bankActionBusy||!bankPassword||!bankAction)return;
    setBankActionBusy(true);setBankActionError("");
    try{
      const response=await fetch('/api/staff/bank-accounts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...bankAction,password:bankPassword})}),result=await response.json();
      setBankPassword("");if(!response.ok)throw Error(result.error||"帳號更新失敗");
      setBankAction(null);setBankEditorOpen(false);await load();
    }catch(e){setBankPassword("");setBankActionError(e instanceof Error?e.message:"帳號更新失敗");}finally{setBankActionBusy(false);}
  }
  async function openLineAdminFromProfile(customer:any) {
    const name=String(customer?.line_display_name||"").trim();
    if(!name)return alert("此用戶沒有 LINE 名稱可複製");

    // 先同步開分頁，避免 await clipboard 後被瀏覽器當成非使用者操作而擋掉 popup。
    const lineTab=window.open("https://chat.line.biz/U7fdf75a6ae75028c4aa102f6b4ebbc7d/","_blank");
    if(lineTab) lineTab.opener=null;

    let copied=false;
    try { await navigator.clipboard.writeText(name); copied=true; } catch {
      try {
        const input=document.createElement("textarea");input.value=name;input.style.position="fixed";input.style.opacity="0";document.body.appendChild(input);input.select();copied=document.execCommand("copy");input.remove();
      } catch {}
    }
    setProfileCopyToast(copied?`已複製 LINE 名稱：${name}`:`請手動複製 LINE 名稱：${name}`);
    window.setTimeout(()=>setProfileCopyToast(""),2600);
    if(!lineTab) window.alert("瀏覽器阻擋了新分頁，請允許此網站開啟彈出式視窗後再試一次。");
  }
  async function generateDocument(x:any,createMode:"replace"|"new"="replace",confirmedTeacherEdit=false){
    const exists=sheetLinks(x).length>0;
    if(exists&&createMode==="replace"&&!confirmedTeacherEdit){
      const checkResponse=await staffPost({action:"check_document_edited",bookingNo:x.booking_no}),check=await checkResponse.json();
      if(!checkResponse.ok)return alert(check.error||"無法檢查諮詢單狀態");
      if(check.teacherEdited){setDocumentRebuild(null);setTeacherOverwrite(x);setOverwritePhrase("");return}
    }
    setDocumentRebuild(null);
    setGeneratingDocument(x.booking_no);
    try{
      const response=await staffPost({action:"generate_document",bookingNo:x.booking_no,force:exists,createMode,submissionId:x._submissionId}),result=await response.json();
      if(!response.ok)throw new Error(result.error||"建立文件失敗");
      const lineName=x.customers?.line_display_name||"LINE 用戶";
      const customerName=x.customers?.full_name||"未填姓名";
      const documentNumber=consultationNumberFor(x),documentLabel=[documentNumber,`${lineName}．${customerName}`].filter(Boolean).join("｜");
      alert(createMode==="new"?`【${documentLabel}】新諮詢單已建立，連結已更新。`:exists?`【${documentLabel}】諮詢單已重新建立`:`【${documentLabel}】諮詢單已建立完成。`);
      await load();
    }catch(error){alert(error instanceof Error?error.message:"建立文件失敗")}finally{setGeneratingDocument("")}
  }
  async function saveDocumentLink(){
    if(!documentLinkEdit||!documentLinkValue.trim())return alert("請貼上 Google 文件連結");
    const response=await staffPost({action:"change_document_link",bookingNo:documentLinkEdit.booking_no,documentUrl:documentLinkValue.trim()}),result=await response.json();
    if(!response.ok)return alert(result.error||"更改連結失敗");
    setDocumentLinkEdit(null);setDocumentLinkValue("");await load();alert("諮詢單連結已更新");
  }
  function documentActions(x:any,showNumber=showDocumentNumber,showReply=true){
    const noteButton=<SpecialNoteButton booking={x} onClick={()=>setSpecialNoteTarget(x)}/>;
    if(!isComplete(x))return <span className="consultationSheetLinks"><span className="sheetPending">—</span>{noteButton}</span>;
    const links=sheetLinks(x),busy=generatingDocument===x.booking_no;
    return <span className="consultationSheetLinks">
      <button className="consultationSheetLink documentGenerateButton" disabled={busy} onClick={()=>links.length&&asArray(x.data_submissions).length>1?setDocumentVersionPicker(x):links.length?setDocumentRebuild(x):generateDocument(x)} title={links.length?"重新建立諮詢單":"建立諮詢單"} aria-label={links.length?"重新建立諮詢單":"建立諮詢單"}>{busy?"…":"📄"}</button>
      <button className="consultationSheetLink documentRelinkButton" onClick={()=>{setDocumentLinkEdit(x);setDocumentLinkValue(links[0]?.consultation_url||"")}} title="更改為現有 Google 文件連結" aria-label="更改諮詢單連結">🔄</button>
      {noteButton}
      {links.map((detail:any)=><a key={detail.id} className="consultationSheetLink consultationDocumentLink" href={detail.consultation_url} target="_blank" rel="noreferrer" title={`開啟：${detail.item_title}`} aria-label={`開啟${detail.item_title}諮詢單`}>🔗{showNumber&&<small>{consultationNumberFor(x)}</small>}</a>)}
    </span>
  }
  function consultationNumberFor(booking:any){
    if(booking.consultation_methods?.code==="video")return "";
    const docs=rows.filter((row:any)=>row.consultation_methods?.code!=="video").flatMap((row:any)=>asArray(row.booking_details).filter((detail:any)=>detail.google_document_id).map((detail:any)=>({id:detail.google_document_id,created:detail.google_document_created_at||row.created_at}))).filter((doc:any,index:number,all:any[])=>all.findIndex((candidate:any)=>candidate.id===doc.id)===index).sort((a:any,b:any)=>String(a.created).localeCompare(String(b.created)));
    const documentId=asArray(booking.booking_details).find((detail:any)=>detail.google_document_id)?.google_document_id;
    const position=docs.findIndex((doc:any)=>doc.id===documentId)+1;
    if(position<1)return "";
    const base=`${String.fromCharCode(65+Math.floor((position-1)/99))}${String(((position-1)%99)+1).padStart(2,"0")}`;
    const date=new Date(reportedPaymentAt(booking)||booking.created_at||Date.now());
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit"}).formatToParts(date);
    const year=parts.find((part)=>part.type==="year")?.value||String(taipeiYear(date));
    const month=parts.find((part)=>part.type==="month")?.value||taipeiDateKey(date).slice(5,7);
    return `${base}.${year}${month}`;
  }
  async function openAnswerEditor(latestBase:any,fallbackIds:string[]){
    const response=await staffPost({action:"get_answer",answerId:latestBase.answerId}),result=await response.json();
    if(!response.ok)return alert(result.error||"讀取最新問事資料失敗");
    const answer=result.answer||{},participantIds=asArray(answer.booking_answer_participants).sort((a:any,b:any)=>(a.position||0)-(b.position||0)).map((participant:any)=>participant.profile_id).filter(Boolean);
    const orderedIds=[answer.profile_id,...participantIds].filter((id:string,index:number,all:string[])=>Boolean(id)&&all.indexOf(id)===index);
    setAnswerEditor({...latestBase,targetProfileId:answer.profile_id||orderedIds[0]||fallbackIds[0]||latestBase.id,targetProfileIds:orderedIds.length?orderedIds:fallbackIds,questions:asArray(answer.questions),extra_data:answer.extra_data||{}});
  }
  async function savePrice(){
    if(!priceEdit)return;
    if(priceEdit.payment_status==="paid")return alert("已付款訂單不能修改金額");
    const amount=Number(priceValue.replace(/,/g,""));
    if(!Number.isInteger(amount)||amount<0)return alert("請輸入正確的整數金額");
    if(!confirm(`是否確認將訂單 ${priceEdit.booking_no} 的總金額修改為 NT$ ${amount.toLocaleString("en-US")}？`))return;
    const response=await staffPost({action:"update_price",bookingNo:priceEdit.booking_no,totalPrice:amount}),result=await response.json();
    if(!response.ok)return alert(result.error||"修改價格失敗");
    setPriceEdit(null);setPriceValue("");setEditing(null);await load();alert("訂單價格已更新，並已發送 LINE 通知");
  }
  async function markManualResult(booking:any) {
    if(manualResultBusy || !window.confirm(`確認已將 ${booking.customers?.full_name||booking.customers?.line_display_name||"此用戶"} 的諮詢結果手動回傳？\n訂單：${booking.booking_no}\n註記後會移出待處理區，不會另外發送訊息。`))return;
    setManualResultBusy(true);
    try {
      const response=await staffPost({action:"mark_manual_result",bookingNo:booking.booking_no}),result=await response.json();
      if(!response.ok)throw Error(result.error||"更新失敗");
      loadSequence.current++;
      setRows(current=>current.map(row=>row.id===booking.id||row.booking_no===booking.booking_no?{...row,consultation_result_manual_at:result.manualAt||row.consultation_result_manual_at,consultation_result_returned_at:result.returnedAt||row.consultation_result_returned_at,consultation_result_detected_at:result.detectedAt||row.consultation_result_detected_at}:row));
      await load();
    } catch(error){alert(error instanceof Error?error.message:"更新失敗");}
    finally{setManualResultBusy(false);}
  }
  function submissionStatus(booking:any) {
    return <SubmissionStatus booking={booking} onView={openReturnedData} onMissing={setSubmissionActions}/>;
  }
  async function load(refreshBookingNo?:string){
    const sequence=++loadSequence.current;loadAbort.current?.abort();const controller=new AbortController();loadAbort.current=controller;
    const active=()=>sequence===loadSequence.current&&!controller.signal.aborted;let priorityLoaded=false;
    backgroundInFlight.current=true;setPriorityLoading(true);setPriorityFailed(false);setHistorySyncLoading(false);setBookingsLoading(true);setHistoryLoading(true);setHistoryError('');setError('');setResultSyncWarning('');
    try{
      await loadStaffBookingsProgressively({fetch:(...args)=>fetch(...args),signal:controller.signal,active,refreshBookingNo,
        onPage:(bookings,first)=>{if(!active())return;setRows(current=>mergeStaffBookingPages(current,bookings));setPendingPriorityRows(current=>mergeStaffBookingPages(current,bookings));if(first)setBookingsLoading(false)},
        onPriorityPage:bookings=>{if(!active())return;setPendingPriorityRows(current=>mergeStaffBookingPages(current,bookings));setRows(current=>mergeStaffBookingPages(current,bookings.filter(row=>current.some(old=>old.id===row.id))))},
        onPriorityComplete:()=>{if(active()){priorityLoaded=true;setPriorityLoading(false)}},onHistoryComplete:()=>{if(active()){setHistoryLoading(false);setHistorySyncLoading(true)}},
        onMetadata:j=>{if(!active())return;setManualCustomers(j.customers||[]);setCustomerProfiles(j.consultationProfiles||[]);setPaymentSettings(j.paymentSettings||null);setBankAccounts(j.bankAccounts||[])},
        onSync:updates=>{if(!active())return;const patches=new Map(updates.map(row=>[row.id,row]));setRows(current=>mergeReturnedBookings(current,current.map(row=>patches.has(row.id)?{...row,...patches.get(row.id)}:row)));setPendingPriorityRows(current=>mergeReturnedBookings(current,current.map(row=>patches.has(row.id)?{...row,...patches.get(row.id)}:row)))},
        onProgress:count=>{if(active())setHistoryCount(count)},onComplete:()=>{if(active()){backgroundInFlight.current=false;setHistoryLoading(false);setHistorySyncLoading(false)}},
        onWarning:message=>{if(active())setResultSyncWarning(message)},
        onBackgroundError:message=>{if(active()){backgroundInFlight.current=false;setPriorityLoading(false);setPriorityFailed(!priorityLoaded);setHistorySyncLoading(false);setHistoryLoading(false);setHistoryError(message)}},
      });
    }catch(error){if(active()){backgroundInFlight.current=false;setPriorityLoading(false);setPriorityFailed(true);setHistorySyncLoading(false);setError(error instanceof Error?error.message:'訂單讀取失敗，請稍後重試');setHistoryLoading(false)}}
    finally{if(active())setBookingsLoading(false)}
  }
  useEffect(()=>{
    const media=window.matchMedia("(max-width:760px)");
    const update=()=>{setStaffMobile(media.matches);setTextPage(1);setVideoPage(1);};
    update();media.addEventListener("change",update);return()=>media.removeEventListener("change",update);
  },[]);
  useEffect(()=>setVideoPage(1),[videoStatusFilter,videoDataFilter,videoSortBy,videoCustomerSearch,videoBookingSearch,videoDateFrom,videoDateTo,selectedDate,showUpcomingVideo,showNewVideo]);
  useEffect(()=>{const focus=()=>{if(document.visibilityState==="visible"&&!backgroundInFlight.current)void load();},returned=()=>{if(document.visibilityState==="visible")void load();};window.addEventListener("focus",focus);window.addEventListener("rsao-consultation-returned",returned);return()=>{window.removeEventListener("focus",focus);window.removeEventListener("rsao-consultation-returned",returned);};},[]);
  useEffect(() => {
    const saved=localStorage.getItem("lin_a_sao_staff_password");if(saved){setPassword(saved);setRememberPassword(true)}
    const savedSort=localStorage.getItem("lin_a_sao_staff_paid_sort");if(savedSort==="paid_asc"||savedSort==="paid_desc")setSortBy(savedSort);
    try{setSavedMessages(JSON.parse(localStorage.getItem("lin_a_sao_staff_line_messages")||"[]"))}catch{}
    load();
    fetch("/api/catalog")
      .then((r) => r.json())
      .then((j) => {setItems(j.items || []);setMethods(j.methods || [])});
  }, []);
  useEffect(() => {
    const params=new URLSearchParams(window.location.search),bookingNo=params.get("quickReplyBookingNo")||"",documentId=params.get("quickReplyDocumentId")||"";
    if(!bookingNo||!documentId)return;
    window.location.replace(`/staff/quick-reply?bookingNo=${encodeURIComponent(bookingNo)}&documentId=${encodeURIComponent(documentId)}`);
  }, []);
  useEffect(() => {
    setTextPage(1);
  }, [statusFilter, dataFilter, sortBy, customerSearch, bookingSearch, documentSearch, textDateFrom, textDateTo, textPageSize]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || paymentActionBusy) return;
      if (paymentActions) return setPaymentActions(null);
      if (teacherOverwrite) return setTeacherOverwrite(null);
      if (documentVersionPicker) return setDocumentVersionPicker(null);
      if (documentRebuild) return setDocumentRebuild(null);
      if (documentLinkEdit) return setDocumentLinkEdit(null);
      if (lineContact) return setLineContact(null);
      if (priceEdit) return setPriceEdit(null);
      if (addPicker) return setAddPicker(null);
      if (editing) return setEditing(null);
      if (manualOpen) return setManualOpen(false);
      if (dataBooking) { setDataBooking(null); setDataView([]); return; }
      if (userView) return setUserView(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paymentActions,paymentActionBusy,teacherOverwrite,documentVersionPicker,documentRebuild,documentLinkEdit,lineContact,priceEdit,addPicker,editing,manualOpen,dataBooking,userView]);
  function toggleManualItem(item:any,checked:boolean){
    setManualCustomTotal(null);
    setManualLines(value=>checked?[...value,{itemId:item.id,subId:item.sub_items?.length===1?item.sub_items[0].id:"",qty:1}]:value.filter(line=>line.itemId!==item.id));
  }
  function openReturnedData(booking:any){
    const submitted=returnedData(booking),customerId=booking.customers?.id;
    const savedProfiles=customerProfiles.filter((profile:any)=>profile.customer_id===customerId).map((profile:any)=>({...profile,answerId:null,questions:[],extra_data:{},item_code:"",item_title:"",sub_items:[]}));
    const merged=[...submitted,...savedProfiles].filter((entry:any,index:number,all:any[])=>entry?.id&&all.findIndex((candidate:any)=>candidate.id===entry.id&&candidate.answerId===entry.answerId)===index);
    setSelectedSubmission(null);setDataViewMode("menu");setDataView(merged);setDataBooking(booking);
  }
  async function createManualBooking(){
    if(!manualCustomerId)return alert("請選擇用戶");
    if(!manualLines.length)return alert("請至少選擇一個諮詢項目");
    if(manualMethod==="video"&&(!manualVideoDay||!manualVideoTime))return alert("請選擇完整的視訊日期與時間");
    const missing=manualLines.find(line=>items.find(item=>item.id===line.itemId)?.option_mode==="single_required"&&!line.subId);
    if(missing)return alert(`請完成「${items.find(item=>item.id===missing.itemId)?.title||"諮詢項目"}」的子項目選擇`);
    setManualSaving(true);
    try{
      const manualVideoDate=manualMethod==="video"?`${manualVideoYear}-${manualVideoMonth}-${manualVideoDay.padStart(2,"0")}`:"",
        slotStart=manualMethod==="video"?`${manualVideoDate}T${manualVideoTime}:00+08:00`:(manualSlotStart?`${manualSlotStart}:00+08:00`:null),
        response=await staffPost({action:"create_manual_booking",customerId:manualCustomerId,methodCode:manualMethod,slotStart,lines:manualLines,totalPrice:manualTotal,notifyPayment:manualNotifyPayment}),result=await response.json();
      if(!response.ok)throw new Error(result.error||"建立預約失敗");
      alert(`預約已建立\n訂單編號：${result.bookingNo}\n${result.paymentNotified?"已傳送付款資訊給用戶":"未傳送付款資訊；可在訂單設為已付款後，通知用戶填寫資料"}`);
      setManualOpen(false);setManualCustomerId("");setManualSlotStart("");setManualVideoDay("");setManualVideoTime("");setManualLines([]);setManualCustomTotal(null);setManualNotifyPayment(true);await load();
    }catch(error){alert(error instanceof Error?error.message:"建立預約失敗")}finally{setManualSaving(false)}
  }
  async function sendLineContact(message:string,action:"text"|"video_reminder"="text"){
    if(!lineContact)return;
    if(action==="text"&&!message.trim())return alert("請輸入要傳送的內容");
    const response=await fetch("/api/staff/line-contact",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({lineUserId:lineContact.line_user_id,message:message.trim(),action,bookingNo:lineContact._booking?.booking_no})}),result=await response.json();
    if(!response.ok)return alert(result.error||"訊息傳送失敗");
    alert(action==="video_reminder"?"視訊提醒已傳送":"LINE 訊息已傳送");setVideoReminderConfirm(false);setLineContact(null);setLineMessage("");setEditingSavedMessage(null);
  }
  function saveLineMessage(){
    const value=lineMessage.trim();if(!value)return alert("請先輸入訊息內容");
    const next=editingSavedMessage===null?[value,...savedMessages.filter(x=>x!==value)].slice(0,12):savedMessages.map((x,index)=>index===editingSavedMessage?value:x);
    setSavedMessages(next);localStorage.setItem("lin_a_sao_staff_line_messages",JSON.stringify(next));setEditingSavedMessage(null);alert("自訂訊息已儲存");
  }
  function deleteLineMessage(index:number){
    if(!confirm("確定刪除這則自訂訊息嗎？刪除後無法復原。"))return;
    const next=savedMessages.filter((_,messageIndex)=>messageIndex!==index);setSavedMessages(next);localStorage.setItem("lin_a_sao_staff_line_messages",JSON.stringify(next));
    if(editingSavedMessage===index){setEditingSavedMessage(null);setLineMessage("")}
  }
  async function login() {
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, remember: rememberPassword }),
    });
    if (r.ok) {
      if(rememberPassword)localStorage.setItem("lin_a_sao_staff_password",password);else localStorage.removeItem("lin_a_sao_staff_password");
      setError("");
      load();
    } else {
      window.alert("⚠️ 登入失敗\n\n管理密碼錯誤，請重新輸入。");
      setError("未登入");
    }
  }
  async function remind(no: string, customer?: any, reopen = false) {
    const displayName = customer?.line_display_name || "LINE 用戶",
      fullName = customer?.full_name || "尚未填寫姓名";
    if(customer&&!confirm(reopen ? `是否確定 LINE 通知 ${displayName} (${fullName}) 重新填寫資料？` : `是否確定發送 LINE 通知 ${displayName} (${fullName}) 填寫資料？`))return;
    if (reopen) setResendingData(true);
    const r = await fetch("/api/staff/remind", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bookingNo: no, reopen }),
    });
    const result = await r.json().catch(() => ({}));
    if (reopen) setResendingData(false);
    if (!r.ok) return alert(result.error || "發送失敗");
    if (reopen) {
      setDataView([]); setDataBooking(null); await load();
      alert("已重新開放填寫，並發送 LINE 通知");
      return;
    }
    alert("已發送提醒");
  }
  async function changePaymentState(action:"cancel_booking"|"manual_refund"|"mark_paid"){
    if(!paymentActions)return;
    const label=action==="cancel_booking"?"取消訂單":action==="manual_refund"?"手動退款":"手動付款";
    setPaymentActionBusy(true);
    try{
      const r=await staffPost({bookingNo:paymentActions.booking_no,action}),j=await r.json();
      if(!r.ok)throw new Error(j.error||`${label}失敗`);
      setPaymentActions(null);setEditing(null);await load(paymentActions.booking_no);
      alert(action==="manual_refund"?(j.lineNotified?"已更新為手動退款，並已傳送取消 LINE 訊息":`已更新為手動退款，但 LINE 訊息未送出：${j.lineError||"請檢查 LINE 設定"}`):`${label}完成`);
    }catch(error){alert(error instanceof Error?error.message:`${label}失敗`)}finally{setPaymentActionBusy(false)}
  }
  async function markPaid(no: string) {
    if (!confirm("確定已收到這筆款項，並將訂單標記為已付款嗎？")) return;
    const r = await fetch("/api/staff/bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bookingNo: no, action: "mark_paid" }) });
    const j = await r.json();
    if (!r.ok) return alert(j.error || "設定失敗");
    setEditing(null); await load();
    alert(j.lineNotified ? "已標記為手動收款，並已傳送已付款 LINE 訊息" : `已標記為手動收款，但 LINE 訊息未送出：${j.lineError || "請檢查 LINE 設定"}`);
  }
  async function resendPayment(no:string,deadlineMode?:string){
    if(!deadlineMode){setResendChoice(no);return;}
    if(paymentActionBusy)return;
    setPaymentActionBusy(true);
    try{const r=await staffPost({bookingNo:no,action:"resend_payment",deadlineMode}),j=await r.json();if(!r.ok)throw Error(j.error||"傳送失敗");setResendChoice(null);setPaymentActions(null);await load();alert(`已再次傳送付款訊息，期限：${new Date(j.expiresAt).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"})}`);}
    catch(error){alert(error instanceof Error?error.message:"傳送失敗")}finally{setPaymentActionBusy(false)}
  }
  async function retryPaymentNotification(no:string){
    setPaymentActionBusy(true);
    try{const r=await staffPost({bookingNo:no,action:"retry_payment_notification"}),j=await r.json();if(!r.ok)throw Error(j.error||"重試失敗");setPaymentActions(null);await load();alert(j.sent?"填單訊息已成功送出":j.queued?"仍無法送出，已保留在重試佇列":j.error||"訊息未送出");}
    catch(error){alert(error instanceof Error?error.message:"重試失敗")}finally{setPaymentActionBusy(false)}
  }
  async function saveReturned() {
    if(!returnedEdit?.id)return;
    if(!confirm("是否確認要修改用戶資料並儲存？"))return;
    const r=await fetch("/api/staff/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"update_consultation_profile",profileId:returnedEdit.id,answerId:returnedEdit.answerId,profile:returnedEdit,questions:returnedEdit.questions||[]})});
    const j=await r.json(); if(!r.ok)return alert(j.error||"儲存失敗"); alert("資料已更新");setReturnedEdit(null);setDataView([]);await load();
  }
  async function saveProfileEditor() {
    if(!confirm("是否確認要修改用戶資料並儲存？"))return;
    const action=profileEditor.submissionId?"update_submission_profile":"update_consultation_profile";
    const r=await fetch("/api/staff/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,submissionId:profileEditor.submissionId,profileId:profileEditor.id,profile:profileEditor})}),j=await r.json();if(!r.ok)return alert(j.error||"儲存失敗");alert("用戶資料已更新");setProfileEditor(null);setSelectedSubmission(null);setDataView([]);await load();
  }
  async function saveAnswerEditor() {
    if(!confirm("是否確認要修改問事資料並儲存？"))return;
    const action=answerEditor.submissionId?"update_submission_answer":"update_answer";
    const r=await fetch("/api/staff/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,submissionId:answerEditor.submissionId,answerId:answerEditor.answerId,profileId:answerEditor.targetProfileId,profileIds:answerEditor.targetProfileIds,questions:answerEditor.questions,extraData:answerEditor.extra_data||{}})}),j=await r.json();if(!r.ok)return alert(j.error||"儲存失敗");alert("問事資料已更新");setAnswerEditor(null);setSelectedSubmission(null);setDataView([]);await load();
  }
  const filtered = useMemo(() => {
      const result = rows.filter((x) => {
        if (statusFilter !== "all" && statusKey(x) !== statusFilter)
          return false;
        if (dataFilter !== "all") {
          if (x.payment_status !== "paid") return false;
          if (dataFilter === "returned" && !isComplete(x)) return false;
          if (dataFilter === "missing" && isComplete(x)) return false;
        }
        if(x.consultation_methods?.code === "text"){
          const customerQuery=customerSearch.trim().toLocaleLowerCase();
          const bookingQuery=bookingSearch.trim().toLocaleLowerCase();
          const documentQuery=documentSearch.trim().toLocaleLowerCase();
          const customerValue=`${x.customers?.line_display_name||""} ${x.customers?.full_name||""}`.toLocaleLowerCase();
          if(customerQuery&&!customerValue.includes(customerQuery))return false;
          if(bookingQuery&&!String(x.booking_no||"").toLocaleLowerCase().includes(bookingQuery))return false;
          if(documentQuery&&!consultationNumberFor(x).toLocaleLowerCase().includes(documentQuery))return false;
          const paidDate=key(reportedPaymentAt(x)||x.created_at);
          if(textDateFrom&&paidDate<textDateFrom)return false;
          if(textDateTo&&paidDate>textDateTo)return false;
        }
        return true;
      });
      return result.sort((a, b) => {
        const av = reportedPaymentAt(a) || a.created_at,
          bv = reportedPaymentAt(b) || b.created_at,
          comparison=String(av).localeCompare(String(bv));
        return sortBy==="paid_asc"?comparison:-comparison;
      });
    }, [rows, statusFilter, dataFilter, sortBy, customerSearch, bookingSearch, documentSearch, textDateFrom, textDateTo]),
    video = useMemo(() => {
      const result=rows.filter((x)=>{
        if(x.consultation_methods?.code!=="video")return false;
        if(videoStatusFilter!=="all"&&statusKey(x)!==videoStatusFilter)return false;
        if(videoDataFilter!=="all"){
          if(x.payment_status!=="paid")return false;
          if(videoDataFilter==="returned"&&!isComplete(x))return false;
          if(videoDataFilter==="missing"&&isComplete(x))return false;
        }
        const customerQuery=videoCustomerSearch.trim().toLocaleLowerCase();
        const bookingQuery=videoBookingSearch.trim().toLocaleLowerCase();
        const customerValue=`${x.customers?.line_display_name||""} ${x.customers?.full_name||""}`.toLocaleLowerCase();
        if(customerQuery&&!customerValue.includes(customerQuery))return false;
        if(bookingQuery&&!String(x.booking_no||"").toLocaleLowerCase().includes(bookingQuery))return false;
        const paidDate=key(reportedPaymentAt(x)||x.created_at);
        if(videoDateFrom&&paidDate<videoDateFrom)return false;
        if(videoDateTo&&paidDate>videoDateTo)return false;
        return true;
      });
      return result.sort((a,b)=>{
        const comparison=String(reportedPaymentAt(a)||a.created_at).localeCompare(String(reportedPaymentAt(b)||b.created_at));
        return videoSortBy==="paid_asc"?comparison:-comparison;
      });
    },[rows,videoStatusFilter,videoDataFilter,videoSortBy,videoCustomerSearch,videoBookingSearch,videoDateFrom,videoDateTo]),
    text = useMemo(
      () => filtered.filter((x) => x.consultation_methods?.code === "text"),
      [filtered],
    ),
    effectiveTextPageSize=staffMobile?5:textPageSize,
    textPageCount = Math.max(1, Math.ceil(text.length / effectiveTextPageSize)),
    visibleText = text.slice((Math.min(textPage,textPageCount) - 1) * effectiveTextPageSize, Math.min(textPage,textPageCount) * effectiveTextPageSize),
    bookedDates = new Set(
      video.filter((x) => x.slot_start).map((x) => key(x.slot_start)),
    ),
    daily = video.filter((x) => {
      if (!x.slot_start) return false;
      const slotTime = new Date(x.slot_start).getTime();
       if (showUpcomingVideo) return statusKey(x) === "paid" && slotTime >= Date.now();
      if (showNewVideo) {
         const twoWeeksAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
         const createdTime = new Date(x.created_at).getTime();
         return createdTime >= twoWeeksAgo && createdTime <= Date.now();
      }
      return key(x.slot_start) === selectedDate;
    })
      .sort((a,b)=>new Date(a.slot_start).getTime()-new Date(b.slot_start).getTime()),
    cal = useMemo(() => {
      const [y, m] = month.split("-").map(Number),
        pad = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7,
        n = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return [
        ...Array(pad).fill(null),
        ...Array.from(
          { length: n },
          (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
        ),
      ];
    }, [month]);
  const videoPageCount=Math.max(1,Math.ceil(daily.length/5));
  const visibleDaily=staffMobile?daily.slice((Math.min(videoPage,videoPageCount)-1)*5,Math.min(videoPage,videoPageCount)*5):daily;
  const isRevenueBooking=revenueBookingEligible;
  const textRevenue=text.filter(isRevenueBooking).reduce((sum:number,booking:any)=>sum+Number(booking.total_price||0),0);
  const videoRevenue=video.filter(isRevenueBooking).reduce((sum:number,booking:any)=>{
    const amount=Number(booking.total_price||0),base=excludeVideoBase?Number(booking.consultation_methods?.base_price||0):0;
    return sum+Math.max(0,amount-base);
  },0);
  const textRevenueCount=text.filter(isRevenueBooking).length,videoRevenueCount=video.filter(isRevenueBooking).length;
  function openEdit(x: any) {
    setEditing(x);
    setEditTime(x.slot_start ? taipeiDateTimeInput(x.slot_start) : "");
    setEditLines(
      (x.booking_details || []).map((d: any) => ({
        lineKey: d.id,
        itemId: d.item_id,
        subId: d.booking_detail_sub_items?.[0]?.sub_item_id || "",
        qty: d.quantity || 1,
      })),
    );
  }
  function qty(itemId: string, amount: number, lineKey?: string) {
    setEditLines((v) => {
      const old = lineKey
        ? v.find((x) => x.lineKey === lineKey)
        : v.find((x) => x.itemId === itemId && !x.subId);
      if (!old && amount > 0)
        return [
          ...v,
          { lineKey: crypto.randomUUID(), itemId, subId: "", qty: 1 },
        ];
      if (!old) return v;
      const n = old.qty + amount;
      return n < 1
        ? v.filter((x) => x.lineKey !== old.lineKey)
        : v.map((x) => (x.lineKey === old.lineKey ? { ...x, qty: n } : x));
    });
  }
  function startAdd(item: any) {
    if (!item.sub_items?.length) return qty(item.id, 1);
    setPickedSubId("");
    setAddPicker(item);
  }
  function confirmAdd() {
    if (!pickedSubId) return alert("請先選擇子項目");
    setEditLines((value) => {
      const old = value.find(
        (line) => line.itemId === addPicker.id && line.subId === pickedSubId,
      );
      return old
        ? value.map((line) =>
            line.lineKey === old.lineKey
              ? { ...line, subId: pickedSubId, qty: line.qty + 1 }
              : line,
          )
        : [
            ...value,
            {
              lineKey: crypto.randomUUID(),
              itemId: addPicker.id,
              subId: pickedSubId,
              qty: 1,
            },
          ];
    });
    setAddPicker(null);
  }
  async function saveEdit() {
    if (!editLines.length) return alert("請至少選擇一個項目");
    if (
      editLines.some(
        (l) =>
          items.find((i) => i.id === l.itemId)?.sub_items?.length && !l.subId,
      )
    )
      return alert("請完成子項目選擇");
    const r = await fetch("/api/staff/bookings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bookingNo: editing.booking_no,
        slotStart: editTime ? `${editTime}:00+08:00` : null,
        lines: editLines,
      }),
    });
    if (r.ok) {
      setEditing(null);
      load();
      alert("已儲存並發送 LINE 變更通知");
    } else alert((await r.json()).error);
  }
  const filteredManualCustomers = useMemo(() => {
    const keyword = manualUserSearch.trim().toLocaleLowerCase("zh-TW");
    if (!keyword) return manualCustomers;
    return manualCustomers.filter((customer) =>
      `${customer.line_display_name || ""} ${customer.full_name || ""}`
        .toLocaleLowerCase("zh-TW")
        .includes(keyword),
    );
  }, [manualCustomers, manualUserSearch]);
  const manualUserPageCount=Math.max(1,Math.min(5,Math.ceil(filteredManualCustomers.length/5)));
  const visibleManualCustomers=filteredManualCustomers.slice((Math.min(manualUserPage,manualUserPageCount)-1)*5,Math.min(manualUserPage,manualUserPageCount)*5);
  const manualCalculatedTotal=useMemo(()=>{
    const base=Number(methods.find(method=>method.code===manualMethod)?.base_price||0);
    return manualLines.reduce((sum,line)=>{
      const item=items.find(candidate=>candidate.id===line.itemId),sub=item?.sub_items?.find((candidate:any)=>candidate.id===line.subId);
      return sum+Number(sub?.price??item?.price??0)*Math.max(1,Number(line.qty)||1);
    },base);
  },[items,methods,manualLines,manualMethod]);
  const manualTotal=manualCustomTotal??manualCalculatedTotal;
  if (error === "未登入")
    return (
      <main className="adminLogin staffLogin"><div>
        <h1>預約工作後台</h1>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="管理密碼"
        />
        <label className="rememberStaff"><input type="checkbox" checked={rememberPassword} onChange={e=>setRememberPassword(e.target.checked)}/> 記住我的密碼</label><button onClick={login}>登入</button></div>
      </main>
    );
  return (
    <main className={`staffPage returned-edit-${returnedEditMode}`}>
      {specialNoteTarget&&<SpecialNoteDialog key={specialNoteTarget.id||specialNoteTarget.booking_no} booking={specialNoteTarget} onClose={()=>setSpecialNoteTarget(null)} onSaved={note=>{loadSequence.current++;setRows(current=>current.map(row=>row.booking_no===specialNoteTarget.booking_no?{...row,special_note:note}:row));setSpecialNoteTarget(null);void load();}}/>}
      {submissionActions&&<div className="modalBackdrop"><div className="modal" role="dialog" aria-modal="true" aria-label="資料回傳操作"><h2>資料回傳</h2><p>{submissionActions.customers?.full_name}・{submissionActions.booking_no}</p><p>若已在 LINE 收到問事資料，請選「已手動回傳」，系統便不再催填。</p><div className="returnedEditActions"><button disabled={submissionBusy} onClick={()=>{const x=submissionActions;setSubmissionActions(null);void remind(x.booking_no,x.customers)}}>發送填寫通知</button><button disabled={submissionBusy} onClick={async()=>{setSubmissionBusy(true);try{const r=await staffPost({action:"mark_manual_submission",bookingNo:submissionActions.booking_no}),data=await r.json();if(!r.ok)throw Error(data.error||"更新失敗");setSubmissionActions(null);await load()}catch(e){alert(e instanceof Error?e.message:"更新失敗")}finally{setSubmissionBusy(false)}}}>已手動回傳</button><button className="cancel" disabled={submissionBusy} onClick={()=>setSubmissionActions(null)}>取消</button></div></div></div>}
      <div className="staffPageHeading"><h1>預約工作後台</h1><div className={`staffTools${staffToolsOpen?" isOpen":""}`}><button type="button" className="staffToolsToggle" aria-expanded={staffToolsOpen} aria-controls="staff-heading-actions" onClick={()=>setStaffToolsOpen(open=>!open)}><span>後台工具（4）</span><span>{staffToolsOpen?"收合":"展開"}</span></button><div id="staff-heading-actions" className="staffHeadingActions" role="navigation" aria-label="後台常用工具"><a className="consultationFolderButton" href="https://drive.google.com/drive/u/0/folders/1pihxwGH-FJtWPiCAwBcSvs65L603HVu-" target="_blank" rel="noreferrer">諮詢單</a><a className="lineAdminButton" href="https://chat.line.biz/U7fdf75a6ae75028c4aa102f6b4ebbc7d/" target="_blank" rel="noreferrer">官方LINE後台</a><a className="videoCalendarButton" href={(()=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"numeric",day:"numeric"}).formatToParts(new Date());const year=parts.find((part)=>part.type==="year")?.value||String(taipeiYear());const month=parts.find((part)=>part.type==="month")?.value||String(Number(taipeiDateKey().slice(5,7)));return `https://calendar.google.com/calendar/u/4/r/month/${year}/${Number(month)}/1`;})()} target="_blank" rel="noreferrer" aria-label="開啟本月視訊諮詢 Google 行事曆">視訊諮詢行事曆</a><button className="manualBookingEntry" onClick={()=>setManualOpen(true)}>＋ 手動建立預約</button></div></div></div>
      {paymentSettings&&<details className="staffPaymentControl"><summary><h2>目前付款方式</h2><strong>{paymentSettings.payment_mode==="bank_transfer"?"銀行轉帳":"藍新金流"}</strong><span><i>展開設定</i><i>收合設定</i></span></summary><div className="staffPaymentControlBody"><div className="paymentModeChoices">{[["bank_transfer","銀行轉帳"],["newebpay","藍新金流"]].map(([value,label])=><button key={value} className={paymentSettings.payment_mode===value?"active":""} onClick={()=>void changePaymentMode(value)}>{label}</button>)}</div><div className="bankAccountManager"><div className="bankAccountManagerTitle"><div><h3>收款帳號管理</h3><p>新增、修改、刪除及切換帳號，均須輸入管理密碼。舊訂單保留原收款資訊。</p></div><button type="button" onClick={()=>{setBankForm({label:"",bank_name:"",bank_code:"",branch_name:"",account_number:"",account_name:"",note:""});setBankEditorOpen(true);}}>＋新增收款帳號</button></div><div className="bankAccountList">{bankAccounts.map(account=><article key={account.id} className={account.id===paymentSettings.bank_account_key?"active":""}><div><b>{account.label}</b>{account.id===paymentSettings.bank_account_key&&<em>目前使用</em>}<p>{account.bank_name}（{account.bank_code}）{account.branch_name?` ${account.branch_name}`:""}　{account.account_number}</p><p>戶名：{account.account_name}</p></div><div><button onClick={()=>void selectBankAccount(account)} disabled={account.id===paymentSettings.bank_account_key}>{account.id===paymentSettings.bank_account_key?"使用中":"切換使用"}</button><button type="button" onClick={()=>{setBankForm({...account});setBankEditorOpen(true);}}>編輯</button><button type="button" disabled={account.id===paymentSettings.bank_account_key} onClick={()=>void deleteBankAccount(account)}>刪除</button></div></article>)}</div></div></div></details>}
      {bankEditorOpen&&<div className="modalBackdrop priorityModal" onClick={()=>setBankEditorOpen(false)}><div className="modal bankAccountEditor" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setBankEditorOpen(false)}>×</button><h2>{bankForm.id?"編輯收款帳號":"新增常用帳號"}</h2><div><label>帳號名稱<input value={bankForm.label||""} onChange={e=>setBankForm({...bankForm,label:e.target.value})} placeholder="例如：珮均常用帳號"/></label><label>銀行名稱<input value={bankForm.bank_name||""} onChange={e=>setBankForm({...bankForm,bank_name:e.target.value})} placeholder="例如：國泰世華"/></label><label>銀行代碼<input inputMode="numeric" maxLength={3} value={bankForm.bank_code||""} onChange={e=>setBankForm({...bankForm,bank_code:e.target.value.replace(/\D/g,"")})} placeholder="013"/></label><label>分行<input value={bankForm.branch_name||""} onChange={e=>setBankForm({...bankForm,branch_name:e.target.value})}/></label><label>銀行帳號<input inputMode="numeric" value={bankForm.account_number||""} onChange={e=>setBankForm({...bankForm,account_number:e.target.value.replace(/\s/g,"")})}/></label><label>戶名<input value={bankForm.account_name||""} onChange={e=>setBankForm({...bankForm,account_name:e.target.value})}/></label><label>備註<input value={bankForm.note||""} onChange={e=>setBankForm({...bankForm,note:e.target.value})} placeholder="例如：媽媽的帳號"/></label></div><button className="bankAccountSave" onClick={()=>void saveBankAccount()}>儲存帳號</button></div></div>}
      {bankAction&&<div className="modalBackdrop priorityModal bankPasswordBackdrop"><div className="modal bankPasswordModal" role="dialog" aria-modal="true" aria-labelledby="bankPasswordTitle"><h2 id="bankPasswordTitle">確認{bankAction.action==='delete'?'刪除':bankAction.action==='select'?'切換':'儲存'}收款帳號</h2><p>{bankAction.label}</p><p>請輸入收款帳號管理密碼（未另設時使用後台登入密碼）。</p><form onSubmit={event=>{event.preventDefault();void confirmBankAction();}}><label>管理密碼<input type="password" autoComplete="current-password" autoFocus value={bankPassword} disabled={bankActionBusy} onChange={e=>setBankPassword(e.target.value)}/></label>{bankActionError&&<p role="alert">{bankActionError}</p>}<button type="submit" disabled={!bankPassword||bankActionBusy}>{bankActionBusy?'驗證更新中…':'確認更新'}</button><button type="button" disabled={bankActionBusy} onClick={()=>{setBankPassword("");setBankAction(null);}}>取消</button></form></div></div>}
      {profileCopyToast&&<div className="profileCopyToast" role="status">✓ {profileCopyToast}</div>}
      {bookingsLoading ? <p className="staffLoadingStatus" role="status">正在載入預約資料…</p> : error && <div className="error" role="alert">{error}<button type="button" onClick={()=>void load()}>重新載入</button></div>}
      <MonthlyRevenue />
      {(historyLoading||historySyncLoading||historyError)&&<p role="status" className="staffHistoryLoading">{historyError?`背景資料尚未完整：${historyError}`:`下方先顯示近7天及即將到來的預約；${priorityLoading?"近14天待處理訂單優先載入中":historySyncLoading?"近14天待處理及歷史訂單已載入，回傳狀態背景同步中":"近14天待處理資料已優先載入，歷史待處理資料仍在載入，數量尚未完整"}（本次已讀取 ${historyCount} 筆）`}{historyError&&<button onClick={()=>void load()}>重試背景載入</button>}</p>}
      <PendingWork priorityFailed={priorityFailed} priorityLoading={priorityLoading} backgroundLoading={historyLoading||historySyncLoading||Boolean(historyError)} onPayment={setPaymentActions} bookings={pendingPriorityRows} submissionStatus={submissionStatus} onManualResult={markManualResult} manualBusy={manualResultBusy} onViewUser={x=>setUserView({...x.customers,_booking:x})} documentActions={x=>documentActions(x,false,false)} onRefresh={load} warning={bookingsLoading?"":resultSyncWarning} loading={bookingsLoading}/>
      <section className="staffBookingSection videoBookingSection">
        <h2 className="staffSectionTitle">視訊預約</h2>
        <div className="textBookingTools videoBookingTools">
          <div className="staffFilters staffPrimaryFilters">
            <label>訂單狀態<select value={videoStatusFilter} onChange={e=>setVideoStatusFilter(e.target.value)}><option value="all">全部</option><option value="paid">已付款</option><option value="pending">待付款</option><option value="cancelled">已取消</option><option value="expired">已失效</option></select></label>
            <label>資料回傳<select value={videoDataFilter} onChange={e=>setVideoDataFilter(e.target.value)}><option value="all">全部</option><option value="returned">已回傳</option><option value="missing">尚未回傳</option></select></label>
            <label>排序<select value={videoSortBy} onChange={e=>setVideoSortBy(e.target.value)}><option value="paid_desc">由新到舊</option><option value="paid_asc">由舊到新</option></select></label>
            <div className="staffSearchGroup" role="search" aria-label="搜尋視訊預約"><span className="staffSearchIcon" aria-hidden="true">⌕</span><label className="staffSearchField"><input value={videoCustomerSearch} onChange={e=>setVideoCustomerSearch(e.target.value)} placeholder="LINE名或姓名" aria-label="LINE名或姓名"/></label><label className="staffSearchField"><input value={videoBookingSearch} onChange={e=>setVideoBookingSearch(e.target.value)} placeholder="訂單編號" aria-label="訂單編號"/></label></div>
          </div>
          <div className="staffSecondaryFilters">
            <div className="staffDateRange"><b>付款日期</b><label><span>從</span><input type="date" value={videoDateFrom} onChange={e=>setVideoDateFrom(e.target.value)}/></label><label><span>到</span><input type="date" value={videoDateTo} min={videoDateFrom||undefined} onChange={e=>setVideoDateTo(e.target.value)}/></label>{(videoDateFrom||videoDateTo)&&<button onClick={()=>{setVideoDateFrom("");setVideoDateTo("")}}>清除日期</button>}</div>
            <div className="staffDisplayOptions"><b>表格顯示</b><label><input type="checkbox" checked={showVideoItems} onChange={e=>setShowVideoItems(e.target.checked)}/><span>預約項目</span></label><label><input type="checkbox" checked={showVideoAmount} onChange={e=>setShowVideoAmount(e.target.checked)}/><span>訂單金額</span></label><label><input type="checkbox" checked={showVideoReturn} onChange={e=>setShowVideoReturn(e.target.checked)}/><span>諮詢結果回傳</span></label></div>
          </div>
        </div>
        <div className="staffMonthNav">
          <button
            onClick={() => {
              setMonth(shiftMonth(month, -1));
              setSelectedDate("");
            }}
          >
            ‹
          </button>
          <b>{month.replace("-", " 年 ")} 月</b>
          <button
            onClick={() => {
              setMonth(shiftMonth(month, 1));
              setSelectedDate("");
            }}
          >
            ›
          </button>
        </div>
        <div className="staffCalendar">
          <div className="staffWeek">
            {["一", "二", "三", "四", "五", "六", "日"].map((d) => (
              <b key={d}>{d}</b>
            ))}
          </div>
          <div className="staffDays">
            {cal.map((d, i) =>
              d ? (
                <button
                  key={d}
                  disabled={!bookedDates.has(d)}
                  className={`${bookedDates.has(d) ? (d < key(new Date().toISOString()) ? "booked pastBooked" : "booked") : "empty"} ${selectedDate === d && !showUpcomingVideo && !showNewVideo ? "selected" : ""}`}
                  onClick={() => {setSelectedDate(d);setShowUpcomingVideo(false);setShowNewVideo(false)}}
                >
                  {Number(d.slice(-2))}
                </button>
              ) : (
                <span key={i} />
              ),
            )}
          </div>
        </div>
        <div className="videoViewToolbar">
          <button className={showUpcomingVideo?"active":""} onClick={()=>{setShowUpcomingVideo(true);setShowNewVideo(false);setSelectedDate("")}}>即將來臨的視訊</button>
          <button className={showNewVideo?"active":""} onClick={()=>{setShowNewVideo(true);setShowUpcomingVideo(false);setSelectedDate("")}}>查看新訂單</button>
        </div>
        {(selectedDate || showUpcomingVideo || showNewVideo) && (
          <div className="dailyBookings">
            <h3>目前顯示：{showUpcomingVideo?"即將來臨的視訊":showNewVideo?"兩週內的新訂單":selectedDate}</h3>
            <div className={`staffBookingTable ${showVideoReturn?"showResultReturn":""}`}>
              <div className="staffTableHead">
                <b>付款時間</b>
                <b>視訊時間</b>
                <b>用戶</b>
                <b>付款狀態</b>
                <b>資料回傳</b>
                <b>訂單編號</b>
                <b>操作</b>
                <b>諮詢單</b>
                {showVideoReturn&&<b>諮詢結果回傳</b>}
              </div>
              {visibleDaily.map((x) => {
                const complete = isComplete(x),
                  paid = x.payment_status === "paid",
                  status = statusText(x),
                  profiles = returnedData(x);
                return (
                  <article className={`staffTableRow ${new Date(x.slot_start).getTime()<Date.now()?"pastVideoRow":""}`} key={x.id} data-mobile-kind="video">
                    <span className="staffPaidTime" data-mobile-label="付款時間">{reportedPaymentAt(x) ? new Date(reportedPaymentAt(x)).toLocaleString("zh-TW", {timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}) : "尚未付款"}</span>
                    <span className="staffVideoTime" data-mobile-label="視訊時間">
                      {videoDateTimeText(x.slot_start)}
                    </span>
                    <button
                      className="customerButton"
                      onClick={() => setUserView({...x.customers,_booking:x})}
                     data-mobile-label="用戶">
                      {x.customers?.line_picture_url && (
                        <img src={x.customers.line_picture_url} alt="" />
                      )}
                      <span>{[x.customers?.line_display_name,x.customers?.full_name].filter(Boolean).join("｜")}</span>
                    </button>
                    <button className={`staffState staffStateButton ${statusKey(x)} ${x.transfer_status==="reported"?"transferWaiting":""}`} onClick={()=>setPaymentActions(x)} data-mobile-label="付款狀態"><span>{x.transfer_status==="reported"?paymentReviewSummary(x):x.status!=="cancelled"&&paid?`已付款｜${paymentMethodText(x)}`:status}</span>{showVideoAmount&&<small className="staffOrderAmount">${Number(x.total_price||0).toLocaleString("en-US")}</small>}</button>
                    <div data-mobile-label="問事資料">{submissionStatus(x)}</div>
                    <div className="staffOrderCell" data-mobile-label="訂單與項目"><small>{x.booking_no}</small>{showVideoItems&&<div className="staffOrderItems">{bookingItemLines(x).map((line:string,index:number)=><div key={`${x.id}-video-item-${index}`}>{line}</div>)}</div>}</div>
                    <button onClick={() => openEdit(x)} data-mobile-label="管理">修改</button>
                    <div data-mobile-label="諮詢單">{documentActions(x,false)}</div>
                    {showVideoReturn&&<div data-mobile-label="結果回傳"><ResultReturnStatus booking={x} warning={resultSyncWarning} onManual={markManualResult} busy={manualResultBusy}/></div>}
                  </article>
                );
              })}
              {!daily.length&&<div className="staffEmptyState">目前沒有符合條件的視訊預約</div>}
            </div>
            {staffMobile&&<nav className="staffPagination" aria-label="視訊預約分頁"><span>每頁 5 筆・第 {Math.min(videoPage,videoPageCount)}／{videoPageCount} 頁・共 {daily.length} 筆</span><div><button disabled={videoPage<=1} onClick={()=>setVideoPage(page=>Math.max(1,page-1))}>‹ 上一頁</button><button disabled={videoPage>=videoPageCount} onClick={()=>setVideoPage(page=>Math.min(videoPageCount,page+1))}>下一頁 ›</button></div></nav>}
          </div>
        )}
        <div className="staffRevenueCard videoRevenueCard"><div><span>視訊預約已付款總計</span><small>{videoDateFrom||videoDateTo?`付款日期：${videoDateFrom||"最早"} ～ ${videoDateTo||"今天"}`:"全部付款日期"}・共 {videoRevenueCount} 筆</small></div><strong>NT$ {videoRevenue.toLocaleString("zh-TW")}</strong><label><input type="checkbox" checked={excludeVideoBase} onChange={event=>setExcludeVideoBase(event.target.checked)}/><span>不計入視訊費用（每筆依系統設定扣除 NT$ {Number(methods.find(method=>method.code==="video")?.base_price||1200).toLocaleString("zh-TW")}）</span></label></div>
      </section>
      {resendChoice&&<div className="modalBackdrop priorityModal paymentDeadlineChoices" style={{zIndex:10050}}><div className="modal"><h2>再次傳送付款訊息</h2><p>請選擇付款期限（台灣時間）</p>{(['original','renew12'] as const).map(mode=>{const booking=paymentActions||rows.find((b:any)=>b.booking_no===resendChoice),date=mode==='renew12'?new Date(Date.now()+12*3600000):new Date(booking?.expires_at),expired=!booking?.expires_at||Date.parse(booking.expires_at)<=Date.now()||!Number.isFinite(date.getTime())||date.getTime()<=Date.now();return <button key={mode} disabled={paymentActionBusy||expired} onClick={()=>void resendPayment(resendChoice,mode)}>{mode==='original'?'原期限':'期限重新計算12小時'}：{Number.isFinite(date.getTime())?date.toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'未設定'}{expired?'（已過期）':''}</button>})}<button disabled={paymentActionBusy} onClick={()=>setResendChoice(null)}>取消</button></div></div>}
      {userView && (
        <div className="modalBackdrop priorityModal" onClick={() => setUserView(null)}>
          <div
            className="modal userInfoModal"
            onClick={(e) => e.stopPropagation()}
          >
            <button className="userProfileAvatarAction" type="button" title="複製 LINE 名稱並開啟官方 LINE 後台" aria-label="複製 LINE 名稱並開啟官方 LINE 後台" onClick={() => void openLineAdminFromProfile(userView)}>
              {userView.line_picture_url ? <img src={userView.line_picture_url} alt="LINE 頭像" /> : <span className="avatarFallback">LINE</span>}
              <span className="userProfileAvatarHint">開啟 LINE 後台</span>
            </button>
            <h2>{userView.line_display_name}</h2><CustomerEdit key={userView.id} customer={userView} onSaved={profile=>{setUserView({...userView,...profile});void load()}}/>
            <p className="userProfileQuickTip"><b>點擊頭像</b>即可複製 LINE 名稱並另開官方 LINE 後台，進入後直接貼上搜尋。</p>
            <div className="staffCustomerProfile">
              <div><span>姓名</span><b>{userView.full_name || "尚未填寫"}</b></div>
              <div><span>性別</span><b>{userView.gender || "尚未填寫"}</b></div>
              <div><span>連絡電話</span><b>{userView.phone || "尚未填寫"}</b></div><div><span>地址</span><b>{userView.full_address || "尚未填寫"}</b></div>
              <div><span>國曆生日</span><b>{userView.birth_date || "尚未填寫"}</b></div>
              <div><span>農曆生日</span><b>{userView.lunar_birth_text || "尚未填寫"}</b></div>
              <div><span>生肖</span><b>{userView.zodiac || "尚未填寫"}</b></div>
              <div><span>出生時辰</span><b>{userView.birth_shichen || "尚未填寫"}</b></div>
            </div>
            <details className="customerHistory" key={userView.id}><summary className="customerHistoryToggle"><span>歷史預約與諮詢單</span><small>{rows.filter((booking:any)=>booking.customers?.id===userView.id).length} 筆預約</small><span className="customerHistoryChevron" aria-hidden="true">⌄</span></summary><div className="customerHistoryBody">{rows.filter((booking:any)=>booking.customers?.id===userView.id).length===0?<p>目前沒有預約紀錄。</p>:rows.filter((booking:any)=>booking.customers?.id===userView.id).map((booking:any)=><article key={booking.id} className={booking.consultation_methods?.code==="video"?"videoBookingSection":"textBookingSection"}><div className="customerHistoryMeta"><span className={`customerHistoryMethod ${booking.consultation_methods?.code==="video"?"video":"text"}`}>{booking.consultation_methods?.code==="video"?"視訊諮詢":"文字諮詢"}</span><span className={`staffState customerHistoryStatus ${statusKey(booking)} ${booking.status!=="cancelled"&&booking.transfer_status==="reported"?"transferWaiting":""}`}>{booking.status==="cancelled"?(booking.cancellation_reason==="手動退款"?"已退款":"已取消"):booking.transfer_status==="reported"?"待核帳":statusText(booking)}</span><strong className="customerHistoryAmount">NT$ {Number(booking.total_price||0).toLocaleString("zh-TW")}</strong></div><div className="customerHistoryOrder">訂單編號：{booking.booking_no}</div>{booking.consultation_methods?.code==="video"&&booking.slot_start?<div className="customerHistoryVideoTime"><span>視訊時間</span><strong>{submissionTime(booking.slot_start)}</strong></div>:<p className="customerHistoryCreated">建立時間：{submissionTime(booking.created_at)}</p>}<p>{asArray(booking.booking_details).map((detail:any)=>detail.item_title).join("、")}</p><details><summary>查看預約詳細資料</summary>{asArray(booking.booking_details).map((detail:any)=><div key={detail.id}>{detail.item_title} × {detail.quantity}・NT$ {detail.line_total}</div>)}</details><div className="customerHistoryLinks">{asArray(booking.document_history).map((doc:any)=><a key={doc.document_id} href={doc.document_url} target="_blank" rel="noopener noreferrer">諮詢單・{submissionTime(doc.created_at)}</a>)}{asArray(booking.booking_details).filter((detail:any)=>detail.google_document_url&&!asArray(booking.document_history).some((doc:any)=>doc.document_id===detail.google_document_id)).map((detail:any)=><a key={detail.id} href={detail.google_document_url} target="_blank" rel="noopener noreferrer">開啟諮詢單</a>)}</div></article>)}</div></details><div className="userInfoActions">
              <button className="lineContactButton" onClick={()=>{setLineContact(userView);setLineMessage("");setEditingSavedMessage(null)}}>💬 LINE 聯絡</button>
              <button className="userInfoClose" onClick={() => setUserView(null)}>關閉</button>
            </div>
          </div>
        </div>
      )}
      {dataBooking && (
        <div className="modalBackdrop" onClick={() => {setDataView([]);setDataBooking(null)}}>
          <div
            className={`modal returnedDataModal mode-${dataViewMode}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="staffModalClose" aria-label="關閉" onClick={() => {setDataView([]);setDataBooking(null)}}>×</button>
            <h2>已回傳的諮詢者資料</h2>
            {dataViewMode==="menu"&&<div className="returnedActionMenu"><button className="refillDataButton" disabled={resendingData} onClick={()=>void remind(dataBooking.booking_no,dataBooking.customers,true)}>{resendingData?"通知傳送中…":"📨 傳送重新填寫通知給用戶"}</button><button disabled={!dataView.length} onClick={()=>setDataViewMode("user")}>修改用戶資料</button><button disabled={!dataView.some((p:any)=>Boolean(p.answerId))} onClick={()=>setDataViewMode("answers")}>修改問事資料</button>{!dataView.length&&<p className="staffEmptyReturnedAnswers">此訂單已回傳，但沒有線上填單內容。若為已手動回傳，請查看 LINE 中客人提供的資料，並連結現有諮詢單。</p>}</div>}
            {dataViewMode!=="menu"&&<button className="returnedMenuBack" onClick={()=>setDataViewMode("menu")}>‹ 返回功能選單</button>}
            {dataViewMode==="user"&&<div className="staffProfileTags">{uniquePeople(dataView).map((p:any)=>{const category=p.relationship==="本人"&&!p.relationship_detail?"本人":p.profile_type==="person"?"親友":p.profile_type==="pet"?"往生寵物":"過世親友";return <button key={p.id} className="staffProfileTag" onClick={()=>setProfileEditor({...p})}>{p.profile_type==="pet"&&p.photo_data&&<img src={p.photo_data} alt=""/>}<span><b>{p.name}</b><small>{category}{p.relationship_detail?`・${p.relationship_detail}`:""}</small></span></button>})}</div>}
            {dataViewMode==="answers"&&!selectedSubmission&&<><p className="submissionVersionHint">請選擇要查看或修改的填寫版本</p><div className="submissionVersionList">{asArray(dataBooking.data_submissions).map((submission:any,index:number)=><button key={submission.id} onClick={()=>setSelectedSubmission(submission)}><span className="submissionVersionBadge">{asArray(dataBooking.data_submissions).length-index}</span><span><b>第 {asArray(dataBooking.data_submissions).length-index} 次填寫</b><small>{submissionTime(submission.submitted_at)}</small></span><span className="submissionVersionArrow">›</span></button>)}</div></>}
            {dataViewMode==="answers"&&selectedSubmission&&<><button className="returnedMenuBack" onClick={()=>setSelectedSubmission(null)}>‹ 返回填寫版本</button><div className="staffAnswerCards">{asArray(selectedSubmission.payload?.answers).map((answer:any)=>{const detail=asArray(dataBooking.booking_details).find((entry:any)=>entry.id===answer.booking_detail_id)||{};const profiles=asArray(selectedSubmission.payload?.profiles);const profileIds=[answer.profile_id,...asArray(answer.booking_answer_participants).sort((a:any,b:any)=>(a.position||0)-(b.position||0)).map((entry:any)=>entry.profile_id)].filter((id:string,index:number,all:string[])=>id&&all.indexOf(id)===index);const people=profileIds.map((id:string)=>profiles.find((profile:any)=>profile.id===id)).filter(Boolean);return <article key={answer.id}><div className="answerProfileTags">{people.map((person:any)=><div className="answerProfileTag" key={person.id}><span><b>{person.name}</b><small>{person.relationship_detail||person.relationship}</small></span></div>)}</div><h3>{detail.item_title||"諮詢項目"}</h3>{asArray(answer.questions).map((question:string,index:number)=><p key={index}>問題 {index+1}：{question||"（未填寫）"}</p>)}<button className="editAnswerButton" onClick={()=>setAnswerEditor({...answer,answerId:answer.id,targetProfileId:answer.profile_id||profileIds[0],targetProfileIds:profileIds,submissionId:selectedSubmission.id,item_title:detail.item_title||"諮詢項目",item_code:detail.booking_items?.code||"",sub_items:asArray(detail.booking_detail_sub_items).map((sub:any)=>sub.sub_item_title),availableProfiles:profiles})}>修改這個版本的問事資料</button></article>})}</div></>}
            {dataViewMode==="view"&&<div className="staffAnswerCards">{dataView.filter((p:any,i:number,all:any[])=>all.findIndex(x=>x.answerId===p.answerId)===i).map((p:any)=><article key={p.answerId}><h3>{p.item_title}{p.sub_items?.length?`－${p.sub_items.join("、")}`:""}</h3>{p.questions?.filter(Boolean).map((q:string,n:number)=><p key={n}>問題 {n+1}：{q}</p>)}</article>)}</div>}
            <button onClick={() => {setDataView([]);setDataBooking(null)}}>關閉</button>
          </div>
        </div>
      )}
      {lineContact&&<div className="modalBackdrop priorityModal" onClick={()=>setLineContact(null)}><div className="modal lineContactModal" onClick={e=>e.stopPropagation()}>
        <button className="staffModalClose" onClick={()=>setLineContact(null)}>×</button>
        <h2>💬 LINE 聯絡</h2>
        <p className="lineContactCustomer">{lineContact.line_display_name}・{lineContact.full_name||"尚未填寫姓名"}</p>
        {lineContact._booking?.consultation_methods?.code==="video"&&lineContact._booking?.payment_status==="paid"&&<button className="videoReminderPreset" onClick={()=>setVideoReminderConfirm(true)}><span aria-hidden="true">⏰</span><b>提醒用戶視訊時間</b><small>傳送預約日期、時間與視訊操作說明</small></button>}
        <section className="lineComposeSection">
          <div className="lineComposeHeading"><span aria-hidden="true">＋</span><div><h3>新增自訂訊息</h3><p>輸入常用內容後可儲存，下次點一下就能快速帶入。</p></div></div>
          <label className="lineMessageEditor"><span>訊息內容</span><textarea value={lineMessage} onChange={e=>setLineMessage(e.target.value)} placeholder="請輸入要傳送給用戶的訊息"/></label>
          <button className="saveLineMessageButton lineComposeSave" onClick={saveLineMessage}>{editingSavedMessage===null?"＋ 儲存為常用訊息":"儲存這次修改"}</button>
        </section>
        {savedMessages.length>0&&<section className="savedMessagesSection"><h3>已儲存訊息</h3><div className="savedLineMessages">{savedMessages.map((message,index)=><div className="savedLineMessage" key={`${message}-${index}`}><button className="savedMessageText" onClick={()=>{setLineMessage(message);setEditingSavedMessage(null)}}>{message}</button><button className="savedMessageEdit" aria-label="編輯" onClick={()=>{setLineMessage(message);setEditingSavedMessage(index)}}>編輯</button><button className="savedMessageDelete" aria-label="刪除" onClick={()=>deleteLineMessage(index)}>刪除</button></div>)}</div></section>}
        <div className="lineContactActions single"><button className="sendLineMessageButton" onClick={()=>void sendLineContact(lineMessage)}>傳送訊息</button></div>
      </div></div>}
      {videoReminderConfirm&&lineContact&&<div className="modalBackdrop priorityModal" onClick={()=>setVideoReminderConfirm(false)}><div className="modal videoReminderConfirmModal" onClick={e=>e.stopPropagation()}><h2>傳送視訊提醒</h2><p>是否確定要傳送提醒通知給 <strong>{lineContact.line_display_name}・{lineContact.full_name||"尚未填寫姓名"}</strong>？</p><div><button onClick={()=>void sendLineContact("","video_reminder")}>確定傳送</button><button className="cancel" onClick={()=>setVideoReminderConfirm(false)}>取消</button></div></div></div>}
      {returnedEdit && <div className="modalBackdrop returnedEditBackdrop"><div className="modal returnedEditPage"><button className="staffModalClose" onClick={()=>setReturnedEdit(null)}>×</button><header><div><h2>編輯回傳資料</h2><p>{returnedEdit.item_title}{returnedEdit.sub_items?.length?`－${returnedEdit.sub_items.join("、")}`:""}</p></div></header><div className="returnedEditGrid"><label>姓名<input value={returnedEdit.name||""} onChange={e=>setReturnedEdit({...returnedEdit,name:e.target.value})}/></label><label>關係<input value={returnedEdit.relationship_detail||returnedEdit.relationship||""} onChange={e=>setReturnedEdit({...returnedEdit,relationship_detail:e.target.value})}/></label><label>性別<select value={returnedEdit.gender||""} onChange={e=>setReturnedEdit({...returnedEdit,gender:e.target.value})}><option value="">未填</option><option>男</option><option>女</option><option>其他</option></select></label><label>國曆生日<input type="date" value={returnedEdit.birth_date||""} onChange={e=>setReturnedEdit({...returnedEdit,birth_date:e.target.value})}/></label><label>農曆生日<input value={returnedEdit.lunar_birth_text||""} onChange={e=>setReturnedEdit({...returnedEdit,lunar_birth_text:e.target.value})}/></label><label>生肖<input value={returnedEdit.zodiac||""} onChange={e=>setReturnedEdit({...returnedEdit,zodiac:e.target.value})}/></label><label>出生時辰<input value={returnedEdit.birth_shichen||""} onChange={e=>setReturnedEdit({...returnedEdit,birth_shichen:e.target.value})}/></label><label className="wide">地址<textarea value={returnedEdit.address||""} onChange={e=>setReturnedEdit({...returnedEdit,address:e.target.value})}/></label><label>國曆往生日期<input type="date" value={returnedEdit.death_date||""} onChange={e=>setReturnedEdit({...returnedEdit,death_date:e.target.value})}/></label><label>農曆往生日期<input value={returnedEdit.lunar_death_text||""} onChange={e=>setReturnedEdit({...returnedEdit,lunar_death_text:e.target.value})}/></label><label>往生時辰<input value={returnedEdit.death_shichen||""} onChange={e=>setReturnedEdit({...returnedEdit,death_shichen:e.target.value})}/></label><label className="wide">備註<textarea value={returnedEdit.notes||""} onChange={e=>setReturnedEdit({...returnedEdit,notes:e.target.value})}/></label>{returnedEdit.questions.map((q:string,i:number)=><label className="wide" key={i}>問題 {i+1}<textarea value={q} onChange={e=>setReturnedEdit({...returnedEdit,questions:returnedEdit.questions.map((v:string,n:number)=>n===i?e.target.value:v)})}/></label>)}</div><div className="returnedEditActions"><button onClick={()=>void saveReturned()}>儲存所有修改</button><button className="cancel" onClick={()=>setReturnedEdit(null)}>取消</button></div></div></div>}
      {profileEditor&&<StaffProfileEditor value={profileEditor} profiles={uniquePeople(dataView)} change={setProfileEditor} close={()=>setProfileEditor(null)} save={saveProfileEditor}/>}
      {answerEditor&&<StaffAnswerEditorV2 value={answerEditor} profiles={answerEditor.availableProfiles||uniqueProfilesById(dataView)} change={setAnswerEditor} close={()=>setAnswerEditor(null)} save={saveAnswerEditor}/>}
      <section className="staffBookingSection textBookingSection">
        <h2 className="staffSectionTitle">文字預約</h2><TextCapacityBadge/>
        <div className="textBookingTools">
          <div className="staffFilters staffPrimaryFilters">
            <label>
            訂單狀態
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">全部</option>
              <option value="paid">已付款</option>
              <option value="pending">待付款</option>
              <option value="cancelled">已取消</option>
              <option value="expired">已失效</option>
            </select>
            </label>
            <label>
            資料回傳
            <select
              value={dataFilter}
              onChange={(e) => setDataFilter(e.target.value)}
            >
              <option value="all">全部</option>
              <option value="returned">已回傳</option>
              <option value="missing">尚未回傳</option>
            </select>
            </label>
            <label>
            排序
            <select value={sortBy} onChange={(e) => {setSortBy(e.target.value);localStorage.setItem("lin_a_sao_staff_paid_sort",e.target.value)}}>
              <option value="paid_desc">由新到舊</option>
              <option value="paid_asc">由舊到新</option>
            </select>
            </label>
            <div className="staffSearchGroup" role="search" aria-label="搜尋文字預約">
              <span className="staffSearchIcon" aria-hidden="true">⌕</span>
              <label className="staffSearchField"><input value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)} placeholder="LINE名或姓名" aria-label="LINE名或姓名"/></label>
              <label className="staffSearchField"><input value={bookingSearch} onChange={e=>setBookingSearch(e.target.value)} placeholder="訂單編號" aria-label="訂單編號"/></label>
              <label className="staffSearchField"><input value={documentSearch} onChange={e=>setDocumentSearch(e.target.value)} placeholder="諮詢單號" aria-label="諮詢單號"/></label>
            </div>
          </div>
          <div className="staffSecondaryFilters">
            <div className="staffDateRange"><b>付款日期</b><label><span>從</span><input type="date" value={textDateFrom} onChange={e=>setTextDateFrom(e.target.value)}/></label><label><span>到</span><input type="date" value={textDateTo} min={textDateFrom||undefined} onChange={e=>setTextDateTo(e.target.value)}/></label>{(textDateFrom||textDateTo)&&<button onClick={()=>{setTextDateFrom("");setTextDateTo("")}}>清除日期</button>}</div>
            <div className="staffDisplayOptions"><b>表格顯示</b><label><input type="checkbox" checked={showTextItems} onChange={e=>setShowTextItems(e.target.checked)}/><span>預約項目</span></label><label><input type="checkbox" checked={showTextAmount} onChange={e=>setShowTextAmount(e.target.checked)}/><span>訂單金額</span></label><label><input type="checkbox" checked={showDocumentNumber} onChange={e=>setShowDocumentNumber(e.target.checked)}/><span>諮詢單編號</span></label><label><input type="checkbox" checked={showTextReturn} onChange={e=>setShowTextReturn(e.target.checked)}/><span>諮詢結果回傳</span></label></div>
          </div>
        </div>
        <div className={`staffBookingTable ${showTextReturn?"showResultReturn":""}`}>
          <div className="staffTableHead">
            <b>付款時間</b>
            <b>用戶</b>
            <b>付款狀態</b>
            <b>資料回傳</b>
            <b>訂單編號</b>
            <b>操作</b>
            <b>諮詢單</b>
            {showTextReturn&&<b>諮詢結果回傳</b>}
          </div>
          {visibleText.map((x) => {
            const complete = isComplete(x),
              paid = x.payment_status === "paid";
            return (
              <article className="staffTableRow" key={x.id} data-mobile-kind="text">
                <span data-mobile-label="付款時間">
                  {reportedPaymentAt(x)?new Date(reportedPaymentAt(x)).toLocaleString("zh-TW", {
                    timeZone: "Asia/Taipei",
                  }):x.payment_status==='paid'?'未記錄':'尚未回填'}
                </span>
                <button
                  className="customerButton"
                  onClick={() => setUserView({...x.customers,_booking:x})}
                 data-mobile-label="用戶">
                  {x.customers?.line_picture_url && (
                    <img src={x.customers.line_picture_url} alt="" />
                  )}
                  <span>{[x.customers?.line_display_name,x.customers?.full_name].filter(Boolean).join("｜")}</span>
                </button>
                <button className={`staffState staffStateButton ${statusKey(x)} ${x.transfer_status==="reported"?"transferWaiting":""}`} onClick={()=>setPaymentActions(x)} data-mobile-label="付款狀態"><span>{x.transfer_status==="reported"?paymentReviewSummary(x):x.status!=="cancelled"&&paid?`已付款｜${paymentMethodText(x)}`:statusText(x)}</span>{showTextAmount&&<small className="staffOrderAmount">${Number(x.total_price||0).toLocaleString("en-US")}</small>}</button>
                <div data-mobile-label="問事資料">{submissionStatus(x)}</div>
                <div className="staffOrderCell" data-mobile-label="訂單與項目"><small>{x.booking_no}</small>{showTextItems&&<div className="staffOrderItems">{bookingItemLines(x).map((line:string,index:number)=><div key={`${x.id}-item-${index}`}>{line}</div>)}</div>}</div>
                <button onClick={() => openEdit(x)} data-mobile-label="管理">修改</button>
                <div data-mobile-label="諮詢單">{documentActions(x)}</div>
                {showTextReturn&&<div data-mobile-label="結果回傳"><ResultReturnStatus booking={x} warning={resultSyncWarning} onManual={markManualResult} busy={manualResultBusy}/></div>}
              </article>
            );
          })}
        </div>
        <nav className="staffPagination" aria-label="文字預約分頁">
          {staffMobile?<span>每頁 5 筆</span>:<label>每頁顯示<select value={textPageSize} onChange={(event)=>setTextPageSize(Number(event.target.value))}>{[10,20,50,100].map(size=><option key={size} value={size}>{size} 筆</option>)}</select></label>}
          <span>第 {Math.min(textPage,textPageCount)}／{textPageCount} 頁・共 {text.length} 筆</span>
          <div><button disabled={textPage<=1} onClick={()=>setTextPage(page=>Math.max(1,page-1))}>‹ 上一頁</button><button disabled={textPage>=textPageCount} onClick={()=>setTextPage(page=>Math.min(textPageCount,page+1))}>下一頁 ›</button></div>
        </nav>
        <div className="staffRevenueCard textRevenueCard"><div><span>文字預約已付款總計</span><small>{textDateFrom||textDateTo?`付款日期：${textDateFrom||"最早"} ～ ${textDateTo||"今天"}`:"全部付款日期"}・共 {textRevenueCount} 筆</small></div><strong>NT$ {textRevenue.toLocaleString("zh-TW")}</strong></div>
      </section>
      {quickReplyTarget&&<QuickConsultationReply bookingNo={quickReplyTarget.bookingNo} documentId={quickReplyTarget.documentId} onClose={()=>setQuickReplyTarget(null)}/>} 
      {manualOpen && (
        <div className="modalBackdrop" onClick={()=>setManualOpen(false)}>
          <div className="modal manualBookingModal" onClick={event=>event.stopPropagation()}>
            <button className="staffModalClose" aria-label="關閉" onClick={()=>setManualOpen(false)}>×</button>
            <h2>手動建立預約</h2>
            <p>僅列出已經登入 LINE 並完成本人資料的用戶。</p>
            <div className="manualMethodTabs">
              <button className={manualMethod==="text"?"active":""} onClick={()=>{setManualMethod("text");setManualCustomTotal(null)}}>文字諮詢</button>
              <button className={manualMethod==="video"?"active":""} onClick={()=>{setManualMethod("video");setManualCustomTotal(null)}}>視訊諮詢</button>
            </div>
            <div className="manualUserPicker">
              <label htmlFor="manual-user-search">選擇用戶</label>
              <div className="manualUserSearchBox"><span aria-hidden="true">⌕</span><input id="manual-user-search" type="search" value={manualUserSearch} onChange={event=>{setManualUserSearch(event.target.value);setManualUserPage(1)}} placeholder="搜尋 LINE 名稱或姓名" autoComplete="off" /></div>
              <strong className="manualRecentUserLabel">最近註冊的用戶</strong>
              <small>{manualUserSearch.trim() ? `找到 ${filteredManualCustomers.length} 位符合的用戶` : `共 ${manualCustomers.length} 位可選用戶`}</small>
            </div>
            <div className="manualUserResults" role="listbox" aria-label="符合條件的 LINE 用戶">
              {visibleManualCustomers.map(customer=><div key={customer.id} className={`manualUserResult ${manualCustomerId===customer.id?"selected":""}`}>
                <button type="button" className="manualUserSelect" onClick={()=>setManualCustomerId(customer.id)}>
                  {customer.line_picture_url?<img src={customer.line_picture_url} alt="LINE 頭像"/>:<span className="avatarFallback">LINE</span>}
                  <span><b>{customer.line_display_name||"LINE 用戶"}｜{customer.full_name}</b><small>{manualCustomerId===customer.id?"已選取":"點此選取"}</small></span>
                </button>
                <button type="button" className="manualUserProfileButton" onClick={()=>setUserView(customer)}>查看資料</button>
              </div>)}
              {!filteredManualCustomers.length&&<p className="manualUserEmpty">找不到符合條件的用戶</p>}
            </div>
            {filteredManualCustomers.length>5&&<nav className="manualUserPagination" aria-label="最近註冊用戶分頁"><button disabled={manualUserPage<=1} onClick={()=>setManualUserPage(page=>Math.max(1,page-1))}>‹ 上一頁</button><span>第 {Math.min(manualUserPage,manualUserPageCount)}／{manualUserPageCount} 頁</span><button disabled={manualUserPage>=manualUserPageCount} onClick={()=>setManualUserPage(page=>Math.min(manualUserPageCount,page+1))}>下一頁 ›</button></nav>}
            {manualMethod==="video"&&<div className="manualVideoDateTime"><label><b>視訊日期</b><span className="manualVideoDateParts"><select aria-label="年份" value={manualVideoYear} onChange={event=>{setManualVideoYear(event.target.value);setManualVideoDay("")}}>{[0,1].map(offset=>{const year=String(taipeiYear()+offset);return <option key={year} value={year}>{year}年</option>})}</select><select aria-label="月份" value={manualVideoMonth} onChange={event=>{setManualVideoMonth(event.target.value);setManualVideoDay("")}}>{Array.from({length:12},(_,index)=>String(index+1).padStart(2,"0")).map(month=><option key={month} value={month}>{Number(month)}月</option>)}</select><select aria-label="日期" value={manualVideoDay} onChange={event=>setManualVideoDay(event.target.value)}><option value="">選擇日期</option>{Array.from({length:new Date(Date.UTC(Number(manualVideoYear),Number(manualVideoMonth),0)).getUTCDate()},(_,index)=>String(index+1)).map(day=><option key={day} value={day}>{day}日</option>)}</select></span></label><label><b>視訊時間</b><input type="time" value={manualVideoTime} onChange={event=>setManualVideoTime(event.target.value)}/></label><small>年份與月份已帶入本月，請選擇日期與時間；時間為台灣時間。</small></div>}
            <section className="manualItems"><h3>選擇諮詢項目</h3>{items.map(item=>{const line=manualLines.find(candidate=>candidate.itemId===item.id);return <article key={item.id} className={line?"selected":""}>
              <label><input type="checkbox" checked={Boolean(line)} onChange={event=>toggleManualItem(item,event.target.checked)}/><b>{item.title}</b><span>NT$ {Number(item.price||0).toLocaleString("zh-TW")}</span></label>
              {line&&item.sub_items?.length>0&&<select value={line.subId} onChange={event=>{setManualCustomTotal(null);setManualLines(value=>value.map(candidate=>candidate.itemId===item.id?{...candidate,subId:event.target.value}:candidate))}}><option value="">請選擇子項目</option>{item.sub_items.map((sub:any)=><option key={sub.id} value={sub.id}>{sub.title}　NT$ {Number(sub.price||0).toLocaleString("zh-TW")}</option>)}</select>}
              {line&&<label className="manualQuantity">數量<input type="number" min="1" max="20" value={line.qty} onChange={event=>{setManualCustomTotal(null);setManualLines(value=>value.map(candidate=>candidate.itemId===item.id?{...candidate,qty:Math.max(1,Number(event.target.value)||1)}:candidate))}}/></label>}
            </article>})}</section>
            <div className="manualBookingTotal"><span>總金額{manualCustomTotal!==null&&<small>已手動調整</small>}</span><strong>NT$ {manualTotal.toLocaleString("zh-TW")}</strong><button type="button" aria-label="編輯總金額" title="編輯總金額" onClick={()=>{setManualTotalValue(String(manualTotal));setManualTotalEditor(true)}}>✎</button></div>
            <fieldset className="manualPaymentChoice"><legend>建立後是否傳送付款資訊？</legend><label><input type="radio" checked={manualNotifyPayment} onChange={()=>setManualNotifyPayment(true)}/><span><b>傳送付款資訊</b><small>用戶會收到「待付款」訊息，可直接前往付款。</small></span></label><label><input type="radio" checked={!manualNotifyPayment} onChange={()=>setManualNotifyPayment(false)}/><span><b>暫不傳送付款資訊</b><small>適合另外轉帳；後台設為已付款後仍可通知用戶填寫資料。</small></span></label></fieldset>
            <button className="manualCreateButton" disabled={manualSaving} onClick={createManualBooking}>{manualSaving?"建立中，請稍候…":"確認建立預約"}</button>
            {manualTotalEditor&&<div className="manualTotalBackdrop" onClick={()=>setManualTotalEditor(false)}><div className="manualTotalDialog" role="dialog" aria-modal="true" aria-labelledby="manual-total-title" onClick={event=>event.stopPropagation()}><h3 id="manual-total-title">確認修改總金額</h3><p>此金額會成為這筆訂單實際向用戶收取的金額。</p><label>新的總金額<div><span>NT$</span><input type="number" min="0" step="1" value={manualTotalValue} onChange={event=>setManualTotalValue(event.target.value)} autoFocus/></div></label><div className="manualTotalActions"><button type="button" onClick={()=>setManualTotalEditor(false)}>取消</button><button type="button" onClick={()=>{const amount=Number(manualTotalValue);if(!Number.isInteger(amount)||amount<0)return alert("請輸入正確的整數金額");setManualCustomTotal(amount);setManualTotalEditor(false)}}>確認修改</button></div></div></div>}
          </div>
        </div>
      )}
      {paymentActions&&<div className="modalBackdrop priorityModal" onClick={()=>!paymentActionBusy&&setPaymentActions(null)}><div className="modal paymentActionModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose paymentActionClose" aria-label="關閉" disabled={paymentActionBusy} onClick={()=>setPaymentActions(null)}>×</button><div className="paymentActionHeader"><h2>付款狀態操作</h2><p>請確認訂單內容與金額後再執行操作</p></div>{paymentReportEligibility(paymentActions).late&&paymentActions.transfer_reported_at&&<p role="alert">已收到逾期付款回報。請人工確認預約安排或退款，不會自動恢復原時段或名額。</p>}<div className="paymentActionOrder"><span>訂單編號</span><strong>{paymentActions.booking_no}</strong></div><div className="paymentActionItems"><h3>預約項目</h3>{bookingItemRows(paymentActions).length?<div>{bookingItemRows(paymentActions).map((row:{label:string;amount:number},index:number)=><p key={`${paymentActions.id}-payment-item-${index}`}><span>{index+1}</span><b>{row.label}</b><strong>NT$ {row.amount.toLocaleString("zh-TW")}</strong></p>)}</div>:<p className="paymentActionEmpty">沒有項目資料</p>}</div><div className="paymentActionTotal"><span>訂單總金額</span><strong>NT$ {Number(paymentActions.total_price||0).toLocaleString("zh-TW")}</strong></div>{paymentActions.payment_status==="paid"&&<div className="paymentReceiptSummary"><div><span>付款方式</span><b>{paymentMethodText(paymentActions)}</b></div><div><span>核帳時間</span><b>{paymentActions.paid_at?new Date(paymentActions.paid_at).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"}):"未記錄"}</b></div>{paymentActions.payment_provider_trade_no&&<div><span>藍新交易序號</span><b>{paymentActions.payment_provider_trade_no}</b></div>}</div>}{paymentActions.transfer_status&&<div className="transferProof"><h3>用戶回報的付款資料</h3>{paymentActions.payment_provider_type==='CREDIT_REPORTED'&&<p role="alert">這是用戶自行回報的刷卡資料，尚未收到金流成功確認。請至藍新核對實際成功交易後，才按核帳。</p>}<dl><div><dt>{paymentProofLabel(paymentActions)}</dt><dd>{paymentActions.transfer_account_last5||"未填"}</dd></div><div><dt>付款金額</dt><dd>NT$ {Number(paymentActions.transfer_amount||0).toLocaleString("zh-TW")}</dd></div><div><dt>用戶回填時間</dt><dd>{paymentActions.transfer_reported_at?new Date(paymentActions.transfer_reported_at).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"}):"尚未回填"}</dd></div></dl><p>請先核對實際銀行或刷卡交易紀錄，再按「已核帳，設為付款」。回填碼數僅供比對。</p></div>}{paymentActions.payment_status==="paid"&&<div className={`paymentNotificationStatus ${paymentActions.payment_notification_status||"pending"}`}><h3>付款後填單訊息</h3><b>{paymentActions.payment_notification_status==="sent"?"已成功送出":paymentActions.payment_notification_status==="skipped"?"此訂單不傳送 LINE":paymentActions.payment_notification_status==="failed"?"重試已停止":"等待自動重試"}</b>{paymentActions.payment_notification_error&&<p>{paymentActions.payment_notification_error}</p>}<small>已嘗試 {Number(paymentActions.payment_notification_attempts||0)} 次{paymentActions.payment_notification_next_retry_at?`・下次 ${new Date(paymentActions.payment_notification_next_retry_at).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"})}`:""}</small>{paymentActions.payment_notification_status!=="sent"&&paymentActions.payment_notification_status!=="skipped"&&<button disabled={paymentActionBusy} onClick={()=>void retryPaymentNotification(paymentActions.booking_no)}>立即重試傳送</button>}</div>}{paymentActions.payment_status==="paid"?<button className="dangerAction" disabled={paymentActionBusy} onClick={()=>{if(confirm(`是否確定要手動退款並取消訂單 ${paymentActions.booking_no}？`))void changePaymentState("manual_refund")}}>手動退款</button>:<>{!isCreditReview(paymentActions)&&!paymentReportEligibility(paymentActions).late&&<button className="resendPaymentButton" disabled={paymentActionBusy} onClick={()=>void resendPayment(paymentActions.booking_no)}>再次傳送付款訊息（期限重新計算12小時）</button>}<div className="paymentActionChoices"><button className="dangerAction" disabled={paymentActionBusy} onClick={()=>{if(confirm(`是否確定要取消訂單 ${paymentActions.booking_no}？`))void changePaymentState("cancel_booking")}}>取消訂單</button><button className="manualPaidButton" disabled={paymentActionBusy||paymentReportEligibility(paymentActions).late||(isCreditReview(paymentActions)&&(!/^\d{4}$/.test(paymentActions.transfer_account_last5||"")||!paymentActions.transfer_reported_at))} onClick={()=>{if(confirm(`是否已核對實際付款紀錄，確定將訂單 ${paymentActions.booking_no} 設為已付款？`))void changePaymentState("mark_paid")}}>已核帳，設為付款</button></div></>}</div></div>}
      {editing && (
        <div className="modalBackdrop" onClick={() => setEditing(null)}>
          <div
            className="modal staffEditModal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="staffModalClose"
              aria-label="關閉"
              onClick={() => setEditing(null)}
            >
              ×
            </button>
            <header className="staffEditHeader">
              <div className="staffEditIdentity">
                <button className="staffEditAvatarAction" type="button" title="複製 LINE 名稱並開啟官方 LINE 後台" aria-label="複製 LINE 名稱並開啟官方 LINE 後台" onClick={() => void openLineAdminFromProfile(editing.customers)}>
                  {editing.customers?.line_picture_url ? (
                    <img src={editing.customers.line_picture_url} alt="LINE頭像" />
                  ) : (
                    <span className="avatarFallback">LINE</span>
                  )}
                </button>
                <div>
                  <h2>{editing.customers?.line_display_name || "LINE 用戶"}</h2>
                  <p>{editing.booking_no}</p>
                </div>
              </div>
              <div className="bookingStatus staffEditHeaderStatus">
                <b>{editing.payment_status === "paid" ? (editing.collection_source === "manual" ? "手動收款" : "已付款") : "未付款"}</b>
                {editing.payment_status === "paid" && (
                  <b>{isComplete(editing) ? "諮詢者資料已填" : "諮詢者資料未填"}</b>
                )}
              </div>
            </header>
            {editing.payment_status !== "paid" && <button className="manualPaidButton" onClick={() => markPaid(editing.booking_no)}>設為已付款（手動收款）</button>}
            {editing.consultation_methods?.code === "video" && (
              <div className="editTime staffEditTimeRow">
                <strong>預約時間</strong>
                <label><span>日期</span><input type="date" value={editTime.slice(0,10)} onChange={(e) => setEditTime(`${e.target.value}T${editTime.slice(11,16) || "12:00"}`)} /></label>
                <label><span>時間</span><input type="time" step="600" value={editTime.slice(11,16)} onChange={(e) => setEditTime(`${editTime.slice(0,10)}T${e.target.value}`)} /></label>
              </div>
            )}
            <div className="staffEditSectionHeading"><div><span>預約內容</span><h3>修改諮詢項目與數量</h3></div><small>左側調整目前項目，右側可快速新增其他諮詢。</small></div>
            <div className="staffEditColumns">
              <section className="staffCurrentItems">
                <h3>目前已有項目</h3>
                {editLines.map((line) => {
                  const i = items.find((item) => item.id === line.itemId);
                  if (!i) return null;
                  return (
                    <article key={line.lineKey}>
                      <div>
                        <b>{i.title}</b>
                        {i.sub_items?.length > 0 && (
                          <select
                            value={line.subId}
                            onChange={(e) =>
                              setEditLines((v) =>
                                v.map((x) =>
                                  x.lineKey === line.lineKey
                                    ? { ...x, subId: e.target.value }
                                    : x,
                                ),
                              )
                            }
                          >
                            <option value="">請選子項目</option>
                            {i.sub_items.map((s: any) => (
                              <option key={s.id} value={s.id}>
                                {s.title}　NT$ {s.price}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="staffQty">
                        <button onClick={() => qty(i.id, -1, line.lineKey)}>
                          −
                        </button>
                        <b>{line.qty}</b>
                        <button onClick={() => qty(i.id, 1, line.lineKey)}>
                          ＋
                        </button>
                        <button
                          className="removeLine"
                          onClick={() =>
                            setEditLines((v) =>
                              v.filter((x) => x.lineKey !== line.lineKey),
                            )
                          }
                        >
                          刪除
                        </button>
                      </div>
                    </article>
                  );
                })}
                {!editLines.length && <p className="emptyHint">尚未選擇項目</p>}
              </section>
              <section className="staffCatalogItems">
                <h3>新增諮詢項目</h3>
                {items.map((i) => {
                  return (
                    <article key={i.id}>
                      <b>{i.title}</b>
                      <button
                        className="staffAddButton"
                        onClick={() => startAdd(i)}
                      >
                        ＋
                      </button>
                    </article>
                  );
                })}
              </section>
            </div>
            <div className="staffTotalPrice"><b>總金額</b><strong>NT$ {Number(editing.total_price||0).toLocaleString("en-US")}</strong>{editing.payment_status!=="paid"&&editing.status!=="cancelled"&&editing.status!=="expired"&&<button onClick={()=>{setPriceEdit(editing);setPriceValue(String(editing.total_price||0))}}>修改</button>}</div>
            <div className="staffEditFooterActions"><button className="staffEditSave" onClick={saveEdit}>儲存並發送 LINE 通知</button><button className="cancel staffEditCancel" onClick={() => setEditing(null)}>取消</button></div>
          </div>
        </div>
      )}
      {documentLinkEdit&&<div className="modalBackdrop documentLinkBackdrop" onClick={()=>setDocumentLinkEdit(null)}><div className="modal documentLinkModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setDocumentLinkEdit(null)}>×</button><h2>更改諮詢單連結</h2><p>先到 Google 雲端硬碟開啟要使用的文件，複製網址後貼到下方。</p><a className="openGoogleDrive" href="https://drive.google.com/drive/folders/1pihxwGH-FJtWPiCAwBcSvs65L603HVu-?usp=drive_link" target="_blank" rel="noreferrer">開啟<strong>阿嫂諮詢單</strong>資料夾</a><label>Google 文件連結<input autoFocus placeholder="https://docs.google.com/document/d/..." value={documentLinkValue} onChange={e=>setDocumentLinkValue(e.target.value)}/></label><div className="documentLinkActions"><button onClick={()=>void saveDocumentLink()}>確認更改連結</button><button className="cancel" onClick={()=>setDocumentLinkEdit(null)}>取消</button></div></div></div>}
      {documentVersionPicker&&<div className="modalBackdrop" onClick={()=>setDocumentVersionPicker(null)}><div className="modal rebuildDocumentModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setDocumentVersionPicker(null)}>×</button><h2>請選擇要建立的版本</h2><p>一般重建請使用最新資料；歷史版本會保留該次填寫的內容。</p><button onClick={()=>{setDocumentRebuild({...documentVersionPicker,_submissionId:undefined});setDocumentVersionPicker(null)}}>使用目前最新資料（含後台修改）</button><div className="submissionVersionList">{asArray(documentVersionPicker.data_submissions).map((submission:any,index:number)=><button key={submission.id} onClick={()=>{setDocumentRebuild({...documentVersionPicker,_submissionId:submission.id});setDocumentVersionPicker(null)}}><b>第 {asArray(documentVersionPicker.data_submissions).length-index} 次填寫</b><small>{submissionTime(submission.submitted_at)}</small></button>)}</div><button className="cancel" onClick={()=>setDocumentVersionPicker(null)}>取消</button></div></div>}
      {documentRebuild&&<div className="modalBackdrop" onClick={()=>setDocumentRebuild(null)}><div className="modal rebuildDocumentModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setDocumentRebuild(null)}>×</button><h2>重新建立諮詢單</h2><p>請選擇這次要如何建立：</p><button onClick={()=>void generateDocument(documentRebuild,"replace")}><b>覆蓋原諮詢單</b><small>更新連結，原本的文件會移至垃圾桶</small></button><button onClick={()=>void generateDocument(documentRebuild,"new")}><b>建立新的諮詢單</b><small>保留原文件，新檔名會依序加上 .新01、.新02</small></button><button className="cancel" onClick={()=>setDocumentRebuild(null)}>取消</button></div></div>}
      {teacherOverwrite&&<div className="modalBackdrop" onClick={()=>setTeacherOverwrite(null)}><div className="modal teacherOverwriteModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setTeacherOverwrite(null)}>×</button><h2>阿嫂已編輯過此諮詢單</h2><p>覆蓋後，阿嫂已輸入的內容可能無法復原。若仍要覆蓋，請在下方輸入：</p><b>確定覆蓋諮詢單</b><input value={overwritePhrase} onChange={e=>setOverwritePhrase(e.target.value)} placeholder="請輸入指定文字"/><button disabled={overwritePhrase!=="確定覆蓋諮詢單"} onClick={()=>{const target=teacherOverwrite;setTeacherOverwrite(null);void generateDocument(target,"replace",true)}}>確認覆蓋諮詢單</button><button className="cancel" onClick={()=>setTeacherOverwrite(null)}>取消</button></div></div>}
      {priceEdit&&<div className="modalBackdrop" onClick={()=>setPriceEdit(null)}><div className="modal staffPriceModal" onClick={e=>e.stopPropagation()}><button className="staffModalClose" onClick={()=>setPriceEdit(null)}>×</button><h2>修改訂單價格</h2><p>訂單編號：{priceEdit.booking_no}</p><label>新的總金額<div className="priceInput"><span>NT$</span><input autoFocus inputMode="numeric" value={priceValue} onChange={e=>setPriceValue(e.target.value.replace(/[^0-9]/g,""))}/></div></label><button onClick={()=>void savePrice()}>確認修改</button><button className="cancel" onClick={()=>setPriceEdit(null)}>取消</button></div></div>}
      {addPicker && (
        <div
          className="modalBackdrop addSubBackdrop"
          onClick={() => setAddPicker(null)}
        >
          <div
            className="modal staffSubPicker"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="staffModalClose"
              aria-label="關閉"
              onClick={() => setAddPicker(null)}
            >
              ×
            </button>
            <h2>{addPicker.title}</h2>
            <p>請選擇子項目</p>
            <div className="staffSubOptions">
              {addPicker.sub_items.map((sub: any) => (
                <button
                  key={sub.id}
                  className={pickedSubId === sub.id ? "selected" : ""}
                  onClick={() => setPickedSubId(sub.id)}
                >
                  <b>{sub.title}</b>
                  <span>NT$ {Number(sub.price).toLocaleString()}</span>
                </button>
              ))}
            </div>
            <button className="confirmSubAdd" onClick={confirmAdd}>
              確認加入
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
function StaffProfileEditor({value,profiles,change,close,save}:any){const person=value.profile_type==="person",pet=value.profile_type==="pet",self=person&&value.relationship==="本人";return <div className="modalBackdrop returnedEditBackdrop"><div className="modal staffFrontEditor"><button className="staffModalClose" onClick={close}>×</button><h2>編輯諮詢者資料</h2><div className="staffProfileKinds"><b className="selected">{self?"本人":person?"親友":pet?"往生寵物":"過世親友"}</b></div><div className="staffFrontFields">{pet&&<label>寵物主人<select value={value.owner_profile_id||""} onChange={e=>change({...value,owner_profile_id:e.target.value})}><option value="">請選擇</option>{profiles.filter((p:any)=>p.profile_type==="person").map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}{pet&&value.photo_data&&<img className="staffPetPhoto" src={value.photo_data} alt="寵物照片"/>}<label>{pet?"寵物姓名":"姓名"}<input value={value.name||""} onChange={e=>change({...value,name:e.target.value})}/></label>{person&&!self&&<label>他是我的…<input value={value.relationship_detail||""} onChange={e=>change({...value,relationship_detail:e.target.value})}/></label>}{!pet&&<label>性別<select value={value.gender||""} onChange={e=>change({...value,gender:e.target.value})}><option value="">請選擇</option><option>男</option><option>女</option><option>其他</option></select></label>}<label>{pet?"出生日期":"國曆生日"}<input type="date" value={value.birth_date||""} onChange={e=>change({...value,birth_date:e.target.value})}/></label><label>農曆生日<input value={value.lunar_birth_text||""} onChange={e=>change({...value,lunar_birth_text:e.target.value})}/></label>{!pet&&<><label>生肖<input value={value.zodiac||""} onChange={e=>change({...value,zodiac:e.target.value})}/></label><label>出生時辰<input value={value.birth_shichen||""} onChange={e=>change({...value,birth_shichen:e.target.value})}/></label><label>地址<textarea value={value.address||""} onChange={e=>change({...value,address:e.target.value})}/></label></>}{!person&&<><label>國曆往生日期<input type="date" value={value.death_date||""} onChange={e=>change({...value,death_date:e.target.value})}/></label><label>農曆往生日期<input value={value.lunar_death_text||""} onChange={e=>change({...value,lunar_death_text:e.target.value})}/></label><label>往生時辰<input value={value.death_shichen||""} onChange={e=>change({...value,death_shichen:e.target.value})}/></label></>}<label>備註<textarea value={value.notes||""} onChange={e=>change({...value,notes:e.target.value})}/></label></div><div className="returnedEditActions"><button onClick={()=>void save()}>儲存</button><button className="cancel" onClick={close}>取消</button></div></div></div>}
function StaffAnswerEditor({value,profiles,change,close,save}:any){return <div className="modalBackdrop returnedEditBackdrop"><div className="modal staffFrontEditor"><button className="staffModalClose" onClick={close}>×</button><h2>修改問事資料</h2><p className="staffAnswerItem">{value.item_title}{value.sub_items?.length?`－${value.sub_items.join("、")}`:""}</p><div className="staffFrontFields"><label>這個項目是為誰諮詢？<select value={value.targetProfileId||""} onChange={e=>change({...value,targetProfileId:e.target.value})}>{profiles.map((p:any)=><option key={p.id} value={p.id}>{p.name}（{p.relationship_detail||p.relationship}）</option>)}</select></label>{value.questions.map((q:string,i:number)=><label key={i}>問題 {i+1}<textarea value={q} onChange={e=>change({...value,questions:value.questions.map((v:string,n:number)=>n===i?e.target.value:v)})}/></label>)}</div><div className="returnedEditActions"><button onClick={()=>void save()}>儲存</button><button className="cancel" onClick={close}>取消</button></div></div></div>}
