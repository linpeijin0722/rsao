import {NextRequest,NextResponse} from "next/server";
import {verifiedNewebpayResult} from "@/lib/newebpay-result";
import {confirmNewebPayment} from "@/lib/payment-confirm";
export async function POST(request:NextRequest){
 let order=request.nextUrl.searchParams.get('order')||'',gateway='returned';
 try{
  const result=verifiedNewebpayResult(await request.formData());order=result.bookingNo;
  if(result.status==='SUCCESS')await confirmNewebPayment(result.bookingNo,result.paymentType,process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin,result.tradeNo,result.amount,false);
  else gateway='failed';
 }catch(error){console.error('藍新返回確認未完成',error instanceof Error?error.message:'未知錯誤')}
 // The query only selects the authenticated report page; it never marks a payment successful.
 return NextResponse.redirect(new URL(order?`/pay?order=${encodeURIComponent(order)}&gateway=${gateway}`:'/?payment=returned',request.url),303);
}
