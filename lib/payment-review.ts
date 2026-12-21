export const isCreditReview=(booking:any)=>booking?.payment_method==='credit_card';
// Preserve the legacy database column while validating four vs five digits by payment method.
export const reportedPaymentAt=(booking:any)=>booking?.transfer_reported_at||booking?.paid_at||null;
export function paymentProofLabel(booking:any){return isCreditReview(booking)?'信用卡末四碼':'轉帳末五碼'}
export function paymentReviewSummary(booking:any){return `待核帳｜${paymentProofLabel(booking)} ${booking?.transfer_account_last5||'待填寫'}`}
