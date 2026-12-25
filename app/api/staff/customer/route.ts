import {NextRequest,NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {isAdminSession} from '@/lib/admin-session';
import {adminSupabase} from '@/lib/supabase';
import {lunarProfile} from '@/lib/lunar-profile';
export async function POST(request:NextRequest){
 if(!isAdminSession((await cookies()).get('admin_session')?.value))return NextResponse.json({error:'未登入'},{status:401});
 try{
 const body=await request.json();if(body.unlock!=='修改'||body.confirm!==true)return NextResponse.json({error:'請輸入「修改」並再次確認更新'},{status:400});
 const raw=body.profile||{},profile:Record<string,any>={};
 for(const field of ['full_name','gender','phone','full_address','birth_date','birth_shichen'])profile[field]=String(raw[field]??'').trim();
 if(!profile.full_name||profile.full_name.length>100||!['男','女'].includes(profile.gender)||profile.phone.length>50||profile.full_address.length>500||profile.birth_shichen.length>50)throw Error('請確認姓名、性別與欄位長度');
 if(profile.birth_date){const d=new Date(`${profile.birth_date}T00:00:00Z`);if(!/^\d{4}-\d{2}-\d{2}$/.test(profile.birth_date)||isNaN(d.getTime())||d.toISOString().slice(0,10)!==profile.birth_date||profile.birth_date>'2100-12-31'||profile.birth_date<'1900-01-01')throw Error('請確認國曆生日');}
 Object.assign(profile,lunarProfile(profile.birth_date));
 // A missing Gregorian birthday must not erase independently supplied lunar information.
 if(!profile.birth_date){profile.lunar_birth_text=String(raw.lunar_birth_text||'').trim();profile.zodiac=String(raw.zodiac||'').trim();}
 if(profile.lunar_birth_text.length>100||(!['','鼠','牛','虎','兔','龍','蛇','馬','羊','猴','雞','狗','豬'].includes(profile.zodiac)))throw Error('請確認農曆生日與生肖');
 const result=await adminSupabase().rpc('staff_edit_customer',{p_id:body.id,p_before:body.before,p_after:profile});
 if(result.error)return NextResponse.json({error:result.error.message.includes('已變更')?result.error.message:'儲存失敗，請確認067資料庫更新已完成；原資料未變更'},{status:409});
 const {line_user_id,...safe}=result.data||{};return NextResponse.json({ok:true,profile:safe});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'更新失敗'},{status:400});}
}
