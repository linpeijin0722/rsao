import {NextRequest,NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {isAdminSession} from '@/lib/admin-session';
import {adminSupabase} from '@/lib/supabase';
import {invoiceFilters} from '@/lib/invoice-export';
import {invoiceData} from '@/lib/invoice-export-data';
import {invoiceXlsx} from '@/lib/invoice-xlsx';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
async function authorized(){return isAdminSession((await cookies()).get('admin_session')?.value)}
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(data:any,status=200)=>NextResponse.json(data,{status,headers:noStore});
function download(rows:any[],filename:string){return new NextResponse(new Uint8Array(invoiceXlsx(rows.map(row=>row.cells))),{headers:{...noStore,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${filename}"`}})}
export async function GET(request:NextRequest){
 if(!await authorized())return json({error:'未登入'},401);
 try{
  const db=adminSupabase(),batch=request.nextUrl.searchParams.get('batch');
  if(batch){if(!/^[0-9a-f-]{36}$/i.test(batch))return json({error:'匯出紀錄格式錯誤'},400);const {data,error}=await db.from('invoice_export_batches').select('rows,filters').eq('id',batch).single();if(error||!data)return json({error:'找不到匯出紀錄'},404);return download(data.rows,`rsao-invoices-${data.filters.from}-${data.filters.to}-${batch.slice(0,8)}.xlsx`)}
  const {data,error}=await db.from('invoice_export_batches').select('id,created_at,filters,row_count,total').order('created_at',{ascending:false}).limit(10);if(error)return json({error:'請先執行072電子發票匯出資料庫更新。'},503);return json({batches:data||[]});
 }catch{return json({error:'匯出紀錄讀取失敗，請稍後重試'},500)}
}
export async function POST(request:NextRequest){
 if(!await authorized())return json({error:'未登入'},401);
 const origin=request.headers.get('origin');if(origin&&origin!==request.nextUrl.origin)return json({error:'請從預約後台操作'},403);
 try{
  const body=await request.json(),filters=invoiceFilters(body.filters);if(!['preview','export'].includes(body.action))return json({error:'操作無效'},400);
  const result=await invoiceData(filters);
  if(body.action==='preview')return json({...result,rows:result.rows.slice(0,20),issues:result.issues.slice(0,30),issueCount:result.issues.length});
  if(filters.includeExported&&body.confirmRepeat!==true)return json({error:'請確認包含已匯出的訂單'},400);
  if(!result.count)return json({error:'沒有可匯出的訂單'},400);
  // Build before recording: a generation failure must not mark orders exported.
  const bytes=invoiceXlsx(result.rows.map(row=>row.cells));
  const {data,error}=await adminSupabase().rpc('create_invoice_export_batch',{p_filters:filters,p_rows:result.rows});
  if(error||!data)return json({error:error?.message||'匯出紀錄儲存失敗，請重新查詢'},409);
  return new NextResponse(new Uint8Array(bytes),{headers:{...noStore,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="rsao-invoices-${filters.from}-${filters.to}-${String(data).slice(0,8)}.xlsx"`}});
 }catch(error){return json({error:error instanceof Error?error.message:'匯出失敗'},400)}
}
