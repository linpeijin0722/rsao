/** Join Q/A labels only when the next nonempty line contains their content. */
export function normalizeConsultationText(value: string) {
  const lines=String(value||"").replace(/\r\n?/g,"\n").split("\n");
  const boundary=(line:string)=>/^(?:[QA]\d*\s*[:：]|(?:[^【《\n]{1,80})?[【《][^】》\n]+[】》]|備註[:：]|您好|.*(?:本身個性|的個性)$)/.test(line.trim());
  for(let i=0;i<lines.length;i++){
    if(!/^[QA]\d*\s*[:：]\s*$/.test(lines[i].trim()))continue;
    let next=i+1;while(next<lines.length&&!lines[next].trim())next++;
    if(next<lines.length&&!boundary(lines[next])){lines[i]=lines[i].trim()+lines[next].trimStart();lines.splice(i+1,next-i);}
  }
  return lines.join("\n").replace(/[ \t]+$/gm,"").replace(/\n\s*\n(?:\s*\n)+/g,"\n\n").trim();
}
export function consultationStructure(value:string){
  return normalizeConsultationText(value).split("\n").map(line=>line.trim()).map(line=>/^A\d*\s*[:：]/.test(line)?line.match(/^A\d*\s*[:：]/)![0]:line).filter(line=>/^(?:[QA]\d*\s*[:：]|[【《])/.test(line)||/(?:本身個性|的個性)$/.test(line)||/^(?:對方的紅鸞星|紅鸞星會落在|而離婚或離異|如果要姻緣)/.test(line));
}

export function consultationReturnHeadings(value:string){
  const clean=String(value).replace(/\r\n?/g,"\n").replace(/[\u200b\u200c\u200d\u2060\ufeff]/g,"");
  const collect=(pattern:RegExp)=>Array.from(clean.matchAll(pattern),match=>
   match[1].trim().replace(/[ \t\u00a0\u3000]+/g," ")+"【"+match[2].trim().replace(/[ \t\u00a0\u3000]+/g," ")+"】");
  const square=collect(/^[ \t\u00a0\u3000]*([^\n【】《》]*?)【([^】\n]+)】[ \t\u00a0\u3000]*$/gm);
  // A named main heading identifies the person/item. Standalone bracketed
  // advice in the body is prose, not an additional identity to be polished.
  const named=square.filter(heading=>!heading.startsWith("【"));
  if(named.length)return [...new Set(named)];
  if(square.length)return [square[0]];
  return collect(/^[ \t\u00a0\u3000]*([^\n【】《》]*?)《([^》\n]+)》[ \t\u00a0\u3000]*$/gm).slice(0,1);
 }

/** Format enumerated ages only; never expand ranges or change their numbers. */
export function normalizeConsultationAgeLists(value:string){
 const space='[ \t\u00a0\u3000]*',age='\\d+'+space+'歲',list=new RegExp(age+'(?:'+space+'[、，,；;]'+space+age+')+','g');
 return value.replace(list,match=>(match.match(/\d+[ \t\u00a0\u3000]*歲/g)||[]).map(part=>part.replace(/[ \t\u00a0\u3000]/g,'')).join('、')).replace(/[ \t\u00a0\u3000]+(?=\d+歲(?:[、，。；：]|$))/gm,'').replace(/(\d+歲)[ \t\u00a0\u3000]+(?=[、，。；：]|$)/gm,'$1');
}
/** Move explicit Q/A pairs together, keeping every other paragraph in place. */
export function orderConsultationQuestionPairs(value:string){
 const lines=value.split('\n'),headings=lines.map((line,index)=>({line:line.trim(),index})).filter(row=>/^[^【《\n]+【[^】]+】$/.test(row.line));
 const unique=new Set(headings.map(row=>row.line)),pairs:{start:number;end:number;number:number;scope:string;text:string}[]=[];
 for(let i=0;i<lines.length;i++){
  const question=/^Q(\d+)[ \t]*[:：]/.exec(lines[i].trim());if(!question)continue;
  let answer=i+1;while(answer<lines.length&&!/^A\d+[ \t]*[:：]/.test(lines[answer].trim())&&!/^(?:Q\d+[ \t]*[:：]|(?:[^【《\n]+)?[【《])/.test(lines[answer].trim()))answer++;
  if(answer>=lines.length||!new RegExp('^A'+question[1]+'[ \t]*[:：]').test(lines[answer].trim()))continue;
  let end=answer+1;while(end<lines.length&&!/^(?:[QA]\d+[ \t]*[:：]|(?:[^【《\n]+)?[【《]|備註[：:]|命格[：:]|(?:弱|強|中等)$)/.test(lines[end].trim()))end++;
  const owner=headings.filter(row=>row.index<i).pop();const scope=unique.size<=1?'single':owner?String(owner.index):'unassigned';
  pairs.push({start:i,end,number:Number(question[1]),scope,text:lines.slice(i,end).join('\n')});i=end-1;
 }
 const groups=new Map<string,typeof pairs>();for(const pair of pairs){const group=groups.get(pair.scope)||[];group.push(pair);groups.set(pair.scope,group);}
 const deleted=new Set<number>(),insert=new Map<number,string>();
 for(const [scope,group]of groups){if(group.length<2||scope==='unassigned'||new Set(group.map(row=>row.number)).size!==group.length)continue;
  const ordered=[...group].sort((a,b)=>a.number-b.number);if(group.every((row,index)=>row.number===ordered[index].number))continue;
  const anchor=group[group.length-1].start;for(const pair of group)for(let i=pair.start;i<pair.end;i++)deleted.add(i);insert.set(anchor,ordered.map(row=>row.text).join('\n\n'));
 }
 return normalizeConsultationText(lines.flatMap((line,index)=>insert.has(index)?[insert.get(index)!]:deleted.has(index)?[]:[line]).join('\n'));
}
export function prepareConsultationPolishText(value:string){return normalizeConsultationAgeLists(orderConsultationQuestionPairs(normalizeConsultationText(value)));}
/** Repair only a single person's name, using the current document as authority. */
export function consultationNameCorrection(source:string,selected:string){
 const expected=consultationReturnHeadings(source),actual=consultationReturnHeadings(selected);if(expected.length!==1||actual.length!==1||expected[0]===actual[0])return null;
 const parse=(heading:string)=>/^([^【]+)【([^】]+)】$/.exec(heading),current=parse(expected[0]),previous=parse(actual[0]);
 if(!current||!previous||current[2]!==previous[2]||/[&＆、]/.test(current[1]+previous[1]))return null;
 let changed=false;const content=selected.replace(/^[ \t\u00a0\u3000]*[^\n【】《》]+【[^】\n]+】[ \t\u00a0\u3000]*$/gm,line=>{if(consultationReturnHeadings(line)[0]!==actual[0])return line;changed=true;return expected[0];});
 return changed?{previousName:previous[1],currentName:current[1],itemLabel:current[2],content}:null;
}
