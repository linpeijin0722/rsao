export const hasVerifiedCreditPayment=(booking:any)=>booking?.payment_method==='credit_card'&&Boolean(booking?.payment_provider_trade_no);
export const isCreditReview=(booking:any)=>hasVerifiedCreditPayment(booking)||(booking?.payment_method==='credit_card'&&booking?.payment_provider_type==='CREDIT_REPORTED');
// Preserve the legacy database column while validating four vs five digits by payment method.
export const reportedPaymentAt=(booking:any)=>booking?.transfer_reported_at||booking?.paid_at||null;
export function paymentProofLabel(booking:any){return isCreditReview(booking)?'信用卡末四碼':'轉帳末五碼'}
export function paymentReviewSummary(booking:any){return `${paymentReportHandled(booking)?'逾期款項已處理':paymentReportEligibility(booking).late?'逾期款項待處理':'待核帳'}｜${paymentProofLabel(booking)} ${booking?.transfer_account_last5||'待填寫'}`}

export function paymentReportEligibility(booking:any,now=Date.now()){
 const active=['pending_payment','confirmed'].includes(booking?.status)&&booking?.payment_status==='pending';
 const expired=booking?.status==='expired'||(['cancelled','canceled'].includes(booking?.status)&&booking?.cancellation_reason==='超過繳費期限');
 const late=expired||Boolean(booking?.expires_at&&new Date(booking.expires_at).getTime()<=now);
 return {allowed:!['paid','refunded'].includes(booking?.payment_status)&&booking?.status!=='refunded'&&(active||expired),late};
}
export function taipeiPaymentDate(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value||'').join('-');
}
export function validTransferDate(value:string,today=taipeiPaymentDate()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today)return false;
 const date=new Date(`${value}T12:00:00+08:00`);
 return Number.isFinite(date.getTime())&&taipeiPaymentDate(date)===value;
}
export const normalizePaymentDigits=(value:string)=>String(value||'').normalize('NFKC').replace(/\s/g,'');

export function paymentProofFingerprint(booking:any){return JSON.stringify([booking?.transfer_reported_at?new Date(booking.transfer_reported_at).getTime():null,String(booking?.transfer_account_last5||''),Number(booking?.transfer_amount||0)])}
export function paymentReportHandled(booking:any){return Boolean(booking?.transfer_resolution?.handledAt&&booking.transfer_resolution.proof===paymentProofFingerprint(booking))}
