export type PastLifeFields={era:string;gender:string;identity:string;marriage:string;children:string;personality:string;hasEvents:string;events:string;death?:string;spousePersonality?:string;sons?:string;daughters?:string};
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

export const spouseTraits={male:['賢慧','溫柔體貼','勤儉持家','有佔有慾','個性強勢','獨立有主見'],female:['疼愛自己','溫柔體貼','有責任感','比較霸道','沉默寡言','重視事業']};
export const personalityGroups=[{label:'待人相處',options:['親切','熱心','體貼','重情義','善於溝通','慢熟','內向','外向','直率','有戒心']},{label:'做事態度',options:['勤勞','細心','負責','務實','果斷','謹慎','積極','隨性','固執','優柔寡斷']},{label:'情緒表達',options:['溫和','樂觀','冷靜','敏感','急躁','多慮','壓抑情緒','喜怒分明','容易心軟','情緒起伏大']},{label:'價值與需求',options:['重視家庭','追求自由','重視承諾','有企圖心','安於平淡','重視安全感','好勝','節儉','知足','重視尊嚴']}];
export function togglePastLifeTrait(value:string,trait:string){const values=value.split(/[、，,\n]/).map(x=>x.trim()).filter(Boolean);return (values.includes(trait)?values.filter(x=>x!==trait):[...values,trait]).join('、');}
