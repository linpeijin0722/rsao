import {consultationNameCorrection,consultationReturnHeadings} from "@/lib/consultation-text";
import { adminSupabase } from "@/lib/supabase";
import {
  getConsultationReturnPreview,
  refreshConsultationNotebook,
  markConsultationResultReturned,
  moveConsultationDocumentToReturnedFolder,
  normalizeConsultationReturnText,
} from "@/lib/google-consultation-docs";
import { pushConsultationResultCarousel, pushLineText } from "@/lib/line-message";

const one = (value: any) => Array.isArray(value) ? value[0] : value;

export type PreparedConsultationReturn = {
  bookingNo: string;
  documentId: string;
  lineUserId: string;
  method: string;
  videoSlotStart?: string | null;
  skipCarousel: boolean;
  items: Array<{
    index: number; itemTitle: string; content: string; sourceContent?:string; nameChangeConfirmation?:{sourceContent:string;content:string};
    bookingDetailId?: string; itemId?: string; profileId?: string; targetProfileId?: string | null; consultationCreatedAt?: string | null;
  }>;
};

const itemKind = (detail: any) => {
  const code = one(detail.booking_items)?.code || "";
  const title = String(detail.item_title || "");
  const subs = (detail.booking_detail_sub_items || []).map((entry: any) => String(entry.sub_item_title || ""));
  const personalLove = subs.some((value: string) => value.includes("個人感情運")) || title.includes("個人感情運");
  return {
    relation: code === "past-life-relationship" || title.includes("與他人前世關係"),
    marriage: (code === "marriage-bazi" || title.includes("感情運勢") || title.includes("合婚") || title.includes("合八字") || title.includes("關係合盤")) && !personalLove,
  };
};

export async function returnItemBindings(bookingId: string, pageCount?:number) {
  const { data, error } = await adminSupabase().from("booking_details").select(
    "id,item_id,item_title,created_at,google_document_created_at,booking_items(code),booking_detail_sub_items(sub_item_title),booking_consultation_answers(profile_id,consultation_profiles(name),booking_answer_participants(profile_id,position,consultation_profiles(name)))",
  ).eq("booking_id", bookingId).order("created_at", { ascending: true });
  if (error) throw error;
  const expandedCount=(data||[]).reduce((count:number,detail:any)=>{
    const answer=one(detail.booking_consultation_answers);if(!answer)return count;
    const targets=(answer.booking_answer_participants||[]).filter((entry:any)=>String(entry.profile_id||"")!==String(answer.profile_id||""));
    const kind=itemKind(detail);return count+(kind.relation?1+targets.length:kind.marriage&&targets.length?targets.length:1);
  },0);
  return (data || []).flatMap((detail: any) => {
    const answer = one(detail.booking_consultation_answers);
    if (!answer) return [];
    const kind = itemKind(detail);
    const primaryId = String(answer.profile_id || "");
    const targets = (answer.booking_answer_participants || []).slice()
      .sort((a: any, b: any) => Number(a.position) - Number(b.position))
      .filter((entry: any) => String(entry.profile_id || "") !== primaryId);
    const pages = kind.relation&&pageCount===expandedCount ? [null,...targets] : (kind.relation || kind.marriage) && targets.length ? targets : [null];
    return pages.map((target: any) => ({
      bookingDetailId: detail.id, itemId: detail.item_id, profileId: primaryId,
      headingName: kind.marriage ? "" : String(one(target?.consultation_profiles)?.name || one(answer.consultation_profiles)?.name || ""),
      targetProfileId: target?.profile_id || null, consultationCreatedAt: detail.google_document_created_at || detail.created_at,
    }));
  });
}

function splitLineText(value: string, limit = 4500) {
  const chars = Array.from(value.trim());
  const chunks: string[] = [];
  while (chars.length) {
    let take = Math.min(limit, chars.length);
    if (chars.length > limit) {
      const probe = chars.slice(0, take).join("");
      const lastBreak = Math.max(probe.lastIndexOf("\n"), probe.lastIndexOf("。"));
      if (lastBreak > Math.floor(limit * 0.6)) take = Array.from(probe.slice(0, lastBreak + 1)).length;
    }
    chunks.push(chars.splice(0, take).join("").trim());
  }
  return chunks.filter(Boolean);
}

export async function bookingForConsultationReturn(bookingNo: string, requestedDocumentId: string) {
  const db = adminSupabase();
  const { data: booking, error } = await db.from("bookings").select(
    "id,booking_no,slot_start,consultation_result_returned_at,customers(line_user_id,line_display_name,line_picture_url,full_name),consultation_methods(code),booking_details(id,item_title,google_document_id,google_document_url)",
  ).eq("booking_no", bookingNo).single();
  if (error || !booking) throw new Error(error?.message || "找不到訂單");
  const details = Array.isArray(booking.booking_details) ? booking.booking_details : [];
  const documents = details.map((detail: any) => {
    const urlId = String(detail.google_document_url || "").match(/\/document\/d\/([a-zA-Z0-9_-]+)/)?.[1] || "";
    return { ...detail, google_document_id: detail.google_document_id || urlId };
  }).filter((detail: any) => detail.google_document_id);
  const detail = requestedDocumentId
    ? documents.find((entry: any) => entry.google_document_id === requestedDocumentId)
    : documents[0];
  if (!detail) throw new Error("找不到這筆訂單的 Google 諮詢單");
  return { booking, detail, customer: one(booking.customers), method: one(booking.consultation_methods) };
}

export async function prepareConsultationReturn(args: {
  bookingNo: string;
  documentId: string;
  selectedIndexes: unknown;
  editedItems: unknown;
  skipCarousel: boolean;
  sourceItems?: {index:number;content:string}[];
  nameChanges?:{index:number;sourceContent:string;content:string}[];
}) {
  const selected = Array.isArray(args.selectedIndexes)
    ? [...new Set(args.selectedIndexes.map((value: unknown) => Number(value)).filter((value: number) => Number.isInteger(value) && value > 0))]
    : [];
  if (!args.bookingNo || !selected.length) throw new Error("請至少選擇一個要回傳的項目");
  const editedItems = args.editedItems && typeof args.editedItems === "object" ? args.editedItems as Record<string, unknown> : {};
  const { booking, detail, customer, method } = await bookingForConsultationReturn(args.bookingNo, args.documentId);
  if (!customer?.line_user_id) throw new Error("這位用戶沒有 LINE UID，無法回傳");
  const freshItems = await getConsultationReturnPreview(detail.google_document_id);
  const unreadable = freshItems.find(item => selected.includes(item.index) && item.parseWarning);
  if (unreadable) throw new Error(unreadable.parseWarning);
  const bindings = await returnItemBindings(booking.id,freshItems.length);
  const authoritative=correctReturnHeadings(freshItems,bindings);
  if(args.sourceItems)for(const index of selected){
   const previous=args.sourceItems.find(row=>row.index===index),current=authoritative.find(row=>row.index===index);
   if(!previous||!current||normalizeConsultationReturnText(previous.content)!==normalizeConsultationReturnText(current.content))throw Error(`項目 ${index} 的文件已更新，請重新整理後核對，未傳送。`);
  }
  const items = correctReturnHeadings(freshItems, bindings).filter((item) => selected.includes(item.index)).map((item) => ({
    ...item,
    sourceContent:item.content,
    nameChangeConfirmation:args.nameChanges?.find(row=>row.index===item.index)?{
      sourceContent:normalizeConsultationReturnText(args.nameChanges.find(row=>row.index===item.index)!.sourceContent),
      content:normalizeConsultationReturnText(args.nameChanges.find(row=>row.index===item.index)!.content),
    }:undefined,
    content: normalizeConsultationReturnText(
      Object.prototype.hasOwnProperty.call(editedItems, String(item.index))
        ? String(editedItems[String(item.index)] || "")
        : item.content,
    ),
    ...(bindings[item.index - 1] || {}),
  }));
  if (!items.length) throw new Error("找不到選取的諮詢結果");
  assertReturnIdentity(items,correctReturnHeadings(freshItems,bindings));
  return {
    bookingNo: args.bookingNo,
    documentId: detail.google_document_id,
    lineUserId: customer.line_user_id,
    method: method?.code || "text",
    videoSlotStart: booking.slot_start || null,
    skipCarousel: args.skipCarousel,
    items,
  } satisfies PreparedConsultationReturn;
}

export async function deliverPreparedConsultationReturn(payload: PreparedConsultationReturn, site: string) {
  // Validate every item before the first LINE message, including saved schedule payloads.
  const {booking,customer}=await bookingForConsultationReturn(payload.bookingNo,payload.documentId);
  if(customer?.line_user_id!==payload.lineUserId)throw Error('回傳用戶與訂單不符，未傳送');
  const latest=await getConsultationReturnPreview(payload.documentId);
  assertReturnIdentity(payload.items,correctReturnHeadings(latest,await returnItemBindings(booking.id,latest.length)));
  try{await refreshConsultationNotebook(payload.documentId);}catch(error){throw Error('諮詢單連結更新失敗，本次尚未傳送：'+(error instanceof Error?error.message:'請稍後重試'));}
  // The link update must not hide a concurrent edit to the result itself.
  const afterLinks=await getConsultationReturnPreview(payload.documentId);
  assertReturnIdentity(payload.items,correctReturnHeadings(afterLinks,await returnItemBindings(booking.id,afterLinks.length)));
  let messageCount = 0;
  for (const item of payload.items) {
    const chunks = splitLineText(item.content);
    if (!chunks.length) throw new Error(`項目 ${item.index} 沒有可回傳的內容`);
    for (const chunk of chunks) {
      await pushLineText(payload.lineUserId, chunk);
      messageCount += 1;
    }
  }
  if (!payload.skipCarousel) {
    await pushConsultationResultCarousel({
      userId: payload.lineUserId,
      method: payload.method,
      bookingNo: payload.bookingNo,
      site,
    });
  }
  const returnedAt = new Date().toISOString();
  const historyRows = payload.items.filter((item) => item.bookingDetailId && item.itemId && item.profileId).map((item) => ({
    booking_detail_id: item.bookingDetailId,
    item_id: item.itemId,
    profile_id: item.profileId,
    target_profile_id: item.targetProfileId || null,
    page_index: item.index,
    item_title: item.itemTitle,
    result_content: item.content,
    consultation_method: payload.method,
    consultation_created_at: item.consultationCreatedAt || returnedAt,
    video_slot_start: payload.method === "video" ? payload.videoSlotStart || null : null,
    returned_at: returnedAt,
  }));
  if (historyRows.length) {
    const { error: historyError } = await adminSupabase().from("consultation_result_history").upsert(historyRows, { onConflict: "booking_detail_id,page_index" });
    if (historyError) console.error("保存諮詢結果歷史失敗", historyError);
  }
  const { error } = await adminSupabase().from("bookings")
    .update({ consultation_result_returned_at: returnedAt })
    .eq("booking_no", payload.bookingNo);
  if (error) throw error;
  try { await markConsultationResultReturned(payload.documentId, site, returnedAt, payload.bookingNo); }
  catch (markError) { console.error("更新 Google 諮詢單回傳狀態失敗", markError); }
  try { await moveConsultationDocumentToReturnedFolder(payload.documentId); }
  catch (moveError) { console.error("移動 Google 諮詢單到已回傳資料夾失敗", moveError); }
  return { returnedAt, messageCount };
}

export function assertReturnIdentity(items:{index:number;content:string;sourceContent?:string;nameChangeConfirmation?:{sourceContent:string;content:string}}[],fresh:{index:number;content:string;parseWarning?:string}[]){
 const headings=consultationReturnHeadings;
 for(const item of items){
  const source=fresh.find(row=>row.index===item.index);
  if(!source||source.parseWarning)throw Error(`項目 ${item.index} 的文件對應已改變，請重新整理並核對，未傳送。`);
  const expected=headings(source.content),actual=headings(item.content);
  const approval=item.nameChangeConfirmation;
  const approvedNameOnly=approval&&normalizeConsultationReturnText(approval.sourceContent)===normalizeConsultationReturnText(source.content)&&normalizeConsultationReturnText(approval.content)===normalizeConsultationReturnText(item.content)&&consultationNameCorrection(source.content,item.content)!==null;
  if((expected.length===0||JSON.stringify(expected)!==JSON.stringify(actual))&&!approvedNameOnly)throw Error(`項目 ${item.index} 姓名或項目標籤與 Google 文件不符，未傳送。文件標題：${expected.join("、").slice(0,120)||"未辨識"}；所選版本：${actual.join("、").slice(0,120)||"未辨識"}。請切換原始版本或修正正式標題後再確認。`);
  if(item.sourceContent!==undefined&&normalizeConsultationReturnText(item.sourceContent)!==normalizeConsultationReturnText(source.content))throw Error(`項目 ${item.index} 的 Google 文件已更新，請取消舊排程並重新核對內容，未傳送。`);
 }
 for(let i=0;i<items.length;i++)for(let j=0;j<i;j++){
  if(normalizeConsultationReturnText(items[i].content)===normalizeConsultationReturnText(items[j].content))throw Error('不同項目的回傳內容完全相同，請核對是否誤用了另一項草稿，未傳送。');
 }
}

export function correctReturnHeadings<T extends {index:number;itemTitle:string;content:string}>(items:T[], bindings:{headingName?:string}[]):T[] {
  return items.map(item=>{
    const name=bindings[item.index-1]?.headingName;
    if(!name)return item;
    const fix=(value:string)=>value.replace(/^([^\n【]+)【([^】]*前世[^】]*)】/gm,(heading,names,label)=>{
      const prefix=names.trim();
      const repeated=prefix.length>name.length&&prefix.length%name.length===0&&name.repeat(prefix.length/name.length)===prefix;
      return repeated||prefix.split(/[&＆]/).map((entry:string)=>entry.trim()).includes(name)?name+"【"+label+"】":heading;
    });
    return {...item,itemTitle:fix(item.itemTitle),content:fix(item.content)};
  });
}
