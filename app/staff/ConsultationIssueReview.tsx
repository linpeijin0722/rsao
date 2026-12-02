"use client";
import {consultationIssueIsLocated} from '@/lib/consultation-polish';
type Issue={originalText:string;action:string;reason:string;restored?:boolean};
export default function ConsultationIssueReview({issue,content,originalContent,onLocate,onRestore,onOriginal}:{issue:Issue;content:string;originalContent:string;onLocate:()=>void;onRestore:()=>void;onOriginal:()=>void}){
 const removed=issue.action==='removed'&&!issue.restored,located=!removed&&consultationIssueIsLocated(content,issue),sourceFound=consultationIssueIsLocated(originalContent,issue);
 return <article className={located?'clickableIssue':''} role={located?'button':undefined} tabIndex={located?0:undefined} onClick={located?onLocate:undefined} onKeyDown={event=>{if(located&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onLocate();}}}><b>{removed?'AI 已刪除疑似雜訊':located?issue.restored?'已恢復原文':'已保留，請人工確認':'原句已變更，請核對'}</b><q>{issue.originalText}</q><p>{removed||located?issue.reason:'目前版本找不到這段原句，不能標示為已保留；請核對原始版本。'}</p>{located&&<small>點此定位內文</small>}{removed&&<button type="button" onClick={event=>{event.stopPropagation();onRestore();}}>恢復到內容</button>}{!removed&&!located&&(sourceFound?<button type="button" onClick={event=>{event.stopPropagation();onOriginal();}}>查看原始版本</button>:<small>原始版本也無法定位這段引文，請人工核對。</small>)}</article>;
}
