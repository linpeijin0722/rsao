import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {isAdminSession} from '@/lib/admin-session';
import {adminSupabase} from '@/lib/supabase';
export const dynamic='force-dynamic';
export async function GET(){
 if(!isAdminSession((await cookies()).get('admin_session')?.value))return NextResponse.json({error:'未登入'},{status:401});
 const result=await adminSupabase().rpc('unpaid_reminder_health',{p_expected_secret:process.env.CRON_SECRET||''});
 if(result.error||!result.data)return NextResponse.json({configured:false,error:'付款提醒排程尚未完成設定，請執行068排程更新。'},{headers:{'Cache-Control':'no-store'}});
 return NextResponse.json({configured:true,...result.data},{headers:{'Cache-Control':'no-store'}});
}
