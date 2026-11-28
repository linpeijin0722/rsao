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
export const personalityGroups=[
{label:'待人熱心',options:['看到別人有需要，都會主動去幫忙','很開朗，有一點樂天派','為人很海派，不會斤斤計較','人緣很好，跟誰都能聊上兩句','其實心裡很渴望被肯定','總是把別人的事擺第一，卻忘了照顧自己']},
{label:'重情體貼',options:['會留意身邊人的心情','答應別人的事自己都會放在心上','對家人很照顧，也很念舊','相處時願意退一步體諒別人','其實很怕讓重要的人失望','受了委屈也常不說，怕破壞關係']},
{label:'做事認真',options:['交代的工作會仔細做到好','手腳勤快，閒不下來','做事之前會先想清楚','遇到不懂的事願意學','很希望自己的努力被看見','常對自己要求太高，做不好就會自責']},
{label:'樂觀隨和',options:['遇事會往好處想','不太喜歡跟人爭','很多事情想一想就放下了','相處隨和，願意聽別人說','有時用笑容帶過，其實心裡有遺憾','怕麻煩到別人，有事常自己扛']},
{label:'內斂謹慎',options:['跟熟人才比較有話聊','做事會先觀察，不急著表態','遇事會先冷靜想想','花錢會精打細算','其實很需要安全感才敢信任別人','心裡有事不太會說，習慣自己消化']},
{label:'有主見又好強',options:['喜歡自己作主，做事有自己的步調','認定目標就會努力去做','有責任感，遇事願意承擔','不太能接受別人一直管自己','很在意自己的能力有沒有被看重','怕被看輕，有時嘴硬不願認輸']},
{label:'心思敏感',options:['很容易察覺別人的情緒','說話做事會顧慮別人的感受','容易替別人擔心','別人的一句話會想很久','其實很在意自己是否被接納','心裡不安時會先懷疑別人，怕再受傷']},
{label:'急躁較真',options:['想到事情就想趕快做好','遇到不公平的事會直接說','做事急，有時沒有耐心解釋','認定的事不容易改變','其實很怕事情失去掌握','有時越在意越說得重，事後又覺得後悔']}
];

function escapeChoice(value:string){return value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
export function hasPastLifeTrait(value:string,trait:string){return new RegExp('(?:^|[、\n])'+escapeChoice(trait)+'(?=[、\n]|$)').test(value);}
export function togglePastLifeTrait(value:string,trait:string){if(hasPastLifeTrait(value,trait))return value.replace(new RegExp('(^|[、\n])'+escapeChoice(trait)+'(?=[、\n]|$)','g'),'$1').replace(/、{2,}/g,'、').replace(/^[、\n]+|[、\n]+$/g,'');return [value.trim(),trait].filter(Boolean).join(value.includes('因為是女娃，不受家裡待見')?'\n':'、');}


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

export const femaleBirthCause='因為是女娃，不受家裡待見';
export const birthMindChoices=['造成自己容易自卑的心性','造成自己容易過度討好的心性','造成自己充滿防備心','讓自己凡事都想靠自己'];
export function groupChoiceLine(value:string,label:string){return value.split('\n').find(line=>line===label||line.startsWith(label+'，'))||'';}
export function toggleChoiceGroup(value:string,label:string){const lines=value.split('\n').filter(Boolean),found=Boolean(groupChoiceLine(value,label));return (found?lines.filter(line=>line!==label&&!line.startsWith(label+'，')):[...lines,label]).join('\n');}
export function toggleChoiceDetail(value:string,label:string,detail:string,choices:readonly string[]){const line=groupChoiceLine(value,label),selected=choices.filter(option=>line.includes(option)),next=selected.includes(detail)?selected.filter(option=>option!==detail):[...selected,detail],replacement=label+(next.length?'，'+next.join('；'):'');const lines=value.split('\n').filter(row=>row&&row!==label&&!row.startsWith(label+'，'));return [...lines,replacement].join('\n');}
export function historicalBirthChoices(gender:string){return gender==='女'?['父母疼愛自己，也願意教導自己','家裡讓自己識字學藝',femaleBirthCause,'家境清苦，從小幫忙家務','父母想把自己送養或賣掉']:gender==='男'?['是家中老來得子，備受父母寵愛','家裡願意栽培自己讀書求取功名','自幼受父母疼愛，也被寄予厚望','家境清苦，年幼便幫忙家計','父母管教嚴格，常要求自己出人頭地']:pastLifeExperienceChoices.birth;}
export function historicalMarriageChoices(gender:string){return gender==='男'?['對妻子疼愛有加','願意分擔家計，也照顧妻兒','夫妻彼此體諒，家中相處和睦','喜歡酒色歡場','對妻子沒有善待','夫妻爭執，造成許多家庭紛爭','後來又納妾，家中常有爭執']:gender==='女'?['丈夫對自己疼愛有加','丈夫會維護自己，不讓外人欺負','丈夫顧念家計，也願意照顧妻兒','丈夫喜歡酒色歡場','丈夫常在外流連，讓自己獨守空閨','丈夫對自己冷淡，夫妻時常爭執','丈夫後來納妾，家中多了紛爭']:pastLifeExperienceChoices.spouseRelation;}
