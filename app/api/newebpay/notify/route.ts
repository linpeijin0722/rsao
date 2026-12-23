import {NextRequest,NextResponse} from "next/server";
import {verifiedNewebpayResult} from "@/lib/newebpay-result";
import {confirmNewebPayment} from "@/lib/payment-confirm";
export async function POST(request:NextRequest){
 let result:ReturnType<typeof verifiedNewebpayResult>;
 try{result=verifiedNewebpayResult(await request.formData())}catch(error){console.error('藍新通知驗證失敗',error instanceof Error?error.message:'未知錯誤');return new NextResponse('ERROR',{status:400})}
 try{
  if(result.status==='SUCCESS')await confirmNewebPayment(result.bookingNo,result.paymentType,process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin,result.tradeNo,result.amount);
  return new NextResponse('SUCCESS');
 }catch(error){console.error('藍新通知儲存失敗',error instanceof Error?error.message:'未知錯誤');return new NextResponse('ERROR',{status:500})}
}
