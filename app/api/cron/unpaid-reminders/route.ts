import {NextRequest,NextResponse} from 'next/server';
import {adminSupabase} from '@/lib/supabase';
import {canRemindUnpaid,reminderQuiet} from '@/lib/unpaid-reminder';
import {sendStaffMessage} from '@/lib/staff-message-job';
import {bookingStatusFlex} from '@/lib/line-message';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:NextRequest){return GET(request)}
export async function GET(request:NextRequest){
 if(!process.env.CRON_SECRET||request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return NextResponse.json({error:'未授權'},{status:401});
 const db=adminSupabase();
 async function record(last_result:string,sent_count=0,failed_count=0,last_error:string|null=null){try{await db.from('unpaid_reminder_scheduler_state').update({last_check_at:new Date().toISOString(),last_result,sent_count,failed_count,last_error}).eq('id',true)}catch{/* 舊版資料庫不影響原有提醒 */}}
 if(reminderQuiet(Date.now())){await record('quiet');return NextResponse.json({ok:true,quiet:true,results:[]})}
 const candidates=await db.rpc('unpaid_reminder_candidates');
 if(candidates.error){await record('error',0,0,'提醒資料尚未就緒，請執行067資料庫更新');return NextResponse.json({error:'提醒資料尚未就緒，請執行067資料庫更新'},{status:503});}
 const results:any[]=[],started=Date.now();
 for(const candidate of candidates.data||[]){
  if(Date.now()-started>40000)break;
  const {data:b,error}=await db.from('bookings').select('*,customers(line_user_id),consultation_methods(code),booking_details(item_title)').eq('booking_no',candidate.booking_no).single();
  if(error||!b||!canRemindUnpaid(b))continue;
  const customer=Array.isArray(b.customers)?b.customers[0]:b.customers,method=Array.isArray(b.consultation_methods)?b.consultation_methods[0]:b.consultation_methods;
  try{results.push({bookingNo:b.booking_no,...await sendStaffMessage(b.id,`unpaid-5h:${b.id}`,customer?.line_user_id,[{type:'flex',altText:'提醒您｜訂單尚未付款',contents:bookingStatusFlex({status:'pending',headerLabel:'提醒您｜訂單尚未付款',bookingNo:b.booking_no,method:method?.code||'text',total:Number(b.total_price),slotStart:b.slot_start||undefined,items:(b.booking_details||[]).map((d:any)=>d.item_title),expiresAt:b.expires_at,site:process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin})}])});}catch(error){results.push({bookingNo:b.booking_no,sent:false,error:error instanceof Error?error.message:'發送失敗'});}
 }
 const failed=results.filter(r=>r.error),sent=results.filter(r=>r.sent);
 await record(failed.length?'error':'ok',sent.length,failed.length,failed.length?'部分通知未完成，系統將依重試規則處理。':null);
 return NextResponse.json({ok:true,results});
}
