import {NextRequest,NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isAdminSession} from "@/lib/admin-session";
import {adminSupabase} from "@/lib/supabase";
export async function POST(request:NextRequest){
 if(!isAdminSession((await cookies()).get('admin_session')?.value))return NextResponse.json({error:'未登入'},{status:401});
 try{
  const body=await request.json(),content=String(body.content||'').trim();
  if(content.length>5000||!Number.isInteger(body.revision)||body.revision<0)throw Error('備註最多5000字，請確認版本');
  const db=adminSupabase(),{data:booking,error}=await db.from('bookings').select('id').eq('booking_no',String(body.bookingNo||'')).single();
  if(error||!booking)return NextResponse.json({error:'找不到預約'},{status:404});
  const result=await db.rpc('save_booking_special_note',{p_booking_id:booking.id,p_content:content,p_pending:content?body.pending===true:false,p_revision:body.revision});
  if(result.error)return NextResponse.json({error:['PGRST202','42883','42P01','PGRST205'].includes(result.error.code||'')?'請先執行062特殊事件備註SQL；目前內容尚未儲存。':result.error.message},{status:503});
  if(!result.data?.length)return NextResponse.json({error:'其他裝置已修改這筆備註，請保留目前文字，重新讀取後再編輯。'},{status:409});
  return NextResponse.json({ok:true,note:result.data[0]});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'儲存失敗，原內容已保留'},{status:400});}
}
