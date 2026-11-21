"use client";
import {useEffect,useState} from "react";
import TextCapacitySummary from "../components/TextCapacitySummary";
export default function TextCapacityBadge(){
 const [capacity,setCapacity]=useState<any>(null),[warning,setWarning]=useState("");
 useEffect(()=>{let active=true,busy=false;const refresh=async()=>{if(busy)return;busy=true;try{const r=await fetch("/api/admin/text-capacity",{cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error||"讀取失敗");if(active){setCapacity(j.capacity);setWarning(j.capacityWarning||"");}}catch{if(active)setWarning("請重新整理後重試");}finally{busy=false;}};const focus=()=>{if(document.visibilityState==="visible")void refresh();};void refresh();const timer=window.setInterval(focus,15000);window.addEventListener("focus",focus);return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",focus);};},[]);
 return <TextCapacitySummary capacity={capacity} warning={warning}/>;
}
