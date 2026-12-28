'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {defaultTempleMessage,templeContactSetting,templeLineHref} from '@/lib/temple-line-contact';
import styles from './temple.module.css';
const MessageContext=createContext(defaultTempleMessage);
export function TempleContactProvider({children}:{children:ReactNode}){
 const [message,setMessage]=useState(defaultTempleMessage);
 useEffect(()=>{
  let active=true,generation=0,controller:AbortController|null=null;
  async function load(){
   const current=++generation;controller?.abort();controller=new AbortController();const requestController=controller;
   const timeout=setTimeout(()=>requestController.abort(),5000);
   try{const response=await fetch('/api/temple-line-contact',{cache:'no-store',signal:requestController.signal});if(!response.ok)throw Error('設定尚未就緒');const setting=templeContactSetting(await response.json());if(active&&current===generation)setMessage(setting.message);}
   catch{if(active&&current===generation)setMessage(defaultTempleMessage);}
   finally{clearTimeout(timeout);}
  }
  const visible=()=>{if(document.visibilityState==='visible')void load()};
  void load();window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
  return()=>{active=false;generation++;controller?.abort();window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible)};
 },[]);
 return <MessageContext.Provider value={message}>{children}</MessageContext.Provider>;
}
export function TempleContactButton(){
 const message=useContext(MessageContext);
 return <a href={templeLineHref(message)} className={styles.lineAction} target="_blank" rel="noopener noreferrer">
  <svg viewBox="0 0 40 40" className={styles.lineLogo} aria-hidden="true"><path fill="white" d="M34.4 18.3c0-7.2-6.5-13-14.4-13S5.6 11.1 5.6 18.3c0 6.5 5.2 11.9 12.3 12.8.5.1 1.2.3 1.4.7.2.3.1.9.1 1.3l-.2 1.2c-.1.4-.3 1.5 1.3.8 1.5-.6 8.3-4.9 11.3-8.5 1.9-2.4 2.6-5.2 2.6-8.3Z"/><text x="20" y="21.9" textAnchor="middle" fill="#008738" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="9.4" letterSpacing="-.35">LINE</text></svg>
  <span>前往子龍廟LINE<span className={styles.keepTogether}>報名</span></span>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M10 5H5v14h14v-5"/></svg>
 </a>;
}
