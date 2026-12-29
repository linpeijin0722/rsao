import {sendStaffMessage} from '@/lib/staff-message-job';
import {paymentProofFingerprint,paymentReportHandled,isCreditReview,paymentReportEligibility} from "@/lib/payment-review";
import { syncReturnedStatus } from "@/lib/sync-returned-status";
import { listReturnedConsultationDocumentIds } from "@/lib/google-consultation-docs";
import { parseTaipeiDateTime } from "@/lib/taipei-time";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isAdminSession } from "@/lib/admin-session";
import { adminSupabase } from "@/lib/supabase";
import { bookingStatusFlex, pushLineFlex } from "@/lib/line-message";
import { createConsultationDocuments, markConsultationOrderCancelled, wasDocumentEditedBy } from "@/lib/google-consultation-docs";
import { syncBookingCalendar } from "@/lib/google-calendar";
import { sendPaidBookingNotification } from "@/lib/payment-notification";
let returnedIdsPromise:Promise<Set<string>>|null=null,returnedIdsAt=0;
function cachedReturnedIds(){if(!returnedIdsPromise||Date.now()-returnedIdsAt>60000){returnedIdsAt=Date.now();returnedIdsPromise=listReturnedConsultationDocumentIds().catch(error=>{returnedIdsPromise=null;throw error})}return returnedIdsPromise;}
export async function GET(request?:NextRequest){
 if(!isAdminSession((await cookies()).get('admin_session')?.value))return NextResponse.json({error:'未登入'},{status:401});
 const params=request?.nextUrl?.searchParams||new URLSearchParams(),phase=params.get('phase')||'legacy',db=adminSupabase(),limit=100;
 if(!['legacy','recent','pending','pending-special','history','auxiliary','one','sync'].includes(phase))return NextResponse.json({error:'不支援的載入方式'},{status:400});
 if(phase==='sync'){
  const ids=(params.get('ids')||'').split(',').filter(Boolean);if(!ids.length||ids.length>100||ids.some(id=>! /^[a-f0-9-]{36}$/i.test(id)))return NextResponse.json({error:'訂單識別資料不正確'},{status:400});
  const {data,error}=await db.from('bookings').select('id,booking_no,payment_status,status,data_submitted_at,consultation_result_returned_at,consultation_result_detected_at,consultation_result_manual_at,booking_details(google_document_id)').in('id',ids);
  if(error)return NextResponse.json({error:error.message},{status:500});
  let resultSyncWarning='';try{await syncReturnedStatus(db,data||[],cachedReturnedIds)}catch{resultSyncWarning='回傳資料夾暫時無法同步，請稍後重試'}
  return NextResponse.json({bookings:(data||[]).map(row=>({id:row.id,consultation_result_returned_at:row.consultation_result_returned_at,consultation_result_detected_at:row.consultation_result_detected_at,consultation_result_manual_at:row.consultation_result_manual_at})),resultSyncWarning},{headers:{'Cache-Control':'no-store'}});
 }
 const cutoff=params.get('cutoff')||new Date(Date.now()-(['pending','pending-special'].includes(phase)?14:7)*86400000).toISOString(),offset=Number(params.get('offset')||0);
 if(!Number.isFinite(Date.parse(cutoff))||!Number.isSafeInteger(offset)||offset<0)return NextResponse.json({error:'載入範圍不正確'},{status:400});
 let specialIds:string[]|null=null,specialCount=0;
 if(phase==='pending-special'){
  const notes=await db.from('booking_special_notes').select('booking_id').eq('pending',true).gte('updated_at',new Date(cutoff).toISOString()).order('updated_at',{ascending:false}).order('booking_id').range(offset,offset+limit-1);
  if(notes.error)return NextResponse.json({error:'近期特殊事件暫時無法讀取，請重試'},{status:500});
  specialCount=(notes.data||[]).length;specialIds=(notes.data||[]).map(row=>row.booking_id);
  if(!specialIds.length)return NextResponse.json({bookings:[],pagination:{phase,cutoff,nextOffset:null}},{headers:{'Cache-Control':'no-store'}});
 }
 let query=db.from('bookings').select('id,booking_no,slot_start,total_price,payment_method,payment_status,collection_source,payment_provider,payment_provider_trade_no,payment_provider_type,payment_notification_status,payment_notification_error,payment_notification_attempts,payment_notification_last_attempt_at,payment_notification_next_retry_at,transfer_account_last5,transfer_reported_at,transfer_time,transfer_amount,transfer_status,data_submitted_at,data_submission_source,consultation_result_returned_at,consultation_result_detected_at,consultation_result_manual_at,status,cancellation_reason,expires_at,paid_at,created_at,google_calendar_event_id,customers(id,line_user_id,line_display_name,line_picture_url,full_name,phone,email,gender,full_address,birth_date,lunar_birth_text,zodiac,birth_shichen),consultation_methods(id,code,title,base_price),booking_details(id,item_id,item_title,unit_price,quantity,line_total,google_document_id,google_document_url,google_document_created_at,google_sheet_url,booking_items(code),booking_detail_sub_items(sub_item_id,sub_item_title,unit_price,quantity,line_total),booking_detail_profiles(profile_id,consultation_profiles(id,profile_type,relationship,relationship_detail,name,gender,birth_date,lunar_birth_text,zodiac,birth_shichen,address,death_date,lunar_death_text,death_shichen,notes,owner_profile_id,photo_data)),booking_consultation_answers(id,profile_id,questions,extra_data,consultation_profiles(id,profile_type,relationship,relationship_detail,name,gender,birth_date,lunar_birth_text,zodiac,birth_shichen,address,death_date,lunar_death_text,death_shichen,notes,owner_profile_id,photo_data),booking_answer_participants(position,profile_id,consultation_profiles(id,profile_type,relationship,relationship_detail,name,gender,birth_date,lunar_birth_text,zodiac,birth_shichen,address,death_date,lunar_death_text,death_shichen,notes,owner_profile_id,photo_data))))').order('created_at',{ascending:false}).order('id',{ascending:false});
 if(phase==='recent')query=query.or(`created_at.gte.${new Date(cutoff).toISOString()},slot_start.gte.${new Date(cutoff).toISOString()}`).range(offset,offset+limit-1);
 if(phase==='pending'){
  const since=new Date(cutoff).toISOString(),resultSince=new Date(Date.parse(cutoff)-14*86400000).toISOString(),paidSince=new Date(Date.parse(cutoff)-86400000).toISOString();
  query=query.or(`created_at.gte.${since},slot_start.gte.${since},transfer_reported_at.gte.${since},paid_at.gte.${paidSince},data_submitted_at.gte.${resultSince}`).range(offset,offset+limit-1);
 }
 if(phase==='history')query=query.lt('created_at',new Date(cutoff).toISOString()).or(`slot_start.is.null,slot_start.lt.${new Date(cutoff).toISOString()}`).range(offset,offset+limit-1);
 if(phase==='pending-special')query=query.in('id',specialIds||[]);
 if(phase==='one')query=query.eq('booking_no',params.get('bookingNo')||'').limit(1);
 const auxiliary=['legacy','auxiliary'].includes(phase),empty=()=>Promise.resolve({data:[],error:null});
 const [{data,error},{data:customers,error:customerError},{data:consultationProfiles,error:profileError},{data:paymentSettings},{data:bankAccounts,error:bankError}]=await Promise.all([
 phase==='auxiliary'?empty():query,
 auxiliary?db.from('customers').select('id,line_user_id,line_display_name,line_picture_url,full_name,birth_date,created_at').order('created_at',{ascending:false}):empty(),
 auxiliary?db.from('consultation_profiles').select('id,customer_id,profile_type,relationship,relationship_detail,name,gender,birth_date,lunar_birth_text,zodiac,birth_shichen,address,death_date,lunar_death_text,death_shichen,notes,owner_profile_id,photo_data').order('name',{ascending:true}):empty(),
 auxiliary?db.from('booking_system_settings').select('payment_mode,bank_account_key,gateway_disabled_until,gateway_failure_reason').eq('id',true).maybeSingle():empty(),
 auxiliary?db.from('bank_accounts').select('*').eq('archived',false).order('label'):empty()]) as any;
 if(error||customerError||profileError)return NextResponse.json({error:error?.message||customerError?.message||profileError?.message||'預約讀取失敗'},{status:500});
 if(paymentSettings?.payment_mode==='auto')paymentSettings.payment_mode='bank_transfer';
  const bookings:any[]=(data||[]) as any[];
  // Optional read keeps the booking list available before the new migration is installed.
  if(bookings.length){const handled=await db.from('bookings').select('id,transfer_resolution').in('id',bookings.map(row=>row.id));if(!handled.error){const values=new Map((handled.data||[]).map(row=>[row.id,row.transfer_resolution]));for(const booking of bookings)booking.transfer_resolution=values.get(booking.id)||null;}}
  // LINE webhook 的聯絡人資料是改名後的最新顯示名稱；優先補回給後台搜尋／複製功能。
  const lineIds=[...new Set(bookings.map((b:any)=>{const c=Array.isArray(b.customers)?b.customers[0]:b.customers;return c?.line_user_id;}).filter(Boolean))];
  if(lineIds.length){
    const {data:liveContacts}=await db.from("line_contacts").select("line_user_id,display_name,picture_url").in("line_user_id",lineIds);
    const live=new Map((liveContacts||[]).map((x:any)=>[x.line_user_id,x]));
    for(const booking of bookings){const c=Array.isArray(booking.customers)?booking.customers[0]:booking.customers, current=c&&live.get(c.line_user_id);if(current){c.line_display_name=current.display_name||c.line_display_name;c.line_picture_url=current.picture_url||c.line_picture_url;}}
  }
  const answers=bookings.flatMap((booking:any)=>(booking.booking_details||[]).flatMap((detail:any)=>detail.booking_consultation_answers||[]));
  const answerIds=[...new Set(answers.map((answer:any)=>answer.id).filter(Boolean))];
  // PostgREST 的深層關聯在舊資料上偶爾只回第一位參與者；另查一次並依位置
  // 補回，確保「修改用戶資料」能顯示該筆問事實際選到的所有人物。
  if(answerIds.length){
    const {data:participants,error:participantError}=await db
      .from("booking_answer_participants")
      .select("answer_id,position,profile_id,consultation_profiles(id,profile_type,relationship,relationship_detail,name,gender,birth_date,lunar_birth_text,zodiac,birth_shichen,address,death_date,lunar_death_text,death_shichen,notes,owner_profile_id,photo_data)")
      .in("answer_id",answerIds)
      .order("position",{ascending:true});
    if(participantError)return NextResponse.json({error:participantError.message},{status:500});
    const grouped=new Map<string,any[]>();
    for(const participant of participants||[]){
      const list=grouped.get((participant as any).answer_id)||[];
      list.push(participant);
      grouped.set((participant as any).answer_id,list);
    }
    for(const answer of answers)answer.booking_answer_participants=grouped.get(answer.id)||answer.booking_answer_participants||[];
  }
  const bookingIds=bookings.map((booking:any)=>booking.id).filter(Boolean);
  if(bookingIds.length){
    const {data:submissions,error:submissionError}=await db.from("booking_data_submissions").select("id,booking_id,submitted_at,payload").in("booking_id",bookingIds).order("submitted_at",{ascending:false});
    if(submissionError)return NextResponse.json({error:submissionError.message},{status:500});
    for(const booking of bookings)booking.data_submissions=(submissions||[]).filter((submission:any)=>submission.booking_id===booking.id);
  }
  if(bookingIds.length){
    const {data:docs,error:docsError}=await db.from("consultation_document_history").select("booking_id,document_id,document_url,created_at").in("booking_id",bookingIds).order("created_at",{ascending:false});
    if(docsError)return NextResponse.json({error:docsError.message},{status:500});
    for(const booking of bookings)booking.document_history=(docs||[]).filter((doc:any)=>doc.booking_id===booking.id);
  }
  if(bookings.length){const {data:schedules,error:scheduleError}=await adminSupabase().from('consultation_return_schedules').select('id,booking_no,scheduled_for,status,sent_at,last_error').in('booking_no',bookings.map(b=>b.booking_no)).order('created_at',{ascending:false});for(const booking of bookings){booking.return_schedules=(schedules||[]).filter(s=>s.booking_no===booking.booking_no);booking.return_schedule_error=!!scheduleError}}
  let specialNotesWarning="";
  if(bookingIds.length){try{const {data:notes,error:notesError}=await db.from("booking_special_notes").select("booking_id,content,pending,revision,updated_at").in("booking_id",bookingIds);if(notesError)specialNotesWarning="特殊情況備註尚未就緒，請確認062資料庫更新。";const byBooking=new Map((notes||[]).map(note=>[note.booking_id,note]));for(const booking of bookings)booking.special_note=byBooking.get(booking.id)||null;}catch{specialNotesWarning="特殊情況備註暫時無法讀取；預約列表仍可查看。";}}
  let resultSyncWarning='';
  if(phase==='legacy')try{await syncReturnedStatus(db,bookings,cachedReturnedIds)}catch{resultSyncWarning='回傳資料夾暫時無法同步，請稍後重試'}
  return NextResponse.json({specialNotesWarning,resultSyncWarning,bookings,customers:customers||[],consultationProfiles:consultationProfiles||[],paymentSettings,bankAccounts:bankAccounts||[],bankAccountWarning:bankError?'收款帳號管理尚未就緒；預約列表仍可查看':'',pagination:{phase,cutoff,nextOffset:((['recent','pending','history'].includes(phase)&&bookings.length===limit)||(phase==='pending-special'&&specialCount===limit))?offset+limit:null}},{headers:{'Cache-Control':'no-store'}});
}

export async function POST(request: NextRequest) {
  if (!isAdminSession((await cookies()).get("admin_session")?.value))
    return NextResponse.json({ error: "未登入" }, { status: 401 });
  const body = await request.json(), { bookingNo, action } = body;
  if(action==='resolve_late_payment'){
    const db=adminSupabase();
    const {data:booking,error}=await db.from('bookings').select('id,status,payment_status,expires_at,cancellation_reason,transfer_status,transfer_reported_at,transfer_account_last5,transfer_amount,transfer_resolution').eq('booking_no',bookingNo).single();
    if(error)return NextResponse.json({error:/transfer_resolution/.test(error.message)?'請先執行064_late_payment_resolution.sql，再標記處理完成':error.message},{status:400});
    if(!booking)return NextResponse.json({error:'找不到訂單'},{status:404});
    if(booking.transfer_status!=='reported'||!paymentReportEligibility(booking).allowed||!paymentReportEligibility(booking).late||!booking.transfer_reported_at)return NextResponse.json({error:'此筆不是已回報的逾期款項，請重新整理確認'},{status:409});
    const proof=paymentProofFingerprint(booking);
    if(body.proof!==proof)return NextResponse.json({error:'回報資料已變更，請重新核對後再標記完成'},{status:409});
    if(paymentReportHandled(booking))return NextResponse.json({ok:true,alreadyHandled:true});
    const {data:saved,error:saveError}=await db.from('bookings').update({transfer_resolution:{handledAt:new Date().toISOString(),proof}}).eq('id',booking.id).eq('status',booking.status).eq('payment_status',booking.payment_status).eq('transfer_reported_at',booking.transfer_reported_at).eq('transfer_account_last5',booking.transfer_account_last5).eq('transfer_amount',booking.transfer_amount).select('id').maybeSingle();
    if(saveError||!saved)return NextResponse.json({error:saveError?.message||'回報狀態已變更，請重新整理確認'},{status:409});
    return NextResponse.json({ok:true});
  }
  if(action === "mark_manual_result") {
    const now = new Date().toISOString();
    const {data,error} = await adminSupabase().from("bookings").update({consultation_result_manual_at:now,updated_at:now})
      .eq("booking_no",bookingNo).eq("payment_status","paid").not("status","in","(cancelled,canceled,expired,refunded)")
      .is("consultation_result_manual_at",null).is("consultation_result_returned_at",null).is("consultation_result_detected_at",null)
      .select("id").maybeSingle();
    if(error)return NextResponse.json({error:error.message},{status:500});
    if(!data){
      const {data:existing,error:readError}=await adminSupabase().from("bookings").select("payment_status,status,consultation_result_manual_at,consultation_result_returned_at,consultation_result_detected_at").eq("booking_no",bookingNo).maybeSingle();
      if(readError)return NextResponse.json({error:readError.message},{status:500});
      if(existing?.payment_status==="paid"&&!['cancelled','canceled','expired','refunded'].includes(existing.status)&&(existing.consultation_result_manual_at||existing.consultation_result_returned_at||existing.consultation_result_detected_at))return NextResponse.json({ok:true,alreadyReturned:true,manualAt:existing.consultation_result_manual_at,returnedAt:existing.consultation_result_returned_at,detectedAt:existing.consultation_result_detected_at});
      return NextResponse.json({error:"訂單未付款、已取消或不存在，請重新整理"},{status:409});
    }
    return NextResponse.json({ok:true,manualAt:now});
  }
  if(action === "mark_manual_submission") {
    const db=adminSupabase(),now=new Date().toISOString();
    const {data,error}=await db.from("bookings").update({data_submitted_at:now,data_submission_source:"manual_line",updated_at:now})
      .eq("booking_no",bookingNo).eq("payment_status","paid").is("data_submitted_at",null).select("id").maybeSingle();
    if(error)return NextResponse.json({error:error.message},{status:500});
    if(!data)return NextResponse.json({error:"此訂單已回傳、尚未付款或不存在，請重新整理"},{status:409});
    return NextResponse.json({ok:true});
  }
  if(action==="set_payment_mode"){
    const mode=String(body.mode||"");if(!["newebpay","bank_transfer"].includes(mode))return NextResponse.json({error:"付款模式不正確"},{status:400});
    const {error}=await adminSupabase().from("booking_system_settings").upsert({id:true,payment_mode:mode,updated_at:new Date().toISOString()});
    if(error)return NextResponse.json({error:error.message},{status:500});return NextResponse.json({ok:true,mode});
  }
  if(["select_bank_account","save_bank_account","delete_bank_account"].includes(action))return NextResponse.json({error:"請使用需要密碼驗證的帳號管理功能"},{status:403});
  if (action === "create_manual_booking") {
    const db = adminSupabase(), methodCode = body.methodCode === "video" ? "video" : "text",
      lines = Array.isArray(body.lines) ? body.lines : [];
    if (!body.customerId) return NextResponse.json({ error: "請選擇用戶" }, { status: 400 });
    if (!lines.length) return NextResponse.json({ error: "請至少選擇一個諮詢項目" }, { status: 400 });
    const [{ data: customer }, { data: method }] = await Promise.all([
      db.from("customers").select("id,line_user_id,line_display_name,full_name,profile_completed_at").eq("id", body.customerId).single(),
      db.from("consultation_methods").select("id,code,title,base_price,duration_minutes").eq("code", methodCode).eq("is_active", true).single(),
    ]);
    if (!customer?.line_user_id || !customer.full_name)
      return NextResponse.json({ error: "這位用戶尚未完成 LINE 登入與本人資料" }, { status: 400 });
    if (!method) return NextResponse.json({ error: "諮詢方式目前未開放" }, { status: 400 });
    let slotStart: string | null = null, slotEnd: string | null = null;
    if (methodCode === "video") {
      const start = parseTaipeiDateTime(String(body.slotStart || ""));
      if (Number.isNaN(start.getTime())) return NextResponse.json({ error: "請選擇視訊時間" }, { status: 400 });
      slotStart = start.toISOString();
      slotEnd = new Date(start.getTime() + Math.max(1, Number(method.duration_minutes) || 25) * 60000).toISOString();
      const { data: occupied } = await db.from("bookings").select("id").eq("consultation_method_id", method.id).eq("slot_start", slotStart).neq("status", "cancelled").maybeSingle();
      if (occupied) return NextResponse.json({ error: "這個視訊時段已經有人預約" }, { status: 409 });
    }
    const itemIds = [...new Set(lines.map((line: any) => String(line.itemId || "")).filter(Boolean))],
      subIds = [...new Set(lines.map((line: any) => String(line.subId || "")).filter(Boolean))];
    const [{ data: catalogItems }, { data: catalogSubs }] = await Promise.all([
      db.from("booking_items").select("id,title,price,option_mode").in("id", itemIds).eq("is_active", true),
      subIds.length ? db.from("sub_items").select("id,item_id,title,price").in("id", subIds).eq("is_active", true) : Promise.resolve({ data: [] as any[] }),
    ]);
    if ((catalogItems || []).length !== itemIds.length) return NextResponse.json({ error: "部分諮詢項目不存在或已停用" }, { status: 400 });
    let subtotal = 0;
    const normalized = lines.map((line: any) => {
      const item = (catalogItems || []).find((candidate: any) => candidate.id === line.itemId),
        sub = (catalogSubs || []).find((candidate: any) => candidate.id === line.subId && candidate.item_id === line.itemId),
        qty = Math.max(1, Math.floor(Number(line.qty) || 1));
      if (!item || (item.option_mode === "single_required" && !sub)) throw new Error(`請完成「${item?.title || "諮詢項目"}」的子項目選擇`);
      const unit = Number(sub?.price ?? item.price ?? 0); subtotal += unit * qty;
      return { item, sub, qty, unit };
    });
    const now = new Date(), taipeiDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).replace(/-/g, ""),
      manualNo = `LAS-${taipeiDate}-${crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`,
      calculatedTotal = subtotal + Number(method.base_price || 0),
      requestedTotal = body.totalPrice === undefined || body.totalPrice === null ? calculatedTotal : Number(body.totalPrice),
      total = Number.isInteger(requestedTotal) && requestedTotal >= 0 ? requestedTotal : calculatedTotal,
      expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const { data: createdBookings, error: bookingError } = await db.rpc("create_staff_manual_booking", {p_booking:{ booking_no: manualNo, customer_id: customer.id, consultation_method_id: method.id, slot_start: slotStart, slot_end: slotEnd, subtotal, total_price: total, payment_method: "credit_card", expires_at: expiresAt }});
    const booking=Array.isArray(createdBookings)?createdBookings[0]:createdBookings;
    if(bookingError&&["PGRST202","42883"].includes(bookingError.code||""))return NextResponse.json({error:"手動建單尚未更新：請先執行059文字名額資料庫更新；沒有建立訂單或發送訊息。"},{status:503});
    if (bookingError || !booking) return NextResponse.json({ error: bookingError?.message || "建立預約失敗" }, { status: 400 });
    try {
      for (const line of normalized) {
        const { data: detail, error: detailError } = await db.from("booking_details").insert({ booking_id: booking.id, item_id: line.item.id, item_title: line.item.title, unit_price: line.unit, quantity: line.qty, line_total: line.unit * line.qty }).select("id").single();
        if (detailError || !detail) throw new Error(detailError?.message || "無法儲存諮詢項目");
        if (line.sub) {
          const { error: subError } = await db.from("booking_detail_sub_items").insert({ booking_detail_id: detail.id, sub_item_id: line.sub.id, sub_item_title: line.sub.title, unit_price: line.sub.price, quantity: line.qty, line_total: Number(line.sub.price) * line.qty });
          if (subError) throw new Error(subError.message);
        }
      }
      if (body.notifyPayment) {
        const site=process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin;
        await pushLineFlex(customer.line_user_id,"待付款",bookingStatusFlex({status:"pending",bookingNo:manualNo,method:methodCode,total,slotStart:slotStart||undefined,items:normalized.map((line:any)=>[line.item.title,line.sub?.title].filter(Boolean).join("｜")),expiresAt,site}));
      }
      return NextResponse.json({ ok: true, bookingNo: manualNo, paymentNotified: Boolean(body.notifyPayment) });
    } catch (error) {
      await db.from("bookings").delete().eq("id", booking.id);
      return NextResponse.json({ error: error instanceof Error ? error.message : "建立預約失敗" }, { status: 400 });
    }
  }
  if (action === "check_document_edited") {
    const db=adminSupabase(),{data:booking}=await db.from("bookings").select("id,booking_details(google_document_id)").eq("booking_no",bookingNo).single();
    if(!booking)return NextResponse.json({error:"找不到訂單"},{status:404});
    const documentId=(booking.booking_details||[]).find((detail:any)=>detail.google_document_id)?.google_document_id;
    if(!documentId)return NextResponse.json({ok:true,teacherEdited:false});
    try{return NextResponse.json({ok:true,teacherEdited:await wasDocumentEditedBy(documentId,"jingxuan570820@gmail.com")})}
    catch(error){console.error("無法檢查諮詢單編輯紀錄",error);return NextResponse.json({ok:true,teacherEdited:false,checkUnavailable:true})}
  }
  if (action === "generate_document") {
    const db=adminSupabase(),{data:booking,error}=await db.from("bookings").select("id,booking_no,data_submitted_at").eq("booking_no",bookingNo).single();
    if(error||!booking)return NextResponse.json({error:"找不到訂單"},{status:404});
    if(!booking.data_submitted_at)return NextResponse.json({error:"用戶尚未回傳問事資料，不能建立諮詢單"},{status:400});
    try{
      await createConsultationDocuments(db,booking.id,booking.booking_no,Boolean(body.force),body.createMode==="new"?"new":"replace",body.submissionId||undefined,request.nextUrl.origin);
      const {data:details}=await db.from("booking_details").select("id,item_title,google_document_url").eq("booking_id",booking.id).not("google_document_url","is",null);
      if(!details?.length)return NextResponse.json({error:"這筆訂單沒有可建立的問事資料"},{status:400});
      return NextResponse.json({ok:true,documents:details});
    }catch(error){
      console.error("後台建立諮詢文件失敗",error);
      return NextResponse.json({error:error instanceof Error?error.message:"建立文件失敗"},{status:500});
    }
  }
  if (action === "change_document_link") {
    const url=String(body.documentUrl||"").trim(),match=url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
    if(!match)return NextResponse.json({error:"請貼上正確的 Google 文件連結"},{status:400});
    const db=adminSupabase(),{data:booking,error}=await db.from("bookings").select("id").eq("booking_no",bookingNo).single();
    if(error||!booking)return NextResponse.json({error:"找不到訂單"},{status:404});
    const {data:details,error:detailError}=await db.from("booking_details").select("id,item_title,google_document_created_at,booking_items(code)").eq("booking_id",booking.id);
    if(detailError)return NextResponse.json({error:detailError.message},{status:400});
    const target=(details||[]).find((detail:any)=>{const item=Array.isArray(detail.booking_items)?detail.booking_items[0]:detail.booking_items;return item?.code==="past-life-personal"||String(detail.item_title||"").includes("前世因果（個人）")});
    if(!target)return NextResponse.json({error:"這筆訂單沒有可連結的前世因果（個人）項目"},{status:400});
    const normalized=`https://docs.google.com/document/d/${match[1]}/edit`,{error:updateError}=await db.from("booking_details").update({google_document_id:match[1],google_document_url:normalized,google_document_created_at:target.google_document_created_at||new Date().toISOString()}).eq("id",target.id);
    return updateError?NextResponse.json({error:updateError.message},{status:400}):NextResponse.json({ok:true,url:normalized});
  }
  if (action === "get_answer") {
    if (!body.answerId) return NextResponse.json({ error: "缺少問事資料" }, { status: 400 });
    const db = adminSupabase(), { data: answer, error } = await db.from("booking_consultation_answers")
      .select("id,profile_id,questions,extra_data,updated_at,booking_answer_participants(position,profile_id)")
      .eq("id", body.answerId).single();
    if (error || !answer) return NextResponse.json({ error: error?.message || "找不到問事資料" }, { status: 404 });
    return NextResponse.json({ answer });
  }
  if (action === "update_answer") {
    if(!body.answerId||!body.profileId)return NextResponse.json({error:"缺少問事資料"},{status:400});
    const db=adminSupabase(),{error}=await db.from("booking_consultation_answers").update({profile_id:body.profileId,questions:(body.questions||[]).slice(0,3),extra_data:body.extraData||{},updated_at:new Date().toISOString()}).eq("id",body.answerId);
    if(!error&&Array.isArray(body.profileIds)){await db.from("booking_answer_participants").delete().eq("answer_id",body.answerId);const rows=body.profileIds.filter(Boolean).filter((id:string,i:number,a:string[])=>a.indexOf(id)===i).map((profile_id:string,position:number)=>({answer_id:body.answerId,profile_id,position}));if(rows.length)await db.from("booking_answer_participants").insert(rows)}
    return error?NextResponse.json({error:error.message},{status:400}):NextResponse.json({ok:true});
  }
  if (action === "update_submission_answer") {
    if(!body.submissionId||!body.answerId)return NextResponse.json({error:"缺少填寫版本資料"},{status:400});
    const db=adminSupabase(),{data:submission,error:readError}=await db.from("booking_data_submissions").select("payload,booking_id").eq("id",body.submissionId).single();
    if(readError||!submission)return NextResponse.json({error:"找不到填寫版本"},{status:404});
    const payload={...(submission.payload||{})},answers=Array.isArray(payload.answers)?[...payload.answers]:[],index=answers.findIndex((answer:any)=>answer.id===body.answerId);
    if(index<0)return NextResponse.json({error:"版本中找不到這筆問事資料"},{status:404});
    answers[index]={...answers[index],profile_id:body.profileId,questions:(body.questions||[]).slice(0,3),extra_data:body.extraData||{},booking_answer_participants:(body.profileIds||[]).filter(Boolean).map((profile_id:string,position:number)=>({profile_id,position}))};
    const {error}=await db.from("booking_data_submissions").update({payload:{...payload,answers}}).eq("id",body.submissionId);
    if(!error){
      const {data:latest}=await db.from("booking_data_submissions").select("id").eq("booking_id",submission.booking_id).order("submitted_at",{ascending:false}).limit(1).maybeSingle();
      if(latest?.id===body.submissionId){
        const {error:syncError}=await db.from("booking_consultation_answers").update({profile_id:body.profileId,questions:answers[index].questions,extra_data:answers[index].extra_data,updated_at:new Date().toISOString()}).eq("id",body.answerId);
        if(syncError)return NextResponse.json({error:syncError.message},{status:400});
        const {error:deleteError}=await db.from("booking_answer_participants").delete().eq("answer_id",body.answerId);
        if(deleteError)return NextResponse.json({error:deleteError.message},{status:400});
        const participants=answers[index].booking_answer_participants.map((p:any)=>({...p,answer_id:body.answerId}));
        if(participants.length){const {error:insertError}=await db.from("booking_answer_participants").insert(participants);if(insertError)return NextResponse.json({error:insertError.message},{status:400});}
      }
    }
    return error?NextResponse.json({error:error.message},{status:400}):NextResponse.json({ok:true});
  }
  if (action === "update_submission_profile") {
    if(!body.submissionId||!body.profileId)return NextResponse.json({error:"缺少填寫版本資料"},{status:400});
    const db=adminSupabase(),{data:submission,error:readError}=await db.from("booking_data_submissions").select("payload,booking_id").eq("id",body.submissionId).single();
    if(readError||!submission)return NextResponse.json({error:"找不到填寫版本"},{status:404});
    const payload={...(submission.payload||{})},profiles=Array.isArray(payload.profiles)?[...payload.profiles]:[],index=profiles.findIndex((profile:any)=>profile.id===body.profileId);
    if(index<0)return NextResponse.json({error:"版本中找不到這位諮詢者"},{status:404});
    const allowed=["name","relationship_detail","gender","birth_date","lunar_birth_text","zodiac","birth_shichen","address","death_date","lunar_death_text","death_shichen","notes","owner_profile_id","photo_data"];
    profiles[index]={...profiles[index],...Object.fromEntries(allowed.filter(key=>key in body.profile).map(key=>[key,body.profile[key]||null]))};
    const {error}=await db.from("booking_data_submissions").update({payload:{...payload,profiles}}).eq("id",body.submissionId);
    if(!error){
      const {data:latest}=await db.from("booking_data_submissions").select("id").eq("booking_id",submission.booking_id).order("submitted_at",{ascending:false}).limit(1).maybeSingle();
      if(latest?.id===body.submissionId){const {error:syncError}=await db.from("consultation_profiles").update(Object.fromEntries(allowed.filter(key=>key in body.profile).map(key=>[key,body.profile[key]||null]))).eq("id",body.profileId);if(syncError)return NextResponse.json({error:syncError.message},{status:400});}
    }
    return error?NextResponse.json({error:error.message},{status:400}):NextResponse.json({ok:true});
  }
  if (action === "update_consultation_profile") {
    const db=adminSupabase(),allowed=["name","relationship_detail","gender","birth_date","lunar_birth_text","zodiac","birth_shichen","address","death_date","lunar_death_text","death_shichen","notes","owner_profile_id","photo_data"];
    if (!body?.profileId) return NextResponse.json({error:"缺少資料"},{status:400});
    const profileUpdate=Object.fromEntries(allowed.filter(k=>k in body.profile).map(k=>[k,body.profile[k]||null]));
    const {error}=await db.from("consultation_profiles").update({...profileUpdate,updated_at:new Date().toISOString()}).eq("id",body.profileId);
    if(body.answerId)await db.from("booking_consultation_answers").update({questions:(body.questions||[]).slice(0,3),updated_at:new Date().toISOString()}).eq("id",body.answerId);
    return error?NextResponse.json({error:error.message},{status:400}):NextResponse.json({ok:true});
  }
  if (action === "update_price") {
    const amount=Number(body.totalPrice);
    if(!Number.isInteger(amount)||amount<0||amount>10000000)return NextResponse.json({error:"請輸入正確的整數金額"},{status:400});
    const db=adminSupabase(),{data:booking,error:findError}=await db.from("bookings").select("id,booking_no,total_price,slot_start,expires_at,payment_status,status,customers(line_user_id),consultation_methods(code),booking_details(item_title,quantity,booking_detail_sub_items(sub_item_title))").eq("booking_no",bookingNo).single();
    if(findError||!booking)return NextResponse.json({error:findError?.message||"找不到訂單"},{status:404});
    if(booking.payment_status==="paid")return NextResponse.json({error:"已付款訂單不能修改金額"},{status:400});
    if(booking.status==="cancelled"||booking.status==="expired")return NextResponse.json({error:"已取消或已失效訂單不能修改金額"},{status:400});
    const {data,error}=await db.from("bookings").update({total_price:amount,updated_at:new Date().toISOString()}).eq("id",booking.id).neq("payment_status","paid").select("booking_no,total_price").single();
    if(error||!data)return NextResponse.json({error:error?.message||"訂單狀態已變更，請重新載入"},{status:400});
    const customer=Array.isArray(booking.customers)?booking.customers[0]:booking.customers,
      method=Array.isArray(booking.consultation_methods)?booking.consultation_methods[0]:booking.consultation_methods,
      details=Array.isArray(booking.booking_details)?booking.booking_details:[],
      itemTitles=details.flatMap((detail:any)=>{
        const subs=Array.isArray(detail.booking_detail_sub_items)?detail.booking_detail_sub_items:[];
        const title=[detail.item_title,subs.map((sub:any)=>sub.sub_item_title).filter(Boolean).join("、")].filter(Boolean).join("｜");
        return Array.from({length:Math.max(1,Number(detail.quantity)||1)},()=>title);
      }).filter(Boolean),
      site=process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin;
    if(customer?.line_user_id)try{await pushLineFlex(customer.line_user_id,"訂單已更新",bookingStatusFlex({status:"pending",headerLabel:"訂單已更新",bookingNo:booking.booking_no,method:method?.code||"text",total:amount,slotStart:booking.slot_start||undefined,items:itemTitles,expiresAt:booking.expires_at||undefined,site}))}catch(lineError){console.error("訂單改價 LINE 通知失敗",lineError)}
    return NextResponse.json({ok:true,totalPrice:data.total_price});
  }
  if (action === "cancel_booking" || action === "manual_refund") {
    const db=adminSupabase();
    const {data:current,error:findError}=await db.from("bookings").select("id,booking_no,total_price,slot_start,payment_status,status,customers(line_user_id),consultation_methods(code),booking_details(item_title,quantity,google_document_id,booking_detail_sub_items(sub_item_title))").eq("booking_no",bookingNo).single();
    if(findError||!current)return NextResponse.json({error:findError?.message||"找不到訂單"},{status:404});
    if(current.status==="cancelled")return NextResponse.json({error:"這筆訂單已取消"},{status:400});
    if(action==="cancel_booking"&&current.payment_status==="paid")return NextResponse.json({error:"已付款訂單請使用手動退款"},{status:400});
    if(action==="manual_refund"&&current.payment_status!=="paid")return NextResponse.json({error:"尚未付款訂單請使用取消訂單"},{status:400});
    const reason=action==="manual_refund"?"手動退款":"取消訂單";
    const {error}=await db.from("bookings").update({status:"cancelled",payment_status:"failed",cancellation_reason:reason,updated_at:new Date().toISOString()}).eq("id",current.id);
    if(error)return NextResponse.json({error:error.message},{status:400});
    try{await syncBookingCalendar(bookingNo)}catch(calendarError){console.error("取消訂單 Calendar 同步失敗",calendarError)}
    const customer=Array.isArray(current.customers)?current.customers[0]:current.customers;
    const method=Array.isArray(current.consultation_methods)?current.consultation_methods[0]:current.consultation_methods;
    const details=Array.isArray(current.booking_details)?current.booking_details:[];
    const documentIds=Array.from(new Set(details.map((detail:any)=>detail.google_document_id).filter(Boolean))) as string[];
    for(const documentId of documentIds)try{await markConsultationOrderCancelled(documentId)}catch(documentError){console.error("諮詢單取消警示更新失敗",documentError)}
    const items=details.flatMap((detail:any)=>Array.from({length:Math.max(1,Number(detail.quantity)||1)},()=>[detail.item_title,...(Array.isArray(detail.booking_detail_sub_items)?detail.booking_detail_sub_items:[]).map((sub:any)=>sub.sub_item_title)].filter(Boolean).join("｜"))).filter(Boolean);
    let lineNotified=false,lineError="";
    if(customer?.line_user_id)try{
      await pushLineFlex(customer.line_user_id,"預約已取消",bookingStatusFlex({status:"cancelled",headerLabel:"預約已取消",bookingNo:current.booking_no,method:method?.code||"text",total:Number(current.total_price||0),slotStart:current.slot_start||undefined,items,site:process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin}));
      lineNotified=true;
    }catch(notifyError){lineError=notifyError instanceof Error?notifyError.message:"LINE 通知失敗";console.error("取消訂單 LINE 通知失敗",notifyError)}
    else lineError="此用戶沒有 LINE UID，無法傳送通知";
    return NextResponse.json({ok:true,status:"cancelled",cancellationReason:reason,lineNotified,lineError});
  }
  if(action==="retry_payment_notification"){
    const site=process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin;
    const result=await sendPaidBookingNotification(String(bookingNo||""),site);
    return NextResponse.json({ok:true,...result});
  }
  if(action==="missing_transfer_proof"){
    const db=adminSupabase(),{data:b,error}=await db.from('bookings').select('id,payment_method,payment_status,transfer_status,transfer_account_last5,transfer_reported_at,customers(line_user_id)').eq('booking_no',bookingNo).single();
    if(error||!b)return NextResponse.json({error:'找不到訂單'},{status:404});
    if(body.confirm!==true||b.payment_method==='credit_card'||!['pending','failed'].includes(b.payment_status)||b.transfer_status!=='reported'||!/^\d{5}$/.test(b.transfer_account_last5||'')||!b.transfer_reported_at)return NextResponse.json({error:'僅限已回報轉帳末五碼且尚未核帳的訂單'},{status:409});
    const customer=Array.isArray(b.customers)?b.customers[0]:b.customers;
    const text=`您好，目前尚未查詢到您提供的轉帳末五碼（${b.transfer_account_last5}）所對應的款項，再麻煩您提供轉帳成功的交易截圖，以便小編協助核對款項， 有任何問題歡迎再提出，謝謝您 by助理`;
    try{return NextResponse.json({ok:true,...await sendStaffMessage(b.id,`missing-proof:${b.id}:${b.transfer_reported_at}:${b.transfer_account_last5}`,customer?.line_user_id,[{type:'text',text}])});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'發送失敗'},{status:502});}
  }
  if(action==="resend_payment"){
    const db=adminSupabase();
    const {data:booking,error}=await db.from("bookings").select("id,booking_no,total_price,slot_start,payment_status,status,expires_at,payment_method,payment_provider_type,payment_provider_trade_no,transfer_reported_at,customers(line_user_id),consultation_methods(code),booking_details(item_title,booking_detail_sub_items(sub_item_title))").eq("booking_no",bookingNo).single();
    if(error||!booking)return NextResponse.json({error:error?.message||"找不到訂單"},{status:404});
    if(booking.payment_status==="paid")return NextResponse.json({error:"此訂單已付款，不可再次傳送付款訊息"},{status:409});
    if(["cancelled","canceled","refunded","expired"].includes(String(booking.status)))return NextResponse.json({error:"此訂單已取消或失效，請先確認時段後再建立新訂單"},{status:409});
    if(booking.transfer_reported_at||booking.payment_provider_type==='CREDIT_REPORTED'||(booking.payment_method==='credit_card'&&booking.payment_provider_trade_no))return NextResponse.json({error:'此訂單已有付款或回報紀錄，請先核帳，不可重新要求付款'},{status:409});
    if(booking.payment_status!=='pending'||!['pending_payment','confirmed'].includes(booking.status)||!booking.expires_at||Date.parse(booking.expires_at)<=Date.now())return NextResponse.json({error:'訂單已超過付款期限或狀態已變更，請確認後重新建立，不能直接恢復原預約'},{status:409});
    if(!['original','renew12'].includes(body.deadlineMode))return NextResponse.json({error:'請選擇原期限或重新計算12小時'},{status:400});
    const expiresAt=body.deadlineMode==='renew12'?new Date(Date.now()+12*3600000).toISOString():booking.expires_at;
    if(!expiresAt||Date.parse(expiresAt)<=Date.now())return NextResponse.json({error:'原付款期限已過，無法傳送已過期的付款連結'},{status:409});
    const customer=Array.isArray(booking.customers)?booking.customers[0]:booking.customers;
    if(!customer?.line_user_id)return NextResponse.json({error:"此用戶沒有 LINE UID"},{status:400});
    const method=Array.isArray(booking.consultation_methods)?booking.consultation_methods[0]:booking.consultation_methods;
    const items=(booking.booking_details||[]).map((detail:any)=>[detail.item_title,...(detail.booking_detail_sub_items||[]).map((sub:any)=>sub.sub_item_title)].filter(Boolean).join("｜"));
    if(body.deadlineMode==='renew12'){
      const updated=await db.from('bookings').update({expires_at:expiresAt,updated_at:new Date().toISOString()}).eq('id',booking.id).eq('payment_status','pending').eq('status',booking.status).is('transfer_reported_at',null).eq('expires_at',booking.expires_at).select('id');
      if(updated.error||!updated.data?.length)return NextResponse.json({error:'付款狀態已變更，請重新載入確認'},{status:409});
    }
    const site=process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin;
    try{await pushLineFlex(customer.line_user_id,"提醒您｜訂單尚未付款",bookingStatusFlex({status:"pending",headerLabel:"提醒您｜訂單尚未付款",bookingNo:booking.booking_no,method:method?.code||"text",total:Number(booking.total_price),slotStart:booking.slot_start||undefined,items,expiresAt,site}));}
    catch(notifyError){return NextResponse.json({error:`LINE 訊息發送失敗（請核對目前付款期限）：${notifyError instanceof Error?notifyError.message:"未知錯誤"}`,expiresAt},{status:502})}
    return NextResponse.json({ok:true,expiresAt});
  }
  if (action !== "mark_paid") return NextResponse.json({ error: "不支援的操作" }, { status: 400 });
  const db = adminSupabase();
  const { data: current, error: currentError } = await db.from("bookings").select(
    "id,booking_no,total_price,slot_start,status,payment_status,expires_at,cancellation_reason,payment_method,payment_provider,payment_provider_type,payment_provider_trade_no,transfer_account_last5,transfer_reported_at,customers(line_user_id),consultation_methods(code),booking_details(item_title,quantity,booking_detail_sub_items(sub_item_title))",
  ).eq("booking_no", bookingNo).single();
  if (currentError || !current)
    return NextResponse.json({ error: currentError?.message || "找不到訂單" }, { status: 404 });
  if (current.payment_status === "paid")
    return NextResponse.json({ error: "這筆訂單已是已付款狀態" }, { status: 400 });
  if(!['pending_payment','confirmed'].includes(current.status))return NextResponse.json({error:'此訂單已取消或失效，不能核帳'},{status:409});
  if(paymentReportEligibility(current).late)return NextResponse.json({error:'逾期款項請先人工確認預約時段或退款安排，不能直接恢復原預約'},{status:409});
  const credit=isCreditReview(current);
  if(credit&&(!/^\d{4}$/.test(current.transfer_account_last5||'')||!current.transfer_reported_at))return NextResponse.json({error:'請先至藍新確認刷卡紀錄，並確認用戶已回填信用卡末四碼，再手動核帳'},{status:400});
  const { data, error } = await db.from("bookings").update({
    payment_status: "paid",
    payment_method:credit?"credit_card":"transfer",
    status: "confirmed",
    collection_source: "manual",
    payment_provider:credit?current.payment_provider:"manual",
    payment_provider_type:credit?current.payment_provider_type:"fixed_bank_transfer",
    payment_notification_status:"pending",
    payment_notification_error:null,
    payment_notification_next_retry_at:new Date().toISOString(),
    transfer_status: "confirmed",
    payment_notified_at:null,
    paid_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("booking_no", bookingNo).eq("payment_status", "pending").in("status",["pending_payment","confirmed"]).select("booking_no").single();
  if (error || !data) return NextResponse.json({ error: error?.message || "找不到訂單" }, { status: 400 });
  try{await syncBookingCalendar(bookingNo)}catch(calendarError){console.error("手動收款 Calendar 同步失敗",calendarError)}
  const notification=await sendPaidBookingNotification(bookingNo,process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin);
  return NextResponse.json({ok:true,lineNotified:Boolean(notification.sent),lineError:notification.error||"",notificationQueued:Boolean(notification.queued)});
}
export async function PATCH(request: NextRequest) {
  if (!isAdminSession((await cookies()).get("admin_session")?.value))
    return NextResponse.json({ error: "未登入" }, { status: 401 });
  const body = await request.json();
  if(body.slotStart){
    const parsed=parseTaipeiDateTime(String(body.slotStart));
    if(!Number.isFinite(parsed.getTime()))return NextResponse.json({error:"預約時間不正確"},{status:400});
    body.slotStart=parsed.toISOString();
  }
  const db = adminSupabase(),
    { data: b } = await db
      .from("bookings")
      .select(
        "id,booking_no,slot_start,consultation_method_id,customers(line_user_id),consultation_methods(code,base_price),booking_details(item_id,quantity,booking_detail_sub_items(sub_item_id))",
      )
      .eq("booking_no", body.bookingNo)
      .single();
  if (!b) return NextResponse.json({ error: "找不到訂單" }, { status: 404 });
  const oldSlotStart = b.slot_start,
    normalizeLines = (lines: any[]) =>
      lines
        .map((line: any) =>
          `${line.itemId || line.item_id}|${line.subId || line.booking_detail_sub_items?.[0]?.sub_item_id || ""}|${Math.max(1, Number(line.qty ?? line.quantity) || 1)}`,
        )
        .sort(),
    timeChanged = Boolean(
      body.slotStart &&
        (!oldSlotStart ||
          new Date(body.slotStart).getTime() !== new Date(oldSlotStart).getTime()),
    ),
    itemsChanged =
      Array.isArray(body.lines) &&
      JSON.stringify(normalizeLines(body.lines)) !==
        JSON.stringify(normalizeLines(b.booking_details || []));
  if (body.slotStart && !(Array.isArray(body.lines) && body.lines.length)) {
    const start = new Date(body.slotStart),
      end = new Date(start.getTime() + 1800000);
    const {error:slotError}=await db
      .from("bookings")
      .update({
        slot_start: start.toISOString(),
        slot_end: end.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", b.id);
    if(slotError)return NextResponse.json({error:slotError.message},{status:409});
  }
  let titles: string[] = [];
  if (Array.isArray(body.lines) && body.lines.length) {
    const itemIds = body.lines.map((x: { itemId: string }) => x.itemId),
      subIds = body.lines
        .map((x: { subId?: string }) => x.subId)
        .filter(Boolean);
    const { data: items } = await db
      .from("booking_items")
      .select("id,title,price")
      .in("id", itemIds)
      .eq("is_active", true);
    const { subItems } = await (async () => {
      const { data } = subIds.length
        ? await db
            .from("sub_items")
            .select("id,item_id,title,price")
            .in("id", subIds)
        : { data: [] };
      return { subItems: data || [] };
    })();
    const plannedSubtotal=body.lines.reduce((sum:number,line:any)=>{const item=items?.find((entry:any)=>entry.id===line.itemId);if(!item)return sum;const sub=subItems.find((entry:any)=>entry.id===line.subId&&entry.item_id===item.id);return sum+Number(sub?.price??item.price)*Math.max(1,Number(line.qty)||1)},0);
    if(!items?.length||body.lines.some((line:any)=>!items.find((item:any)=>item.id===line.itemId)))return NextResponse.json({error:"諮詢項目不存在或未開放"},{status:400});
    const {error:reservationError}=await db.from("bookings").update({subtotal:plannedSubtotal,total_price:plannedSubtotal+Number((b.consultation_methods as any)?.base_price||0),...(body.slotStart?{slot_start:new Date(body.slotStart).toISOString()}:{}),updated_at:new Date().toISOString()}).eq("id",b.id);
    if(reservationError)return NextResponse.json({error:reservationError.message},{status:409});
    await db.from("booking_details").delete().eq("booking_id", b.id);
    if (items?.length) {
      let subtotal = 0;
      for (const line of body.lines as {
        itemId: string;
        subId?: string;
        qty: number;
      }[]) {
        const item = items.find((i) => i.id === line.itemId);
        if (!item) continue;
        const sub = subItems.find(
            (s) => s.id === line.subId && s.item_id === item.id,
          ),
          qty = Math.max(1, Number(line.qty) || 1),
          unit = sub?.price ?? item.price;
        const { data: detail } = await db
          .from("booking_details")
          .insert({
            booking_id: b.id,
            item_id: item.id,
            item_title: item.title,
            unit_price: unit,
            quantity: qty,
            line_total: unit * qty,
          })
          .select("id")
          .single();
        if (sub && detail)
          await db.from("booking_detail_sub_items").insert({
            booking_detail_id: detail.id,
            sub_item_id: sub.id,
            sub_item_title: sub.title,
            unit_price: sub.price,
            quantity: qty,
            line_total: sub.price * qty,
          });
        subtotal += unit * qty;
        titles.push(`${sub?.title || item.title} x${qty}`);
      }
      const method = b.consultation_methods as unknown as {
        base_price: number;
      };
      await db
        .from("bookings")
        .update({
          subtotal,
          total_price: subtotal + (method.base_price || 0),
          updated_at: new Date().toISOString(),
        })
        .eq("id", b.id);
    }
  }
  const { data: currentDetails } = await db
    .from("booking_details")
    .select("item_title,quantity,booking_detail_sub_items(sub_item_title)")
    .eq("booking_id", b.id);
  titles = (currentDetails || []).map((detail: any) => {
    const subTitle = detail.booking_detail_sub_items?.[0]?.sub_item_title || "";
    return [detail.item_title, subTitle].filter(Boolean).join("｜");
  });
  titles = titles.map((title) =>
    title
      .replace(/(兩位嬰靈[（(]含[）)]以上).*/u, "$1")
      .replace(/[（(]?無論幾位[^）)]*[）)]?/g, "")
      .replace(/^＋加購[：:]\s*/u, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  if(timeChanged||itemsChanged){try{await syncBookingCalendar(b.booking_no)}catch(calendarError){console.error("修改預約 Calendar 同步失敗",calendarError)}}
  // 通知以資料庫儲存後的時間為準，避免輸入與通知使用不同時區。
  const {data:savedBooking,error:savedTimeError}=await db.from("bookings").select("slot_start").eq("id",b.id).single();
  if(savedTimeError||!savedBooking)return NextResponse.json({error:"預約已修改，但無法確認儲存時間，尚未發送 LINE 通知，請重新整理確認"},{status:500});
  const c = b.customers as unknown as { line_user_id: string },
    site = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin,
    effectiveSlot = savedBooking.slot_start,
    isVideo = (b.consultation_methods as unknown as { code: string })?.code === "video",
    slotDate = effectiveSlot ? new Date(effectiveSlot) : null,
    dateParts = slotDate ? new Intl.DateTimeFormat("zh-TW", {
      timeZone: "Asia/Taipei", month: "numeric", day: "numeric", weekday: "short",
    }).formatToParts(slotDate) : [],
    datePart = (type: string) => dateParts.find((part) => part.type === type)?.value || "",
    videoDate = slotDate ? `${datePart("month")}月${datePart("day")}日（${datePart("weekday").replace("週", "")}）` : "",
    timeParts = slotDate ? new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(slotDate) : [],
    hour24 = Number(timeParts.find((part) => part.type === "hour")?.value || 0),
    minute = timeParts.find((part) => part.type === "minute")?.value || "00",
    videoTime = `${hour24 < 12 ? "上午" : hour24 < 13 ? "中午" : "下午"} ${String(hour24 % 12 || 12).padStart(2, "0")}:${minute}`;
  await pushLineFlex(c.line_user_id,"預約已變更",bookingStatusFlex({status:"changed",bookingNo:b.booking_no,method:isVideo?"video":"text",slotStart:effectiveSlot||undefined,items:titles,site}));
  /* legacy layout
  await pushLineFlex(c.line_user_id, "預約已變更", {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#F1F1F1",
      contents: [
        {
          type: "text",
          text: "預約已變更",
          color: "#333333",
          weight: "bold",
          size: "xl",
          align: "center",
        },
        {
          type: "text",
          text: `訂單編號：${b.booking_no}`,
          color: "#8B8B8B",
          size: "xs",
          align: "center",
          margin: "sm",
        },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        ...(isVideo
          ? [
              {
                type: "text",
                text: "視訊諮詢",
                align: "center",
                weight: "bold",
                size: "lg",
              },
              { type: "separator", margin: "md" },
              {
                type: "text",
                text: "預約時間",
                color: "#333333",
                size: "sm",
                margin: "lg",
              },
              {
                type: "text",
                text: videoDate,
                wrap: true,
                color: "#218548",
                weight: "bold",
                size: "xxl",
              },
              {
                type: "text",
                text: videoTime,
                wrap: true,
                color: "#218548",
                weight: "bold",
                size: "xxl",
              },
            ]
          : []),
        {
          type: "text",
          text: `${isVideo ? "諮詢項目\n" : "諮詢項目\n"}${titles.map((title, index) => `${["❶","❷","❸","❹","❺","❻","❼","❽","❾"][index] || `${index + 1}.`}${title}`).join("\n")}`,
          wrap: true,
          margin: "lg",
          color: "#333333",
          size: "md",
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#4A78C2",
          height: "md",
          action: {
            type: "uri",
            label: "查看預約",
            uri: `${site}/my-bookings?order=${encodeURIComponent(b.booking_no)}`,
          },
        },
      ],
    },
  }); */
  return NextResponse.json({ ok: true });
}
