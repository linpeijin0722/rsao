import {bookingNoFromNewebpayOrderNo,decryptTradeInfo,newebpayConfig,tradeSha} from "@/lib/newebpay";
export function verifiedNewebpayResult(form:FormData){
 const config=newebpayConfig(),info=String(form.get('TradeInfo')||''),sha=String(form.get('TradeSha')||'').toUpperCase();
 if(!info||!sha||tradeSha(info,config.hashKey,config.hashIv)!==sha)throw Error('金流返回資料驗證失敗');
 const payload=JSON.parse(decryptTradeInfo(info,config.hashKey,config.hashIv));
 const result=typeof payload.Result==='string'?JSON.parse(payload.Result):payload.Result;
 if(!result||String(result.MerchantID||form.get('MerchantID')||'')!==config.merchantId)throw Error('金流商店資料不符');
 const bookingNo=bookingNoFromNewebpayOrderNo(String(result.MerchantOrderNo||'')),amount=Number(result.Amt);
 if(!bookingNo||!Number.isFinite(amount)||amount<0)throw Error('金流訂單或金額資料不完整');
 return {status:String(payload.Status||''),bookingNo,amount,paymentType:String(result.PaymentType||''),tradeNo:String(result.TradeNo||'')};
}
