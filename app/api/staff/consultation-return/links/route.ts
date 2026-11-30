import {NextRequest,NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {isAdminSession} from '@/lib/admin-session';
import {bookingForConsultationReturn} from '@/lib/consultation-return-delivery';
import {refreshConsultationNotebook} from '@/lib/google-consultation-docs';
export async function POST(request:NextRequest){
 if(!isAdminSession((await cookies()).get('admin_session')?.value))return NextResponse.json({error:'未登入'},{status:401});
 try{const body=await request.json(),bookingNo=String(body.bookingNo||''),documentId=String(body.documentId||'');if(!bookingNo||!documentId)return NextResponse.json({error:'缺少訂單或文件，請重新開啟回傳頁面'},{status:400});
 const {detail}=await bookingForConsultationReturn(bookingNo,documentId);
 if(detail.google_document_id!==documentId)throw Error('文件與訂單不符，未更新連結');
 await refreshConsultationNotebook(documentId);
 return NextResponse.json({ok:true,documentId});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message.replace('未準備 LINE 記事本，',''):'更新諮詢單連結失敗，請重試'},{status:400});}
}
