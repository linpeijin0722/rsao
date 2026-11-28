// Match stable identities, never carry an answer by array position after a shape change.
export function recoverWritingDraft(old:any,current:any){
 const before=JSON.parse(old.documentShape),after=JSON.parse(current.documentShape);
 const matching=(rows:any[],value:any)=>rows.map((row,index)=>({row,index})).filter(({row})=>JSON.stringify(row)===JSON.stringify(value));
 const sectionDrafts={...current.sectionDrafts},drafts={...current.drafts};
 for(const row of after.sections||[]){const key=row.slice(1),found=(before.sections||[]).filter((prior:any)=>JSON.stringify(prior.slice(1))===JSON.stringify(key));if(found.length!==1||(after.sections||[]).filter((r:any)=>JSON.stringify(r.slice(1))===JSON.stringify(key)).length!==1)continue;
  const previous=String(found[0][0]),next=String(row[0]);for(const [id,value] of Object.entries(old.sectionDrafts||{}))if(id===previous||id.startsWith(previous+':'))sectionDrafts[next+id.slice(previous.length)]=value;
 }
 for(const row of after.questions||[]){const key=row.slice(1),found=(before.questions||[]).filter((prior:any)=>JSON.stringify(prior.slice(1))===JSON.stringify(key));if(found.length!==1||(after.questions||[]).filter((r:any)=>JSON.stringify(r.slice(1))===JSON.stringify(key)).length!==1)continue;const value=old.drafts?.[String(found[0][0])];if(value)drafts[String(row[0])]=value;}
 const {recoveryDrafts,...snapshot}=old;
 return {...current,sectionDrafts,drafts,recoveryDrafts:[...(Array.isArray(recoveryDrafts)?recoveryDrafts:[]),snapshot]};
}
export function recoveryWritingText(value:any):string{
 const lines:string[]=[];
 for(const [index,snapshot] of (Array.isArray(value)?value:[value]).entries()){
  const shape=(()=>{try{return JSON.parse(snapshot.documentShape||'{}');}catch{return {};}})();
  for(const [id,row] of Object.entries(snapshot.sectionDrafts||{}) as [string,any][]){const meta=shape.sections?.find((entry:any)=>String(entry[0])===id.split(':')[0]),name=meta?.[3]||meta?.[2]||'原諮詢項目';if(row.pastLife?.story?.replace(/[《》前世\s]/g,'').trim())lines.push(name+'的故事\n'+row.pastLife.story);if(row.answer?.trim())lines.push(name+'的回覆\n'+row.answer);}
  for(const [id,row] of Object.entries(snapshot.drafts||{}) as [string,any][]){const meta=shape.questions?.find((entry:any)=>String(entry[0])===id);if(row.answer?.trim())lines.push((meta?.[2]||'原問題')+'\n原回答：'+row.answer);}
  for(const text of Object.values(snapshot.manualSectionReplies||{}))if(typeof text==='string'&&text.trim())lines.push('原手動回覆\n'+text);
 }
 return lines.length?Array.from(new Set(lines)).join('\n\n'):'這份備份只有先前選擇與操作進度，沒有需要搬回的故事或回答；你可以直接繼續填寫。';
}
