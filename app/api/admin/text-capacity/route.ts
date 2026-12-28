import {NextRequest,NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isAdminSession} from "@/lib/admin-session";
import {adminSupabase} from "@/lib/supabase";
export const dynamic="force-dynamic";
async function authorized(){return isAdminSession((await cookies()).get("admin_session")?.value);}
export async function GET(){
 if(!await authorized())return NextResponse.json({error:"未登入"},{status:401});
 const db=adminSupabase();
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei"}).format(new Date());
 const [settings,weekly,status,todayOverride]=await Promise.all([
  db.from("text_capacity_settings").select("*").eq("id",true).single(),
  db.from("text_weekly_release_rules").select("*").order("weekday"),
  db.rpc("text_capacity_status"),db.from("text_capacity_today_overrides").select("override_date,capacity,enabled,updated_at").eq("override_date",today).maybeSingle()]);
 if(settings.error||weekly.error)return NextResponse.json({error:settings.error?.message||weekly.error?.message},{status:500});
 return NextResponse.json({today,todayOverride:todayOverride.data||null,todayReady:!todayOverride.error,settings:{...settings.data,mode:"weekly",monthly_limit:null},weekly:weekly.data||[],capacity:status.error?null:status.data,
 capacityWarning:status.error?"名額明細尚未就緒，請確認060每週獨立批次更新。":"",used:status.data?.used||0},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(request:NextRequest){
 if(!await authorized())return NextResponse.json({error:"未登入"},{status:401});
 try{
  const body=await request.json();
  if(body.action==='today'){
   if(typeof body.enabled!=='boolean'||typeof body.capacity!=='number'||!Number.isInteger(body.capacity)||body.capacity<0||body.capacity>2147483647||!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date||'')))throw Error('請填寫有效的今日總名額');
   const {data,error}=await adminSupabase().rpc('save_today_text_capacity',{p_date:body.date,p_enabled:body.enabled,p_capacity:body.capacity});
   if(error)return NextResponse.json({error:['PGRST202','42883'].includes(error.code||'')?'請先執行070今日名額資料庫更新。':error.message},{status:400});
   return NextResponse.json({ok:true,capacity:data},{headers:{'Cache-Control':'no-store'}});
  }
  if(typeof body.enabled!=="boolean"||!/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(String(body.releaseTime||""))||!Array.isArray(body.weekly)||body.weekly.length!==7)throw Error("請設定釋出時間與完整每週規則");
  const weekly=body.weekly.map((row:any)=>({weekday:Number(row.weekday),enabled:row.enabled,release_count:Number(row.release_count)}));
  if(new Set(weekly.map((row:any)=>row.weekday)).size!==7||weekly.some((row:any)=>!Number.isInteger(row.weekday)||row.weekday<1||row.weekday>7||typeof row.enabled!=="boolean"||!Number.isInteger(row.release_count)||row.release_count<0||row.release_count>2147483647))throw Error("星期不可重複，名額須為非負整數");
  const {error}=await adminSupabase().rpc("save_weekly_text_capacity",{p_enabled:body.enabled,p_release_time:body.releaseTime,p_weekly:weekly});
  if(error)return NextResponse.json({error:["PGRST202","42883"].includes(error.code||"")?"請先執行060每週獨立批次SQL，再儲存設定。":error.message},{status:400});
  return NextResponse.json({ok:true});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"設定格式錯誤"},{status:400});}
}
