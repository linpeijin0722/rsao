export type PastLifeFields={era:string;gender:string;identity:string;marriage:string;children:string;personality:string;hasEvents:string;events:string;death?:string;deathAge?:string;birth?:string;growth?:string;career?:string;spouseRelation?:string;marriedLife?:string;spousePersonality?:string;sons?:string;daughters?:string};
export type PastLifeDraft={fields:PastLifeFields;autoStories?:Record<string,string>;autoReplies?:Record<string,string>;autoFields?:Record<string,Record<string,string>>;lifeFields?:Record<string,PastLifeFields>;story:string;previousStories?:string[]};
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

export const pastLifeExperienceChoices={birth:['父母疼愛自己','不受父母待見','家裡願意給資源栽培','家境清苦要幫忙家計','父母對自己要求嚴格','家裡有想把自己賣掉'],growth:['不接受父母的安排','離開家鄉外出打拼','留在家裡幫忙','遇到願意教導自己的老師','得到他人引薦','靠自己慢慢摸索'],career:['工作做得順手','做事得人信任','受到大家愛戴','有貴人願意提攜','工作上遭到排擠','後來失去原本職務'],events:['因結交不當朋友而被牽連','遭人舉報而失去職務','遇到困難時有人伸出援手','曾有一段受人看好的日子','後來名聲與信任慢慢流失','家庭成為自己的依靠'],spouseRelation:['對自己疼愛有加','會保護自己不受外人欺負','有佔有慾而且比較霸道','對自己溫柔體貼','彼此常常互不理解','對方的管束讓自己受不了'],marriedLife:['婚後把心思放在照顧家庭','婚後仍在外面工作','希望孩子過安穩的日子','有時懷念以前的工作機會','婚後有些鬱鬱寡歡','家庭相處安穩']};

// A document heading is a boundary, not a consultation answer.
export function safeQuestionAnswer(value:string){const lines=String(value||'').split('\n'),out:string[]=[];for(const line of lines){if(/^[ \t]*(?:(?:[^\n【《]{0,80})[【《](?:前世因果|前世|前前世|前前前世|綜觀今生|兩人相處建議)[】》]|Q\d+[ \t]*[:：]|項目[ \t]*\d+)/.test(line))break;out.push(line);}return out.join('\n').trim();}

export function formatPastLifeStory(text:string,gender:string){
 const spouse=gender==='女'?'丈夫':gender==='男'?'妻子':'配偶';
 let value=text.replace(/我們有/g,'與'+spouse+'有').replace(/我們/g,'自己與'+spouse).replace(/(?<!自)我/g,'自己').replace(/[，、；;]?孩子們?讓家(?:裡)?更熱鬧[。；;]?/g,'。').replace(/\r/g,'').trim();
 const blocks=value.split(/\n[ \t]*\n|\n/).map(part=>part.trim()).filter(Boolean),out:string[]=[];
 for(const block of blocks){const sentences=block.match(/[^。！？!?]+[。！？!?]*/g)||[block];let paragraph='';for(const sentence of sentences){if(paragraph.length>=130){out.push(paragraph.trim());paragraph='';}paragraph+=sentence;}if(paragraph.trim())out.push(paragraph.trim());}
 return out.join('\n\n');
}

export const pastLifeEventsMarker='〔完整特殊事件原文〕';
export function restorePastLifeEvents(generated:string,events:string){if(!events.trim())return generated;const count=generated.split(pastLifeEventsMarker).length-1;if(count===1)return generated.replace(pastLifeEventsMarker,()=>events);if(count===0&&generated.includes(events))return generated;throw Error('生成結果未完整保留特殊事件，原故事未變更，請重新生成。');}

export function normalizeStoryNarrator(text:string,gender:string){const spouse=gender==='女'?'丈夫':gender==='男'?'妻子':'配偶';return text.replace(/我們有/g,'與'+spouse+'有').replace(/我們/g,'自己與'+spouse).replace(/(?<!自)我/g,'自己').replace(/(別人交代的事)自己會/g,'$1自己都會');}
const negativeQuickChoices=new Set(['有佔有慾','個性強勢','比較霸道','沉默寡言','不太會拒絕別人','對不熟的人比較有戒心','認定的事不容易改變','怕麻煩到別人','做決定常想很久','不高興會放在心裡','別人的一句話會想很久','心裡有事不太會說','做事比較急','容易替別人擔心','情緒來得快也去得快','在意別人怎麼看自己','有一點好強不服輸','不受父母待見','家境清苦要幫忙家計','父母對自己要求嚴格','家裡有想把自己賣掉','不接受父母的安排','工作上遭到排擠','後來失去原本職務','因結交不當朋友而被牽連','遭人舉報而失去職務','後來名聲與信任慢慢流失','有佔有慾而且比較霸道','彼此常常互不理解','對方的管束讓自己受不了','有時懷念以前的工作機會','婚後有些鬱鬱寡歡']);
export function sortPastLifeChoices(choices:readonly string[]){return [...choices].sort((a,b)=>Number(negativeQuickChoices.has(a))-Number(negativeQuickChoices.has(b)));}
export function replyGroupOpen(expanded:string){return expanded==='replies';}
