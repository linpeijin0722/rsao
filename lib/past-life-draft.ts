export type PastLifeFields={era:string;gender:string;identity:string;marriage:string;children:string;personality:string;hasEvents:string;events:string;death?:string;deathAge?:string;spousePersonality?:string;sons?:string;daughters?:string};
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
export const personalityGroups=[{label:'待人相處',options:['待人熱心','很會替別人著想','對人親切好相處','答應別人的事會放在心上','有話會直接說','跟熟人才比較有話聊','不太會拒絕別人','喜歡幫忙照顧人','對不熟的人比較有戒心','重感情也念舊']},{label:'做事態度',options:['做事認真','手腳勤快閒不下來','事情會仔細確認','做事有自己的步調','想到就會去做','遇事會先想清楚','認定的事不容易改變','怕麻煩到別人','對自己要求比較高','做決定常想很久']},{label:'情緒表達',options:['脾氣溫和','遇事比較想得開','不高興會放在心裡','別人的一句話會想很久','心裡有事不太會說','做事比較急','嘴硬但心很軟','容易替別人擔心','情緒來得快也去得快','遇到事情會先冷靜想想']},{label:'在意的事情',options:['把家人放在心上','希望日子過得安穩','很重視說到做到','喜歡自己作主','不喜歡被管太多','花錢會精打細算','希望自己的努力被看見','不太喜歡跟人爭','在意別人怎麼看自己','有一點好強不服輸']}];

export function togglePastLifeTrait(value:string,trait:string){const values=value.split(/[、，,\n]/).map(x=>x.trim()).filter(Boolean);return (values.includes(trait)?values.filter(x=>x!==trait):[...values,trait]).join('、');}

// Consistent editorial age bands confirmed by the user.
export function pastLifeDeathEnding(age:string){
 if(!String(age||'').trim())return '';
 if(!/^\d{1,3}$/.test(String(age))||Number(age)>150)throw Error('幾歲過世請填入0至150的整數');
 const years=Number(age),term=years<20?'早夭':years<60?'得年':years<80?'享年':'享壽';
 return term+years+'歲';
}
export function applyPastLifeDeathAge(text:string,age:string){const ending=pastLifeDeathEnding(age);if(!ending)return text.trim();let result=text.trim().replace(/(?:早夭|得年|享年|享壽)[ \t]*\d{1,3}[ \t]*歲/g,ending);if(!new RegExp(ending+'[。！!\s]*$').test(result))result=result.replace(/[。；;\s]+$/,'')+'。'+ending+'。';return result;}

export function cleanPastLifeGeneratedText(text:string){return text.replace(/(?:[（(]\s*)?供阿嫂參考[，,、；;\s]*不代表已查證[。.!！]?(?:\s*[）)])?/g,'').trim();}
