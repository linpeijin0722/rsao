"use client";
import NotebookReturnStatus from "./NotebookReturnStatus";
import ConsultationIssueReview from "../ConsultationIssueReview";
import {consultationIssueIsLocated,summarizeConsultationPolish} from "@/lib/consultation-polish";
import {restoreReturnDraft} from "@/lib/consultation-return-draft";
import ReturnScheduleStatus, {type ReturnSchedule} from "../ReturnScheduleStatus";
import {useReturnDraft} from "../useReturnDraft";
import ConsultationIssueEditor from "../ConsultationIssueEditor";
import HighlightedConsultation from "../HighlightedConsultation";
import { consultationNameCorrection,normalizeConsultationText, consultationReturnHeadings } from "@/lib/consultation-text";
import { useEffect, useMemo, useRef, useState } from "react";

type ReturnItem = { index:number; itemTitle:string; content:string; parseWarning?:string };
type Preview = { bookingNo:string; customerName:string; lineDisplayName:string; linePictureUrl:string; documentId:string; documentUrl:string; returnedAt:string|null; items:ReturnItem[] };
type SendMode = "immediate" | "scheduled";
type PolishIssue = { originalText:string; action:"removed"|"kept"; reason:string; restored?:boolean };
type PolishVersion = { id:string; label:string; content:string; changeSummary:string[]; suspectedIssues:PolishIssue[]; manuallyEdited?:boolean };
type SendSnapshotItem = { index:number; itemTitle:string; versionId:string; versionLabel:string; content:string; nameChangeConfirmation?:{sourceContent:string;content:string} };
const normalizeDraft=normalizeConsultationText;
function reviewVersion(version:PolishVersion|undefined){return version?{...version,...summarizeConsultationPolish(version.content,version.changeSummary,version.suspectedIssues)}:undefined;}

function taipeiDefaults(){
  const taipeiMs=Date.now()+8*60*60*1000;
  const rounded=new Date(Math.ceil((taipeiMs+60_000)/(30*60*1000))*(30*60*1000));
  const pad=(value:number)=>String(value).padStart(2,"0");
  return {date:`${rounded.getUTCFullYear()}-${pad(rounded.getUTCMonth()+1)}-${pad(rounded.getUTCDate())}`,time:`${pad(rounded.getUTCHours())}:${pad(rounded.getUTCMinutes())}`};
}
function scheduleDate(date:string,time:string){return new Date(`${date}T${time}:00+08:00`)}
function scheduleLabel(date:string,time:string){
  const value=scheduleDate(date,time);
  if(!Number.isFinite(value.getTime()))return "";
  const parts=new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",weekday:"short",hour:"numeric",minute:"2-digit",hour12:true}).formatToParts(value);
  const get=(type:string)=>parts.find(part=>part.type===type)?.value||"";
  const week=get("weekday").replace("週","").replace("星期","");
  return `${get("month")}/${get("day")}(${week})${get("dayPeriod")}${get("hour")}:${get("minute")}`;
}
export default function ConsultationReturnPage(){
  const defaults=useMemo(taipeiDefaults,[]);
  const [data,setData]=useState<Preview|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[active,setActive]=useState(0),[selected,setSelected]=useState<number[]>([]),[choiceOpen,setChoiceOpen]=useState(false),[scheduleOpen,setScheduleOpen]=useState(false),[confirmMode,setConfirmMode]=useState<SendMode|null>(null),[editConfirm,setEditConfirm]=useState(false),[skipConfirm,setSkipConfirm]=useState(false),[skipCarousel,setSkipCarousel]=useState(false),[editing,setEditing]=useState(false),[versions,setVersions]=useState<Record<number,PolishVersion[]>>({}),[activeVersionIds,setActiveVersionIds]=useState<Record<number,string>>({}),[sendSnapshot,setSendSnapshot]=useState<SendSnapshotItem[]>([]),[sending,setSending]=useState(false),[completed,setCompleted]=useState<SendMode|null>(null),[scheduleDateValue,setScheduleDateValue]=useState(defaults.date),[scheduleTimeValue,setScheduleTimeValue]=useState(defaults.time),[polishing,setPolishing]=useState(false);
  const [linksBusy,setLinksBusy]=useState(false),[linksStatus,setLinksStatus]=useState(''),[linksFailed,setLinksFailed]=useState(false);
  const linksInFlight=useRef(false);
  const [cancellingId,setCancellingId]=useState('');
  const [schedules,setSchedules]=useState<ReturnSchedule[]>([]),[scheduleError,setScheduleError]=useState('');
  const [draftReady,setDraftReady]=useState(false),[draftRevision,setDraftRevision]=useState(0),[draftSnapshot,setDraftSnapshot]=useState(''),[draftWarning,setDraftWarning]=useState(''),[draftNotice,setDraftNotice]=useState('');
  const [polishSeconds,setPolishSeconds]=useState(0),[polishTiming,setPolishTiming]=useState('');
  const polishCache=useRef(new Map<string,any>()),polishBusy=useRef(false);
  const draftPayload={versions,activeVersionIds,selected,sourceItems:data?.items.map(x=>({index:x.index,content:normalizeDraft(x.content)}))||[]};
  const draft=useReturnDraft(data,draftPayload,draftReady,draftRevision,draftSnapshot);
  async function cancelSchedule(row:ReturnSchedule){
    if(cancellingId||!data)return;
    if(!window.confirm('確定取消這筆尚未發送的排程？取消後可修正內容再重新排程。'))return;
    setCancellingId(row.id);setScheduleError('');
    try{
      const response=await fetch('/api/staff/consultation-return/schedules',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({id:row.id,bookingNo:data.bookingNo})});
      const result=await response.json();
      await refreshSchedules();
      if(!response.ok)throw new Error(result.error||'取消排程失敗');
      setCompleted(null);
    }catch(e){setScheduleError(e instanceof Error?e.message:'取消排程失敗')}finally{setCancellingId('')}
  }
  async function refreshSchedules(){const params=new URLSearchParams(window.location.search);try{const response=await fetch('/api/staff/consultation-return/schedules?bookingNo='+encodeURIComponent(params.get('bookingNo')||''),{cache:'no-store'});const result=await response.json();if(!response.ok)throw new Error(result.error);setSchedules(result.schedules);setScheduleError('')}catch(e){setScheduleError(e instanceof Error?e.message:'排程讀取失敗')}}
  useEffect(()=>{void refreshSchedules();const timer=setInterval(()=>void refreshSchedules(),15000);return()=>clearInterval(timer)},[]);
  useEffect(()=>{if(!polishing)return;setPolishSeconds(0);const timer=setInterval(()=>setPolishSeconds(x=>x+1),1000);return()=>clearInterval(timer)},[polishing]);
  const editorRef=useRef<HTMLTextAreaElement|null>(null);
  const [focusIssue,setFocusIssue]=useState<{index:number;nonce:number}|null>(null);
  const jumpToIssue=(index:number)=>{setFocusIssue({index,nonce:Date.now()})};
  const selectedSet=useMemo(()=>new Set(selected),[selected]);
  const selectedItems=useMemo(()=>data?.items.filter(entry=>selectedSet.has(entry.index))||[],[data,selectedSet]);
  const item=selectedItems[active];
  const itemVersions=item?versions[item.index]||[]:[];
  const activeVersion=reviewVersion(item?itemVersions.find(version=>version.id===(activeVersionIds[item.index]||"original"))||itemVersions[0]:undefined);
  const scheduledValue=useMemo(()=>scheduleDate(scheduleDateValue,scheduleTimeValue),[scheduleDateValue,scheduleTimeValue]);
  const scheduledLabel=useMemo(()=>scheduleLabel(scheduleDateValue,scheduleTimeValue),[scheduleDateValue,scheduleTimeValue]);
  const scheduleMinutes=Number(scheduleTimeValue.slice(0,2))*60+Number(scheduleTimeValue.slice(3,5));
  const outsideRecommendedHours=Number.isFinite(scheduleMinutes)&&(scheduleMinutes<7*60||scheduleMinutes>21*60);

  useEffect(()=>{const params=new URLSearchParams(window.location.search),bookingNo=params.get("bookingNo")||"",documentId=params.get("documentId")||"";
    (async()=>{try{const response=await fetch(`/api/staff/consultation-return?bookingNo=${encodeURIComponent(bookingNo)}&documentId=${encodeURIComponent(documentId)}`);const result=await response.json();if(!response.ok)throw new Error(result.error||'讀取失敗');
    const items:ReturnItem[]=(result.items||[]).map((entry:ReturnItem)=>({...entry,content:normalizeDraft(entry.content)}));setData(result);
    let payload:any={versions:Object.fromEntries(items.map(entry=>[entry.index,[{id:'original',label:'原始版本',content:entry.content,changeSummary:[],suspectedIssues:[]}]])),activeVersionIds:Object.fromEntries(items.map(entry=>[entry.index,'original'])),selected:items.filter(entry=>!entry.parseWarning).map(entry=>entry.index),sourceItems:items.map(x=>({index:x.index,content:x.content}))};
    try{const response=await fetch(`/api/staff/consultation-return/draft?bookingNo=${encodeURIComponent(result.bookingNo)}&documentId=${encodeURIComponent(result.documentId)}`);const saved=await response.json();if(!response.ok)throw new Error(saved.error);
      setDraftRevision(saved.draft?.revision||0);
      if(saved.draft?.payload){const restored=restoreReturnDraft(payload,saved.draft.payload);payload=restored.payload;if(restored.changed)setDraftNotice('Google 文件已更新：變更項目已切換為最新文件內容並取消勾選；舊草稿保留在版本選單，請重新核對姓名與內容後勾選。')}
      setDraftSnapshot(JSON.stringify(saved.draft?.payload||payload));setDraftReady(true);
    }catch(e){setDraftSnapshot(JSON.stringify(payload));setDraftWarning(e instanceof Error?e.message:'無法讀取草稿；自動儲存暫停，請重新整理後重試')}
    setSelected(payload.selected);setVersions(payload.versions);setActiveVersionIds(payload.activeVersionIds);
    }catch(e){setError(e instanceof Error?e.message:'讀取失敗')}finally{setLoading(false)}})();
  },[]);
  useEffect(()=>{if(editing)editorRef.current?.focus()},[editing]);
  useEffect(()=>{setActive(value=>Math.max(0,Math.min(value,selectedItems.length-1)))},[selectedItems.length]);
  useEffect(()=>{const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape"){if(editConfirm)setEditConfirm(false);else if(confirmMode&&!sending)setConfirmMode(null);else if(scheduleOpen)setScheduleOpen(false);else if(choiceOpen)setChoiceOpen(false);else if(skipConfirm)setSkipConfirm(false);else if(editing){setEditing(false);void draft.save()}else if(data?.documentUrl)window.location.href=data.documentUrl;return}if(event.key==="Enter"&&editConfirm){event.preventDefault();setEditConfirm(false);setEditing(true);return}if(choiceOpen||scheduleOpen||confirmMode||skipConfirm||sending||editing)return;const key=event.key.toLowerCase();if(event.key==="ArrowLeft"||key==="q"){event.preventDefault();setActive(value=>Math.max(0,value-1))}if(event.key==="ArrowRight"||key==="e"){event.preventDefault();setActive(value=>Math.min(Math.max(0,selectedItems.length-1),value+1))}if(event.key==="Enter"&&item){event.preventDefault();setEditConfirm(true)}};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[choiceOpen,scheduleOpen,confirmMode,skipConfirm,editConfirm,sending,editing,data,item,selectedItems.length]);

  const toggle=(index:number)=>setSelected(value=>value.includes(index)?value.filter(x=>x!==index):[...value,index].sort((a,b)=>a-b));
  const versionFor=(index:number)=>{const rows=versions[index]||[];return rows.find(version=>version.id===(activeVersionIds[index]||"original"))||rows[0]};
  const makeSnapshot=():SendSnapshotItem[]=>data?data.items.filter(entry=>selectedSet.has(entry.index)).map(entry=>{const version=versionFor(entry.index);return{index:entry.index,itemTitle:entry.itemTitle,versionId:version?.id||"original",versionLabel:version?.label||"原始版本",content:normalizeDraft(version?.content||entry.content)}}):[];
  const identityProblem=(index:number,content:string)=>{
    const source=data?.items.find(entry=>entry.index===index);
    if(!source)return "找不到文件項目";
    const expected=consultationReturnHeadings(source.content),actual=consultationReturnHeadings(content);
    return expected.length&&JSON.stringify(expected)===JSON.stringify(actual)?"":`文件標題：${expected.join("、")||"未辨識"}；所選版本：${actual.join("、")||"未辨識"}`;
  };
  const openFinalConfirmation=(mode:SendMode)=>{
    const snapshot=makeSnapshot();if(!snapshot.length)return alert("請至少選擇一個項目");
    for(const entry of snapshot){if(!identityProblem(entry.index,entry.content))continue;const source=data?.items.find(row=>row.index===entry.index),correction=source&&consultationNameCorrection(source.content,entry.content);
      if(!correction){setActive(selectedItems.findIndex(row=>row.index===entry.index));alert(`項目 ${entry.index} 的項目種類或對象無法核對，請修正後再確認；其他草稿會保留。${identityProblem(entry.index,entry.content)}`);return;}
      if(!window.confirm(`項目 ${entry.index}「${correction.itemLabel}」姓名不同：\n所選版本：${correction.previousName}\n目前 Google 文件：${correction.currentName}\n\n是否保留所選版本的姓名「${correction.previousName}」回傳，並繼續最後確認？（Google 文件姓名不會被修改）`))return;
      entry.nameChangeConfirmation={sourceContent:source!.content,content:entry.content};
    }

    setSendSnapshot(snapshot);setConfirmMode(mode);
  };

  const updateActiveContent=(value:string,manual=true)=>{if(!item||!activeVersion)return;setVersions(current=>({...current,[item.index]:(current[item.index]||[]).map(version=>version.id===activeVersion.id?{...version,content:value,manuallyEdited:manual||version.manuallyEdited}:version)}))};
  const showOriginalIssue=(issue:PolishIssue)=>{if(!item)return;const original=(versions[item.index]||[]).find(row=>row.id==='original');if(!original||!consultationIssueIsLocated(original.content,issue))return;const found=original.suspectedIssues.findIndex(row=>row.originalText===issue.originalText),index=found>=0?found:original.suspectedIssues.length;setVersions(current=>({...current,[item.index]:(current[item.index]||[]).map(row=>row.id==='original'?{...row,suspectedIssues:found>=0?row.suspectedIssues:[...row.suspectedIssues,{...issue,action:'kept',restored:false}]}:row)}));setEditing(false);setActiveVersionIds(current=>({...current,[item.index]:'original'}));setFocusIssue({index,nonce:Date.now()});};
  const restoreIssue=(issueIndex:number)=>{if(!item||!activeVersion)return;const issue=activeVersion.suspectedIssues[issueIndex];if(!issue||issue.action!=="removed"||issue.restored)return;const restored=normalizeDraft(`${activeVersion.content}\n\n${issue.originalText}`);setVersions(current=>({...current,[item.index]:(current[item.index]||[]).map(version=>version.id===activeVersion.id?{...version,content:restored,manuallyEdited:true,suspectedIssues:version.suspectedIssues.map(entry=>entry===issue?{...entry,restored:true}:entry)}:version)}))};
  async function updateDocumentLinks(){if(!data||linksInFlight.current||sending)return;linksInFlight.current=true;setLinksBusy(true);setLinksStatus('正在更新文件上方的紅色清單與連結…');setLinksFailed(false);try{const response=await fetch('/api/staff/consultation-return/links',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({bookingNo:data.bookingNo,documentId:data.documentId})}),result=await response.json();if(!response.ok)throw Error(result.error||'更新失敗，請重試');setLinksStatus('諮詢單連結已更新完成');}catch(error){setLinksFailed(true);setLinksStatus(error instanceof Error?error.message:'更新失敗，請重試');}finally{linksInFlight.current=false;setLinksBusy(false);}}
  async function openLineCustomer(){if(!data)return;window.open("https://chat.line.biz/U7fdf75a6ae75028c4aa102f6b4ebbc7d/","_blank","noopener,noreferrer");try{await navigator.clipboard.writeText(data.lineDisplayName||data.customerName)}catch{window.alert(`請複製 LINE 名稱：${data.lineDisplayName||data.customerName}`)}}
  function openScheduleConfirmation(){
    if(!scheduleDateValue||!scheduleTimeValue)return alert("請選擇排程日期與時間");
    if(!scheduleTimeValue.endsWith(":00")&&!scheduleTimeValue.endsWith(":30"))return alert("排程時間只能選擇整點或半點（00／30 分）");
    if(!Number.isFinite(scheduledValue.getTime())||scheduledValue.getTime()<=Date.now()+30000)return alert("排程時間必須晚於現在，請重新選擇");
    setScheduleOpen(false);openFinalConfirmation("scheduled");
  }
  async function send(mode:SendMode){
    if(!data||sending||linksBusy||!sendSnapshot.length)return;setSending(true);
    try{
      const editedItems=Object.fromEntries(sendSnapshot.map(entry=>[entry.index,entry.content]));
      const response=await fetch("/api/staff/consultation-return",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({sourceItems:data.items.map(item=>({index:item.index,content:item.content})),mode,bookingNo:data.bookingNo,documentId:data.documentId,selectedIndexes:sendSnapshot.map(entry=>entry.index),editedItems,confirmedVersions:sendSnapshot.map(entry=>({index:entry.index,versionId:entry.versionId,versionLabel:entry.versionLabel,content:entry.content,nameChangeConfirmation:entry.nameChangeConfirmation})),skipCarousel,scheduledAt:mode==="scheduled"?scheduledValue.toISOString():undefined})});
      const result=await response.json();if(!response.ok)throw new Error(result.error||"回傳失敗");
      if(mode==="immediate")setData(current=>current?{...current,returnedAt:result.returnedAt||current.returnedAt}:current);
      setVersions(current=>{const next={...current};for(const sent of sendSnapshot){const chosen=(current[sent.index]||[]).find(version=>version.id===sent.versionId);next[sent.index]=[{...(chosen||{id:sent.versionId,label:sent.versionLabel,changeSummary:[],suspectedIssues:[]}),content:sent.content}]};return next});
      void refreshSchedules();setConfirmMode(null);setCompleted(mode);
      if(mode==="immediate")window.dispatchEvent(new Event("rsao-consultation-returned"));
    }catch(err){alert(err instanceof Error?err.message:"回傳失敗")}finally{setSending(false)}
  }
  async function polishCurrent(force=false){
    if(!item||!activeVersion||polishBusy.current)return;
    polishBusy.current=true;
    const content=activeVersion.content;
    setPolishing(true);
    try{
      let result=force?undefined:polishCache.current.get(content);
      if(!result){const response=await fetch("/api/staff/consultation-return/polish",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({content})});
      result=await response.json();
      if(!response.ok)throw new Error(result.error||"AI 潤飾失敗");
      if(polishCache.current.size>=10)polishCache.current.clear();polishCache.current.set(content,result);setPolishTiming(`上次處理耗時 ${Math.round((result.elapsedMs||0)/1000)} 秒`)}else setPolishTiming("已使用相同內容的潤飾結果");
      const number=(versions[item.index]||[]).filter(version=>version.id.startsWith("ai-")).length+1,id=`ai-${Date.now()}`,next:PolishVersion={id,label:`AI 版本 ${number}`,content:normalizeDraft(result.polished),changeSummary:Array.isArray(result.changeSummary)?result.changeSummary:[],suspectedIssues:Array.isArray(result.suspectedIssues)?result.suspectedIssues:[]};
      setVersions(current=>({...current,[item.index]:[...(current[item.index]||[]),next]}));setActiveVersionIds(current=>({...current,[item.index]:id}));
      setEditing(false);
    }catch(err){alert(err instanceof Error?err.message:"AI 潤飾失敗")}finally{polishBusy.current=false;setPolishing(false)}
  }

  if(loading)return <main className="returnResultPage"><div className="returnResultCard returnResultStatus">正在讀取 Google 諮詢單…</div></main>;
  if(error)return <main className="returnResultPage"><div className="returnResultCard returnResultStatus"><h1>無法開啟回傳頁面</h1><p>{error}</p><a href="/staff">回預約後台</a></div></main>;
  if(!data)return null;
  const returnedTime=data.returnedAt?new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(data.returnedAt)):"";
  const confirmedVersionText=sendSnapshot.length===1?`「${sendSnapshot[0].versionLabel}」`:`所選的 ${sendSnapshot.length} 個版本`;
  return <main className="returnResultPage"><h1 className="returnResultPageTitle">回傳諮詢結果</h1><section className="returnResultCard">
    <header className="returnResultHeader"><div className="returnResultCustomerRow"><button className="returnResultLineProfile" onClick={()=>void openLineCustomer()} title="開啟 LINE 後台並複製 LINE 名稱">{data.linePictureUrl?<img src={data.linePictureUrl} alt="LINE 頭像"/>:<span>LINE</span>}<b>{data.lineDisplayName||"LINE 用戶"}</b></button><div className="returnResultIdentity"><h1>{data.customerName}</h1><p>訂單編號：{data.bookingNo}</p></div></div><a className="returnResultEditLink" href={data.documentUrl}>返回 Google 文件編輯</a></header><NotebookReturnStatus bookingNo={data.bookingNo} documentId={data.documentId}/><div className="returnDocumentLinkTools"><button type="button" disabled={linksBusy||sending} onClick={()=>void updateDocumentLinks()}>{linksBusy?'更新中…':'更新諮詢單連結'}</button>{linksStatus&&<small role={linksFailed?'alert':'status'} className={linksFailed?'failed':''}>{linksStatus}</small>}</div>
    {draftNotice&&<p role="status">{draftNotice}</p>}<ReturnScheduleStatus schedules={schedules} onCancel={row=>void cancelSchedule(row)} cancellingId={cancellingId}/>{scheduleError&&<p role="alert">{scheduleError}<button onClick={()=>void refreshSchedules()}>重試讀取排程</button></p>}
    <div className="returnDraftStatus" role="status">{draftWarning?<strong>{draftWarning}（尚未自動儲存）</strong>:draft.status==='saving'?'正在儲存草稿…':draft.status==='pending'?'修改待儲存…':draft.status==='failed'?<><strong>{draft.problem}</strong><button onClick={()=>void draft.save()}>重試儲存</button></>:draft.status==='saved'?'✓ 草稿已儲存':'草稿將自動儲存'}{polishTiming&&<span>{polishTiming}</span>}</div>
    {!completed&&data.items.some(entry=>entry.parseWarning)&&<aside className="returnParseWarnings" role="status"><h2>部分項目需要確認</h2>{data.items.filter(entry=>entry.parseWarning).map(entry=><p key={entry.index}><b>{entry.itemTitle}</b><br/>{entry.parseWarning}</p>)}<a href={data.documentUrl} target="_blank" rel="noreferrer">開啟原 Google 文件檢查</a><button type="button" onClick={()=>window.location.reload()}>修正後重新整理</button></aside>}{completed?<div className="returnResultSuccess"><div>{completed==="scheduled"?"◷":"✓"}</div><h2>{completed==="scheduled"?"諮詢結果已完成排程":"諮詢結果已回傳 LINE"}</h2><p>{completed==="scheduled"?`訊息將於 ${scheduledLabel} 自動傳送。`:"已完成傳送。你可以回 Google 文件繼續編輯。"}</p><a href={data.documentUrl}>返回 Google 文件</a></div>:<><div className="returnResultSelect"><div className="returnResultSelectHeading"><b>選擇要回傳的項目</b><span><button onClick={()=>setSelected(data.items.filter(entry=>!entry.parseWarning).map(entry=>entry.index))}>全部選取</button><button onClick={()=>setSelected([])}>全部取消</button></span></div><div>{data.items.map(entry=><label key={entry.index} className={selectedSet.has(entry.index)?"selected":""}><input type="checkbox" disabled={!!entry.parseWarning} checked={selectedSet.has(entry.index)} onChange={()=>toggle(entry.index)}/><span>{entry.index}</span><strong>{entry.itemTitle}{entry.parseWarning&&<small>（待確認文件格式）</small>}</strong></label>)}</div></div>
      {item&&activeVersion&&<><div className="returnResultPager"><button disabled={active===0} onClick={()=>{setEditing(false);setActive(value=>Math.max(0,value-1))}}>‹</button><div><small>預覽 {active+1} / {selectedItems.length}</small><h2>項目 {item.index}｜{item.itemTitle}</h2></div><button disabled={active===selectedItems.length-1} onClick={()=>{setEditing(false);setActive(value=>Math.min(selectedItems.length-1,value+1))}}>›</button></div><article className="returnResultPreview" tabIndex={0} onDoubleClick={()=>!editing&&setEditConfirm(true)}><div className="returnResultPreviewTitle"><span>LINE 將回傳以下內容</span><div className="returnResultPolishTools" onDoubleClick={event=>event.stopPropagation()}><label>目前版本<select value={activeVersion.id} onChange={event=>{setEditing(false);setActiveVersionIds(current=>({...current,[item.index]:event.target.value}))}}>{itemVersions.map(version=><option key={version.id} value={version.id}>{version.label}{version.manuallyEdited?"（已編輯）":""}</option>)}</select></label><button type="button" disabled={polishing} onClick={()=>void polishCurrent()} title="潤飾目前版本；相同內容優先使用已有結果">{polishing?`潤飾中… ${polishSeconds} 秒`:"✦ AI 潤飾"}</button><button type="button" disabled={polishing} onClick={()=>void polishCurrent(true)}>重新產生</button></div><em>{editing?"編輯中，可點錯誤提醒定位；點旁邊即完成並自動儲存":"按 Enter 可編輯"}</em></div>{editing?<ConsultationIssueEditor key={`${item.index}:${activeVersion.id}`} value={activeVersion.content} issues={activeVersion.suspectedIssues} focusRequest={focusIssue} onChange={updateActiveContent} onDone={()=>{setEditing(false);void draft.save()}}/>:<HighlightedConsultation content={activeVersion.content} issues={activeVersion.suspectedIssues} focusRequest={focusIssue}/>}{activeVersion.id!=="original"&&<div className="returnPolishReview" onDoubleClick={event=>event.stopPropagation()}><section><h3>本次整理說明</h3>{activeVersion.changeSummary.length?<ul>{activeVersion.changeSummary.map((line,index)=><li key={index}>{line}</li>)}</ul>:<p>僅整理原文，沒有另外補充內容。</p>}{activeVersion.manuallyEdited&&<small>此版本後來曾手動編輯，以上說明產生於手動編輯前。</small>}</section><section className={activeVersion.suspectedIssues.length?"hasIssues":""}><h3>疑似錯誤提醒</h3>{activeVersion.suspectedIssues.length?activeVersion.suspectedIssues.map((issue,index)=><ConsultationIssueReview key={index} issue={issue} content={activeVersion.content} originalContent={itemVersions.find(row=>row.id==='original')?.content||''} onLocate={()=>jumpToIssue(index)} onRestore={()=>restoreIssue(index)} onOriginal={()=>showOriginalIssue(issue)}/>):<p>沒有發現需要另外確認的疑似錯誤。</p>}</section></div>}</article></>}
      <footer className="returnResultFooter"><button className={`skipCarouselButton ${skipCarousel?"selected":""}`} onClick={()=>skipCarousel?setSkipCarousel(false):setSkipConfirm(true)}><span>{skipCarousel?"✓ 這次不回傳輪播訊息":"這次不要回傳輪播訊息"}</span>{skipCarousel&&<small>已勾選，只傳送文字結果</small>}</button><button className="returnSendButton" disabled={!selected.length||linksBusy} onClick={()=>setChoiceOpen(true)}><span>確認傳送（{selected.length} 項）</span>{returnedTime&&<small>上次回傳時間：{returnedTime}</small>}</button></footer></>}
  </section>
  {editConfirm&&<div className="returnConfirmBackdrop" onClick={()=>setEditConfirm(false)}><div className="returnConfirmModal returnEditConfirm" onClick={event=>event.stopPropagation()}><span>編輯確認</span><h2>確定要編輯這項回傳內容？</h2><p>編輯後，LINE 將傳送你修改過的版本，不會改動原本的 Google 文件。</p><div className="returnConfirmActions"><button onClick={()=>setEditConfirm(false)}>取消</button><button onClick={()=>{setEditConfirm(false);setEditing(true)}}>開始編輯</button></div></div></div>}
  {skipConfirm&&<div className="returnConfirmBackdrop" onClick={()=>setSkipConfirm(false)}><div className="returnConfirmModal" onClick={event=>event.stopPropagation()}><span>傳送方式確認</span><h2>這次不要回傳輪播訊息？</h2><p>確認後，本次只會傳送勾選的文字諮詢結果，不會在最後附上圖片輪播。</p><div className="returnConfirmActions"><button onClick={()=>setSkipConfirm(false)}>取消</button><button onClick={()=>{setSkipCarousel(true);setSkipConfirm(false)}}>確認不要輪播</button></div></div></div>}
  {choiceOpen&&<div className="returnConfirmBackdrop" onClick={()=>setChoiceOpen(false)}><div className="returnConfirmModal returnDeliveryChoice" onClick={event=>event.stopPropagation()}><button className="returnConfirmClose" onClick={()=>setChoiceOpen(false)}>×</button><span>選擇傳送時間</span><h2>這次要如何傳送？</h2><p>兩種方式都會再顯示最後確認，確認後才會執行。</p><div className="returnDeliveryButtons"><button onClick={()=>{setChoiceOpen(false);openFinalConfirmation("immediate")}}><b>立即傳送</b><small>確認後立刻傳送給 LINE 用戶</small></button><button onClick={()=>{setChoiceOpen(false);setScheduleOpen(true)}}><b>排程傳送</b><small>指定日期與時間自動傳送</small></button></div></div></div>}
  {scheduleOpen&&<div className="returnConfirmBackdrop" onClick={()=>setScheduleOpen(false)}><div className="returnConfirmModal returnSchedulePicker" onClick={event=>event.stopPropagation()}><button className="returnConfirmClose" onClick={()=>setScheduleOpen(false)}>×</button><span>排程傳送</span><h2>選擇傳送日期與時間</h2><p>系統會保存目前預覽內容；時間以每半小時為單位，可選整點或半點。</p><div className="returnScheduleFields"><label><span>傳送日期</span><input type="date" value={scheduleDateValue} min={new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Taipei"})} onChange={event=>setScheduleDateValue(event.target.value)}/></label><label><span>傳送時間</span><input type="time" step="1800" value={scheduleTimeValue} onChange={event=>setScheduleTimeValue(event.target.value)}/><small>僅可選 00 或 30 分</small></label></div><div className="returnConfirmActions"><button onClick={()=>setScheduleOpen(false)}>取消</button><button onClick={openScheduleConfirmation}>下一步確認</button></div></div></div>}
  {confirmMode&&<div className="returnConfirmBackdrop" onClick={()=>!sending&&setConfirmMode(null)}><div className={`returnConfirmModal returnVersionConfirm ${confirmMode==="scheduled"?"returnScheduleConfirm":""}`} onClick={event=>event.stopPropagation()}><button className="returnConfirmClose" disabled={sending} onClick={()=>setConfirmMode(null)}>×</button><span>{confirmMode==="scheduled"?(outsideRecommendedHours?"非建議時段提醒":"排程最後確認"):"發送版本最後確認"}</span><h2>確認保留並{confirmMode==="scheduled"?"排程傳送":"發送"}{confirmedVersionText}嗎？</h2><p>{confirmMode==="scheduled"&&outsideRecommendedHours&&<><strong className="returnScheduleWarning">此時間位於建議聯繫時段（上午 7:00 至晚上 9:00）之外，可能打擾用戶休息，請再次確認是否仍要排程。</strong><br/></>}{confirmMode==="scheduled"?`訊息將於 ${scheduledLabel} 傳送。`:"按下確認後會立即傳送。"}傳送成功後只保留以下已確認版本，其他暫存版本會清除。{skipCarousel&&<><br/><strong>本次已選擇不傳送輪播訊息。</strong></>}</p><div className="returnVersionConfirmList">{sendSnapshot.map(entry=>{const version=reviewVersion((versions[entry.index]||[]).find(row=>row.id===entry.versionId));return <article key={entry.index}><header><span>項目 {entry.index}</span><b>{entry.itemTitle}</b><strong>{entry.versionLabel}{version?.manuallyEdited?"（已手動編輯）":""}</strong></header><pre>{entry.content}</pre>{version&&version.id!=="original"&&<div><section><h4>本次整理說明</h4>{version.changeSummary.length?<ul>{version.changeSummary.map((line,index)=><li key={index}>{line}</li>)}</ul>:<p>僅整理原文，沒有另外補充內容。</p>}</section>{version.suspectedIssues.length>0&&<section className="confirmIssueSummary"><h4>疑似錯誤提醒</h4>{version.suspectedIssues.map((issue,index)=><p key={index}><b>{issue.action==="removed"&&!issue.restored?"已刪除":consultationIssueIsLocated(version.content,issue)?"已保留":"原句已變更"}</b>「{issue.originalText}」－{issue.reason}</p>)}</section>}</div>}</article>})}</div><div className="returnConfirmActions"><button disabled={sending} onClick={()=>{setConfirmMode(null);if(confirmMode==="scheduled")setScheduleOpen(true)}}>{confirmMode==="scheduled"?"返回更改":"取消"}</button><button disabled={sending} onClick={()=>void send(confirmMode)}>{sending?(confirmMode==="scheduled"?"建立排程中…":"傳送中…"):`確認保留並${confirmMode==="scheduled"?"排程傳送":"發送"}${confirmedVersionText}`}</button></div></div></div>}
  </main>;
}

