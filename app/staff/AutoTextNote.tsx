import {isUneditedAuto} from "@/lib/auto-generated";
export default function AutoTextNote({value,autoText}:{value:string;autoText?:string}){return isUneditedAuto(value,autoText)?<small className="autoTextNote">自動生成・尚未編輯</small>:null;}
