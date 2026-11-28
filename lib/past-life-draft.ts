export type PastLifeFields={era:string;gender:string;identity:string;marriage:string;children:string;personality:string;hasEvents:string;events:string};
export type PastLifeDraft={fields:PastLifeFields;lifeFields?:Record<string,PastLifeFields>;story:string;previousStories?:string[]};
export const emptyPastLifeFields=():PastLifeFields=>({era:"",gender:"",identity:"",marriage:"",children:"",personality:"",hasEvents:"",events:""});

export function pastLifeHasStory(value:string){return value.replace(/^[ \t]*[【《](前前前世|前前世|前世)[】》][ \t]*$/gm,'').replace(/[\s\u00a0\u200b\u2060]/g,'').length>=12;}
export function pastLifeAdviceParts(answer:string){
 const extract=(label:string)=>new RegExp('(?:^|\\n)[【《]'+label+'[】》][ \t]*\\n?([\\s\\S]*?)(?=\\n[【《](?:綜觀今生|兩人相處建議)[】》]|$)').exec(answer)?.[1]?.trim()||'';
 return {overview:extract('綜觀今生')||(!/[【《](?:綜觀今生|兩人相處建議)[】》]/.test(answer)?answer.trim():''),advice:extract('兩人相處建議')};
}
export function mergePastLifeAdvice(answer:string,key:string,text:string){const parts=pastLifeAdviceParts(answer);if(key==='overview')parts.overview=text;else parts.advice=text;return [parts.overview?'《綜觀今生》\n'+parts.overview:'',parts.advice?'《兩人相處建議》\n'+parts.advice:''].filter(Boolean).join('\n\n');}

export function lifeStoryPart(story:string,life:string){const parts=story.split(/(?=^[ \t]*[【《](?:前前前世|前前世|前世)[】》])/m);return parts.find(part=>new RegExp('^[ \t]*[【《]'+life+'[】》]').test(part))?.replace(/^[ \t]*[【《][^】》]+[】》][ \t]*\n?/,'').trim()||(life==='前世'&&!/[【《](?:前前前世|前前世|前世)[】》]/.test(story)?story:'');}
export function replaceLifeStory(story:string,life:string,text:string){const clean=text.replace(/^[ \t]*[【《](?:前前前世|前前世|前世)[】》][ \t]*\n?/gm,'').trim();const parts=story.split(/(?=^[ \t]*[【《](?:前前前世|前前世|前世)[】》])/m);const index=parts.findIndex(part=>new RegExp('^[ \t]*[【《]'+life+'[】》]').test(part));const replacement='《'+life+'》\n'+clean;if(index>=0)parts[index]=replacement;else if(life==='前世'&&!/[【《](?:前前前世|前前世|前世)[】》]/.test(story))return replacement;else parts.push(replacement);return parts.filter(part=>part.trim()).map(part=>part.trim()).join('\n\n');}
