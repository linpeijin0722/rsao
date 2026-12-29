import {NextRequest,NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {isAdminSession} from '@/lib/admin-session';
import {adminSupabase} from '@/lib/supabase';
import {testBankMailConnection,syncBankMail} from '@/lib/bank-mail-sync';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const json=(body:any,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function authorized(){return isAdminSession((await cookies()).get('admin_session')?.value)}
export async function GET(){
 if(!await authorized())return json({error:'未登入'},401);
 const db=adminSupabase(),[settings,state,receipts,health]=await Promise.all([
  db.from('bank_mail_settings').select('*').single(),db.from('bank_mail_state').select('last_started_at,last_finished_at,last_error,last_read_count,last_confirmed_count').single(),
  db.from('bank_mail_receipts').select('id,imported_at,subject,receiver_masked,sender_last5,amount,bank_received_at,sender_bank,state,reason,candidate_booking_nos,effects_pending,last_effect_error').order('imported_at',{ascending:false}).limit(50),
  db.rpc('bank_mail_health',{p_expected_secret:process.env.CRON_SECRET||''})
 ]);
 if(settings.error||state.error||receipts.error)return json({error:'請先執行073 Yahoo對帳資料庫更新'},503);
 return json({settings:settings.data,state:state.data,receipts:receipts.data,health:health.error?null:health.data,environment:{user:!!process.env.YAHOO_IMAP_USER,password:!!process.env.YAHOO_IMAP_APP_PASSWORD,account:/^\d{10,20}$/.test(process.env.BANK_MAIL_RECEIVER_ACCOUNT||'')}});
}
export async function POST(request:NextRequest){
 if(!await authorized())return json({error:'未登入'},401);
 if(request.headers.get('origin')!==request.nextUrl.origin)return json({error:'請由後台操作'},403);
 try{
  const body=await request.json();
  if(body.action==='test')return json(await testBankMailConnection());
  if(body.action==='sync')return json(await syncBankMail(true));
  if(body.action!=='settings'||typeof body.enabled!=='boolean'||!['review','auto'].includes(body.mode)||![5,10,30].includes(body.poll_minutes)||!Number.isInteger(body.revision))return json({error:'設定格式錯誤'},400);
  if(body.enabled&&body.mode==='auto'&&body.confirmAuto!==true)return json({error:'請先確認啟用自動核帳'},400);
  const result=await adminSupabase().from('bank_mail_settings').update({enabled:body.enabled,mode:body.mode,poll_minutes:body.poll_minutes,revision:body.revision+1}).eq('id',true).eq('revision',body.revision).select('*').maybeSingle();
  if(result.error)return json({error:'設定儲存失敗，請確認073更新已執行'},500);
  if(!result.data)return json({error:'設定已被其他工作人員修改，請重新整理'},409);
  return json({ok:true,settings:result.data});
 }catch(error){return json({error:error instanceof Error&&/^(Yahoo|請先設定|Yahoo收信)/.test(error.message)?error.message:'操作未完成，請稍後重試'},500)}
}
