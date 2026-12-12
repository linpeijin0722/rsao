export type QuickReplyDocumentItem={documentOrder:number;itemCode:string;profileName:string};
export function quickReplyDocumentItems(plain:string):QuickReplyDocumentItem[]{
 const markers=Array.from(plain.matchAll(/項目\s*\d+\s*[（(]共\s*\d+\s*個項目[）)]/g));
 if(!markers.length){
  const name=Array.from(plain.matchAll(/^[ \t]*([^\n【《]+)[【《]前世(?:因果)?[】》][ \t\u00a0\u3000]*$/gm));
  return name.map(match=>({documentOrder:match.index||0,itemCode:plain.slice(0,match.index).includes('與他人前世關係')?'past-life-relationship':'past-life-personal',profileName:match[1].trim()}));
 }
 return markers.flatMap((marker,index)=>{
  const start=marker.index||0,page=plain.slice(start,markers[index+1]?.index??plain.length);
  const title=page.slice(marker[0].length).trim().split('\n')[0];
  if(!/前世因果/.test(title))return [];
  const name=Array.from(page.matchAll(/^[ \t]*([^\n【《]+)[【《]前世(?:因果)?[】》][ \t\u00a0\u3000]*$/gm),match=>match[1].trim());
  const names=[...new Set(name)];
  if(names.length!==1)throw Error('無法核對 Google 文件的前世因果項目姓名，請確認項目標題');
  return [{documentOrder:start,itemCode:/與他人前世關係/.test(title)?'past-life-relationship':'past-life-personal',profileName:names[0]}];
 });
}
export function orderQuickReplySections<T extends {documentOrder?:number}>(sections:T[]):T[]{
 return sections.map((entry,index)=>({entry,index})).sort((a,b)=>(a.entry.documentOrder??Number.MAX_SAFE_INTEGER)-(b.entry.documentOrder??Number.MAX_SAFE_INTEGER)||a.index-b.index).map(row=>row.entry);
}
