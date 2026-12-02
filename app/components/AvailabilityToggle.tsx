"use client";
import {useEffect,useId,useState} from "react";
export default function AvailabilityToggle({available,remaining,pending=false,label="",allowRemainingDetails=false}:{available:boolean;remaining:number|null;pending?:boolean;label?:string;allowRemainingDetails?:boolean}){
 const [open,setOpen]=useState(false),detailsId=useId();
 useEffect(()=>{if(!available||pending)setOpen(false);},[available,pending]);
 const isAvailable=available&&!pending;
 const canShow=allowRemainingDetails&&isAvailable&&remaining!==null&&Number.isFinite(remaining)&&remaining>0;
 return <div className="bookingAvailability"><div className="bookingAvailabilityLine">{label&&<span className="bookingAvailabilityLabel">{label}</span>}{pending?<span className="bookingAvailabilityPending">確認名額中</span>:canShow?<button type="button" className="bookingAvailabilityAvailable" aria-expanded={open} aria-controls={detailsId} onClick={()=>setOpen(value=>!value)}>有名額</button>:isAvailable?<span className="bookingAvailabilityAvailable">有名額</span>:<span className="bookingAvailabilityUnavailable">無名額</span>}</div>{canShow&&open&&<small id={detailsId} className="bookingAvailabilityCount">剩餘 {remaining} 個</small>}</div>;
}
