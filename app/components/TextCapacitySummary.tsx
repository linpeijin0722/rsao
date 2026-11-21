export default function TextCapacitySummary({capacity,warning=""}:{capacity:any;warning?:string}){
 const when=(value:string)=>new Date(value).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
 const title=!capacity?"名額讀取中…":capacity.reason==="disabled"?"目前關閉":capacity.reason==="not_released"?"等待下次開放":capacity.released===0?"本批未開放名額":`剩餘 ${capacity.remaining}／${capacity.released} 位`;
 return <div className={`textCapacitySnapshot ${capacity?.available?"available":""}`} role="status"><div><span>今日文字名額</span><strong>{warning?"名額暫時無法讀取":title}</strong></div>{warning?<small>{warning}</small>:capacity&&<small>{capacity.batchReleasedAt?`本批 ${when(capacity.batchReleasedAt)} 釋出・已預約 ${capacity.used} 位`:"新制從下一次釋出開始"}{capacity.nextReleaseAt?`｜下次 ${when(capacity.nextReleaseAt)}`:"｜尚未安排下一批"}</small>}</div>;
}
