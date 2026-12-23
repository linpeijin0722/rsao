import {adminSupabase} from "@/lib/supabase";
import {pushLineText} from "@/lib/line-message";
export async function requestCreditPaymentReview(bookingNo:string,site:string,tradeNo:string,amount:number,paymentType:string,notify=true){
 const db=adminSupabase();
 const recorded=await db.rpc('record_credit_payment_review',{p_booking_no:bookingNo,p_trade_no:tradeNo,p_amount:amount,p_type:paymentType});
 if(recorded.error)throw Error(recorded.error.message);
 if(!recorded.data||!notify)return bookingNo;
 const claim=await db.rpc('claim_credit_review_notice',{p_booking_no:bookingNo});if(claim.error)throw Error(claim.error.message);if(!claim.data)return bookingNo;
 const {data:booking,error}=await db.from('bookings').select('id,customers(line_user_id)').eq('booking_no',bookingNo).single();
 if(error||!booking)throw Error(error?.message||'找不到付款訂單');
 try{
  const customer=Array.isArray(booking.customers)?booking.customers[0]:booking.customers;
  if(customer?.line_user_id&&!String(customer.line_user_id).startsWith('WEB_'))await pushLineText(customer.line_user_id,`已收到信用卡付款，訂單等待人工核帳。\n請回填本次付款信用卡末 4 碼：\n${site.replace(/\/$/,'')}/pay?order=${encodeURIComponent(bookingNo)}\n訂單：${bookingNo}\n核帳完成後會再通知您，請勿重複付款。`);
  const saved=await db.from('credit_payment_reviews').update({notice_state:'sent',notice_sent_at:new Date().toISOString()}).eq('booking_id',booking.id);
  if(saved.error)throw Error(saved.error.message);
 }catch(error){await db.from('credit_payment_reviews').update({notice_state:'pending'}).eq('booking_id',booking.id);throw error}
 return bookingNo;
}
