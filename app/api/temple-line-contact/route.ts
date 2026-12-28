import {NextResponse} from 'next/server';
import {defaultTempleMessage,templeContactSetting} from '@/lib/temple-line-contact';
export const dynamic='force-dynamic';
export async function GET(){
 const headers={'Cache-Control':'no-store, max-age=0'};
 try{
  const response=await fetch('https://zilong-temple-new.vercel.app/api/temple-line-settings',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
  if(!response.ok)throw Error('廟方設定暫時無法讀取');
  return NextResponse.json({...templeContactSetting(await response.json()),source:'temple'}, {headers});
 }catch{return NextResponse.json({activityName:'',message:defaultTempleMessage,source:'fallback'},{headers});}
}
