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
 const lines:string[]=[];function visit(node:any,path:string){if(typeof node==='string'&&node.trim())lines.push(path+'：'+node);else if(node&&typeof node==='object')for(const [key,entry]of Object.entries(node))if(!['documentShape','accessToken'].includes(key))visit(entry,path?path+' / '+key:key);}
 visit(value,'');return lines.join('\n\n');
}
