import {paymentReportHandled,paymentReportEligibility} from "./payment-review";
import { parseTaipeiDateTime, taipeiDateKey } from "./taipei-time";

const DAY = 86400000;
export type PendingKind = "video" | "text" | "result" | "newborn" | "payment" | "special" | "video-unwritten";
export type PendingEntry = { booking: any; kind: PendingKind; dueAt: number };
const instant = (value: unknown) => value ? parseTaipeiDateTime(String(value)).getTime() : NaN;
export function resultReturnedAt(booking: any): string | null {
  return booking.consultation_result_returned_at || booking.consultation_result_manual_at || booking.consultation_result_detected_at || null;
}
export function isStaffTestBooking(booking: any): boolean {
  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const name = String(customer?.full_name || "").trim(), line = String(customer?.line_display_name || "").trim().toLowerCase();
  return (name === "林珮均" && line === "peggy") || (name === "林啟恩" && line === "nnn");
}
export function isNewbornNaming(booking: any): boolean {
  return (booking.booking_details || []).some((detail: any) =>
    String(detail.item_title || "").includes("新生兒命名") ||
    (detail.booking_detail_sub_items || []).some((sub: any) => String(sub.sub_item_title || "").includes("新生兒命名")) ||
    String(detail.booking_items?.code || "").toLowerCase() === "newborn-naming"
  );
}
export function pendingBookings(bookings: any[], now = Date.now()): PendingEntry[] {
  const entries: PendingEntry[] = [];
  for (const booking of bookings) {
    const methodForVideo=Array.isArray(booking.consultation_methods)?booking.consultation_methods[0]:booking.consultation_methods;
    const videoStart=instant(booking.slot_start);
    if(methodForVideo?.code==='video'&&booking.payment_status==='paid'&&!isStaffTestBooking(booking)&&!['cancelled','canceled','expired','refunded'].includes(booking.status)&&!resultReturnedAt(booking)&&Number.isFinite(videoStart)&&videoStart>now)entries.push({booking,kind:'video-unwritten',dueAt:videoStart});
    if(booking.special_note?.pending&&String(booking.special_note.content||'').trim()){entries.push({booking,kind:"special",dueAt:instant(booking.special_note.updated_at)||now});continue;}
    if (isStaffTestBooking(booking)) continue;
    if (booking.transfer_status === "reported" && !paymentReportHandled(booking) && paymentReportEligibility(booking,now).allowed) {
      const reported=instant(booking.transfer_reported_at || booking.created_at);
      entries.push({booking,kind:"payment",dueAt:Number.isFinite(reported)?reported:now});
      continue;
    }
    if (resultReturnedAt(booking)) continue;
    if (booking.payment_status !== "paid" || ["cancelled", "canceled", "expired", "refunded"].includes(booking.status)) continue;
    let dueAt = NaN;
    let kind: PendingKind;
    if (isNewbornNaming(booking)) {
      kind = "newborn";
      // 新生兒命名付款後立即列入，與是否已填寫資料無關。
      dueAt = instant(booking.paid_at || booking.created_at);
    } else if (booking.data_submitted_at) {
      if (resultReturnedAt(booking)) continue;
      kind = "result";
      dueAt = instant(booking.data_submitted_at) + 14 * DAY;
    } else {
      const method = Array.isArray(booking.consultation_methods) ? booking.consultation_methods[0] : booking.consultation_methods;
      if (method?.code === "video") {
        kind = "video";
        if (Number.isFinite(instant(booking.slot_start))) dueAt = instant(taipeiDateKey(booking.slot_start)) - 7 * DAY;
      } else if (method?.code === "text") {
        kind = "text";
        if (Number.isFinite(instant(booking.paid_at))) dueAt = instant(taipeiDateKey(booking.paid_at)) + DAY + 12 * 3600000;
      } else continue;
    }
    if (Number.isFinite(dueAt) && now >= dueAt) entries.push({ booking, kind, dueAt });
  }
  return entries.sort((a, b) => a.dueAt - b.dueAt || String(a.booking.id).localeCompare(String(b.booking.id)));
}

/** Only the current documents count; historical versions cannot complete a new one. */
export function currentDocumentIds(booking: any): string[] {
  return [...new Set<string>((booking.booking_details || []).map((detail: any) =>
    String(detail.google_document_id || String(detail.google_document_url || "").match(/\/document\/d\/([\w-]+)/)?.[1] || ""),
  ).filter(Boolean))];
}

/** A delayed GET must not erase a confirmed return, unless the document changed. */
export function mergeReturnedBookings(current:any[],incoming:any[]){
 const previous=new Map(current.map(row=>[row.id||row.booking_no,row]));
 return incoming.map(row=>{const old=previous.get(row.id||row.booking_no);if(!old)return row;
  const next={...row};if((old.special_note?.revision||0)>(row.special_note?.revision||0))next.special_note=old.special_note;
  if(JSON.stringify(currentDocumentIds(old).sort())!==JSON.stringify(currentDocumentIds(row).sort()))return next;for(const field of ['consultation_result_returned_at','consultation_result_manual_at','consultation_result_detected_at'])if(!next[field]&&old[field])next[field]=old[field];return next;
 });
}

export function videoDaysUntil(slotStart:string,now=Date.now()){const target=instant(slotStart);if(!Number.isFinite(target))return null;return Math.round((Date.parse(taipeiDateKey(slotStart)+'T00:00:00Z')-Date.parse(taipeiDateKey(new Date(now))+'T00:00:00Z'))/DAY);}
export function videoDayTone(days:number){return days<=3?'urgent':days<=5?'near':'normal';}
