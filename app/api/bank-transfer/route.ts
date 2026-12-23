import {hasVerifiedCreditPayment,isCreditReview,paymentReportEligibility,validTransferDate,normalizePaymentDigits} from "@/lib/payment-review";
import { NextRequest,NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyLineSession } from "@/lib/line-session";
import { adminSupabase } from "@/lib/supabase";
import { paymentSettings } from "@/lib/payment-mode";
import { pushLineText } from "@/lib/line-message";

type TransferBooking = {
  booking_no: string;
  payment_method?: string;
  payment_provider_type?: string;
  cancellation_reason?: string;
  payment_provider_trade_no?: string;
  total_price: number;
  payment_status: string;
  status: string;
  expires_at: string | null;
  transfer_account_last5: string | null;
  transfer_reported_at: string | null;
  transfer_time: string | null;
  transfer_amount: number | null;
  transfer_status: string | null;
  bank_account_snapshot?: {
    bank_name: string;
    branch_name?: string;
    bank_code: string;
    account_number: string;
    account_name: string;
    note?: string;
  } | null;
};

export async function GET(request:NextRequest){
  try{
    const lineUid=verifyLineSession((await cookies()).get("line_session")?.value);if(!lineUid)return NextResponse.json({error:"LINE 登入已失效"},{status:401});
    const bookingNo=request.nextUrl.searchParams.get("bookingNo")||"",db=adminSupabase();
    const {data:customer}=await db.from("customers").select("id").eq("line_user_id",lineUid).single();
    const columns="booking_no,payment_method,payment_provider_type,payment_provider_trade_no,cancellation_reason,total_price,payment_status,status,expires_at,transfer_account_last5,transfer_reported_at,transfer_time,transfer_amount,transfer_status";
    const query=(withSnapshot:boolean)=>db.from("bookings").select(columns+(withSnapshot?",bank_account_snapshot":"")).eq("booking_no",bookingNo).eq("customer_id",customer?.id||"").single<TransferBooking>();
    let {data:booking,error}=await query(true);
    if(error&&["42703","PGRST204"].includes(error.code)&&String(error.message).includes("bank_account_snapshot"))({data:booking,error}=await query(false));
    if(error||!booking)return NextResponse.json({error:"找不到這筆訂單"},{status:404});
    if(isCreditReview(booking)||request.nextUrl.searchParams.get('proofType')==='credit_card')return NextResponse.json({booking,settings:null});
    const currentSettings=await paymentSettings();
    const saved=booking.bank_account_snapshot;
    const settings=saved?{...currentSettings,bank_name:[saved.bank_name,saved.branch_name].filter(Boolean).join(" "),bank_code:saved.bank_code,bank_account:saved.account_number,bank_account_name:saved.account_name,bank_note:saved.note}:currentSettings;return NextResponse.json({booking,settings});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"讀取轉帳資料失敗"},{status:500})}
}
export async function POST(request:NextRequest){
  try{
    const lineUid=verifyLineSession((await cookies()).get("line_session")?.value);if(!lineUid)return NextResponse.json({error:"LINE 登入已失效"},{status:401});
    const body=await request.json(),db=adminSupabase();
    const {data:customer}=await db.from("customers").select("id,full_name,line_display_name").eq("line_user_id",lineUid).single();
    const {data:booking}=await db.from("bookings").select("id,total_price,payment_status,status,payment_method,payment_provider_type,payment_provider_trade_no,transfer_account_last5,transfer_reported_at,expires_at,cancellation_reason").eq("booking_no",String(body.bookingNo||"")).eq("customer_id",customer?.id||"").single();
    if(!booking)return NextResponse.json({error:"找不到這筆訂單"},{status:404});
    const eligibility=paymentReportEligibility(booking);
    if(!eligibility.allowed)return NextResponse.json({error:'此訂單已付款、退款或自行取消，請聯絡工作人員確認'},{status:409});
    const card=isCreditReview(booking)||body.proofType==='credit_card',verified=hasVerifiedCreditPayment(booking);
    const awaitingGateway=card&&!verified;
    const last5=normalizePaymentDigits(card?body.last4||'':body.last5||''),amount=card?Number(booking.total_price):Number(body.amount),transferDate=String(body.transferDate||'').trim(),transferTime=new Date(`${transferDate}T12:00:00+08:00`);
    if(!(card?/^\d{4}$/:/^\d{5}$/).test(last5))return NextResponse.json({error:card?'請輸入信用卡末四碼':'請輸入轉出帳號末五碼'},{status:400});
    if(!Number.isFinite(amount)||amount!==Number(booking.total_price))return NextResponse.json({error:'付款金額與訂單不符'},{status:400});
    if(!card&&!validTransferDate(transferDate))return NextResponse.json({error:'請選擇正確的轉帳日期'},{status:400});
    if(booking.transfer_reported_at&&booking.transfer_account_last5===last5)return NextResponse.json({ok:true,alreadyReported:true,late:eligibility.late,awaitingGateway});
    const now=new Date().toISOString();
    const {data:updated,error}=await db.from('bookings').update({payment_method:card?'credit_card':'transfer',...(awaitingGateway?{payment_provider_type:'CREDIT_REPORTED'}:{}),transfer_account_last5:last5,transfer_time:card?null:transferTime.toISOString(),transfer_amount:amount,transfer_reported_at:booking.transfer_reported_at||now,transfer_status:'reported',expires_at:eligibility.late?booking.expires_at:verified?null:new Date(Date.now()+72*60*60*1000).toISOString(),updated_at:now}).eq('id',booking.id).eq('payment_status',booking.payment_status).eq('status',booking.status).select('id').maybeSingle();
    if(!error&&!updated)return NextResponse.json({error:'訂單狀態剛更新，請再按一次送出；已轉帳者不需要重新付款'},{status:409});
    if(error)throw error;
    const targets=String(process.env.LINE_STAFF_NOTIFICATION_TARGETS||process.env.LINE_CUSTOMER_SERVICE_USER_ID||"").split(",").map(value=>value.trim()).filter(Boolean);
    if(targets.length){
      const customerName=customer?.full_name||customer?.line_display_name||"用戶";
      const message=`${eligibility.late?'【逾期付款回報，需人工確認預約或退款】\n':''}${awaitingGateway?'【用戶回報刷卡，金流尚待核對】\n':''}${customerName}${card?'已回填信用卡末四碼':'已轉帳，末五碼'}：${last5}\n訂單：${String(body.bookingNo||"")}\n金額：NT$ ${amount.toLocaleString("zh-TW")}${card?'':`\n日期：${transferDate}`}`;
      await Promise.allSettled(targets.map(target=>pushLineText(target,message)));
    }
        try{await pushLineText(lineUid,`${card?'已收到信用卡末四碼':'已收到轉帳末五碼'} ${last5}，${eligibility.late?'原訂單付款期限已過，工作人員會另行確認預約安排或退款，請勿再次付款。':'訂單等待人工核帳，核帳完成後會再通知您。'}\n訂單：${String(body.bookingNo||'')}`)}catch(error){console.error('核帳回報收件通知失敗',error)}
    return NextResponse.json({ok:true,late:eligibility.late,awaitingGateway});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"回報轉帳失敗"},{status:500})}
}
