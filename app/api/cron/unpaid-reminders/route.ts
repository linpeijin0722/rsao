import {NextRequest,NextResponse} from 'next/server';
import {adminSupabase} from '@/lib/supabase';
import {canRemindUnpaid} from '@/lib/unpaid-reminder';
import {sendStaffMessage} from '@/lib/staff-message-job';
import {bookingStatusFlex} from '@/lib/line-message';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:NextRequest){return GET(request)}
export async function GET(request:NextRequest){
 if(!process.env.CRON_SECRET||request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return NextResponse.json({error:'未授權'},{status:401});
 const db=adminSupabase(),candidates=await db.rpc('unpaid_reminder_candidates');
 if(candidates.error)return NextResponse.json({error:'提醒資料尚未就緒，請執行067資料庫更新'},{status:503});
 const results=[],started=Date.now();
 for(const candidate of candidates.data||[]){
  if(Date.now()-started>40000)break;
  const {data:b,error}=await db.from('bookings').select('*,customers(line_user_id),consultation_methods(code),booking_details(item_title)').eq('booking_no',candidate.booking_no).single();
  if(error||!b||!canRemindUnpaid(b))continue;
  const customer=Array.isArray(b.customers)?b.customers[0]:b.customers,method=Array.isArray(b.consultation_methods)?b.consultation_methods[0]:b.consultation_methods;
  try{results.push({bookingNo:b.booking_no,...await sendStaffMessage(b.id,`unpaid-5h:${b.id}`,customer?.line_user_id,[{type:'flex',altText:'提醒您｜訂單尚未付款',contents:bookingStatusFlex({status:'pending',headerLabel:'提醒您｜訂單尚未付款',bookingNo:b.booking_no,method:method?.code||'text',total:Number(b.total_price),slotStart:b.slot_start||undefined,items:(b.booking_details||[]).map((d:any)=>d.item_title),expiresAt:b.expires_at,site:process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin})}])});}catch{results.push({bookingNo:b.booking_no,sent:false});}
 }
 return NextResponse.json({ok:true,results});
}
