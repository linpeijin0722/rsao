import {simpleParser} from 'mailparser';
import {createHash} from 'node:crypto';
export const POSTAL_SENDER='bsnsnotify@mail.post.gov.tw';
export type BankMailContext={sourceKey:string;receiverAccount:string;mailboxUser:string;now?:number};
export function bankMailDigest(value:string|Buffer){return createHash('sha256').update(value).digest('hex')}
export function accountMatchesMask(full:string,masked:string){
 return /^\d{10,20}$/.test(full)&&/^[\d*]{10,20}$/.test(masked)&&masked.length===full.length&&/^\d{2,}\*+\d{5}$/.test(masked)&&[...masked].every((c,i)=>c==='*'||c===full[i]);
}
export async function parsePostalBankMail(source:Buffer,context:BankMailContext){
 const result:any={source_key:context.sourceKey,source_digest:bankMailDigest(source),sender:'',subject:'',message_id:'',notice_no:null,verified:false,parse_ok:false,reason:'通知格式需要人工確認',receiver_account:context.receiverAccount,receiver_masked:null,sender_masked:null,sender_last5:null,amount:null,bank_received_at:null,sender_bank:null,event_key:null};
 if(source.length>262144){result.reason='通知信超出大小限制，需人工確認';return result}
 try{
  const mail=await simpleParser(source,{skipHtmlToText:false,skipTextToHtml:true,skipImageLinks:true});
  result.sender=mail.from?.value?.[0]?.address?.toLowerCase()||'';result.subject=(mail.subject||'').slice(0,300);result.message_id=(mail.messageId||'').slice(0,300);
  const subject=(mail.subject||'').normalize('NFKC'),notice=subject.match(/\(No\.(\d{1,20})\)/i);
  if(!subject.startsWith('中華郵政')||!subject.includes('存簿儲金入帳通知')||!notice)throw Error('不是已支援的郵局存簿入帳通知');result.notice_no=notice[1];
  const lines=mail.headerLines||[],auth=lines.filter(h=>h.key==='authentication-results').map(h=>h.line.replace(/\r?\n[ \t]+/g,' ')),yahoo=auth.filter(h=>/^Authentication-Results:\s*mta\.yahoo\.com\s*;/i.test(h));
  const received=lines.find(h=>h.key==='received')?.line||'',to=Array.isArray(mail.to)?mail.to.flatMap(t=>t.value):mail.to?.value||[];
  const trusted=mail.from?.value?.length===1&&result.sender===POSTAL_SENDER&&to.some(t=>t.address?.toLowerCase()===context.mailboxUser.toLowerCase())&&auth.length>0&&yahoo.length===1&&auth[0]===yahoo[0]&&/\bby\s+[a-z0-9.-]+\.yahoo\.com\b/i.test(received)&&/\bdkim=pass\s+header\.i=@mail\.post\.gov\.tw\b/i.test(yahoo[0])&&/\bspf=pass\s+smtp\.mailfrom=mail\.post\.gov\.tw\b/i.test(yahoo[0])&&/\bdmarc=pass(?:\([^)]*\))?\s+header\.from=mail\.post\.gov\.tw\b/i.test(yahoo[0])&&/^<[^<>\s]+@[^<>\s]+\.post\.gov\.tw>$/i.test(result.message_id);
  const text=(mail.text||'').normalize('NFKC').replace(/\u200b/g,'');
  const one=(pattern:RegExp,label:string)=>{const matches=[...text.matchAll(pattern)];if(matches.length!==1)throw Error(`${label}缺漏或出現多次，需人工確認`);return matches[0]};
  result.receiver_masked=one(/轉入帳號\s*[:：]\s*([\d*]+)/g,'收款帳號')[1];
  const amount=one(/轉入金額\s*[:：]\s*([\d,]+(?:\.\d{1,2})?)\s*元/g,'入帳金額')[1];result.amount=Number(amount.replace(/,/g,''));if(!(result.amount>0)||!Number.isSafeInteger(Math.round(result.amount*100)))throw Error('入帳金額格式異常');
  const stamp=one(/轉入時間\s*[:：]\s*(\d{3})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/g,'入帳時間'),year=Number(stamp[1])+1911,month=stamp[2].padStart(2,'0'),day=stamp[3].padStart(2,'0'),hour=stamp[4].padStart(2,'0'),minute=stamp[5],iso=`${year}-${month}-${day}T${hour}:${minute}:00+08:00`,date=new Date(iso);
  if(!Number.isFinite(date.getTime())||new Date(date.getTime()+8*3600000).toISOString().slice(0,16)!==`${year}-${month}-${day}T${hour}:${minute}`)throw Error('入帳日期格式異常');result.bank_received_at=date.toISOString();
  result.sender_masked=one(/轉出帳號\s*[:：]\s*([\d*]+)/g,'付款帳號')[1];if(!/^\d{2,}\*+\d{5}$/.test(result.sender_masked))throw Error('付款帳號遮罩格式異常');result.sender_last5=result.sender_masked.slice(-5);
  result.sender_bank=one(/轉出行庫\s*[:：]\s*([^\s]+)/g,'轉出銀行')[1].slice(0,80);
  result.parse_ok=true;
  if(!trusted){result.reason='寄件來源或Yahoo驗證未全部通過，不能自動核帳';return result}
  if(!accountMatchesMask(context.receiverAccount,result.receiver_masked)){result.reason='入帳帳號與設定的郵局收款帳號不符';return result}
  if(!mail.date||Math.abs(date.getTime()-mail.date.getTime())>48*3600000||date.getTime()>(context.now??Date.now())+5*60000){result.reason='通知日期異常，需人工確認';return result}
  result.verified=true;result.reason='郵局來源、Yahoo驗證及收款帳號已確認';
  result.event_key=bankMailDigest(JSON.stringify([context.receiverAccount,result.sender_masked,result.amount,result.bank_received_at,result.sender_bank]));return result;
 }catch(error){result.reason=error instanceof Error?error.message:'通知格式需要人工確認';return result}
}
