export const defaultTempleMessage='您好，我想詢問目前開放報名的活動。';
export function templeLineHref(message:string){return 'https://line.me/R/oaMessage/%40pts7406r/?'+encodeURIComponent(message);}
export function templeContactSetting(value:any){
 if(typeof value?.message!=='string'||!value.message.trim()||value.message.trim().length>500)throw Error('廟方訊息設定格式不正確');
 return {activityName:typeof value.activityName==='string'?value.activityName.trim().slice(0,100):'',message:value.message.trim()};
}
