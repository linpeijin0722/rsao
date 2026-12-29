import {NextRequest,NextResponse} from 'next/server';
import {syncBankMail} from '@/lib/bank-mail-sync';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function GET(request:NextRequest){
 if(!process.env.CRON_SECRET||request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return NextResponse.json({error:'未授權'},{status:401});
 try{return NextResponse.json(await syncBankMail(),{headers:{'Cache-Control':'no-store'}})}catch{return NextResponse.json({error:'Yahoo收信尚未完成設定'},{status:503})}
}
export const POST=GET;
