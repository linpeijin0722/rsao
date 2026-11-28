"use client";
import {useEffect,useRef,useState} from "react";
import {emptyPastLifeFields,spouseTraits,personalityGroups,togglePastLifeTrait,pastLifeHasStory,lifeStoryPart,replaceLifeStory,type PastLifeDraft} from "@/lib/past-life-draft";

type Props={scope:string;value?:PastLifeDraft;questions:{slotIndex:number;question:string}[];relationship:boolean;questionAnswers:Record<string,string>;generate:(body:any)=>Promise<any>;onChange:(patch:Partial<PastLifeDraft>)=>void;onChoose:(key:string,text:string)=>void};
export default function PastLifeStudio({scope,value,questions,relationship,questionAnswers,generate,onChange,onChoose}:Props){
 const [life,setLife]=useState("前世"),[lives,setLives]=useState<string[]>(["前世"]);
 const fields={...emptyPastLifeFields(),...(value?.lifeFields?.[life]||(life==="前世"?value?.fields:undefined))},story=value?.story||"";
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[choices,setChoices]=useState<Record<string,{options:string[];source:string}>>({});
 const current=useRef({scope,story,fields,life});current.current={scope,story,fields,life};
 useEffect(()=>{let active=true;{setBusy("source");generate({mode:"past_life_source"}).then(result=>{if(active){const found=Array.from(String(result.story||'').matchAll(/^[ \t]*[【《](前前前世|前前世|前世)[】》]/gm),m=>m[1]);const allowed=Array.from(new Set(found.length?found:['前世']));setLives(allowed);setLife(old=>allowed.includes(old)?old:allowed[0]);if(!current.current.story)onChange({story:result.story||""});}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"故事讀取失敗");}).finally(()=>{if(active)setBusy("");});}return()=>{active=false;};},[scope]);
 const update=(key:string,text:string)=>onChange({lifeFields:{...value?.lifeFields,[life]:{...fields,[key]:text}},...(life==='前世'?{fields:{...fields,[key]:text}}:{})});
 async function run(task:string,field?:string){if(busy)return;const snapshot=JSON.stringify(current.current),source=task==='story'?JSON.stringify([life,fields]):story;setBusy(field||task);setError("");try{const result=await generate({mode:"past_life_ai",task,field,fields,life,story:task==='story'?lifeStoryPart(story,life):story});if(snapshot!==JSON.stringify(current.current)){setError("故事或欄位已變更，請依最新內容重新產生；原稿已保留。");return;}setChoices(old=>({...old,...Object.fromEntries(result.rows.map((row:any)=>[row.key,{options:row.options,source}]))}));}catch(e){setError(e instanceof Error?e.message:"產生失敗，原稿已保留");}finally{setBusy("");}}
 function replaceStory(text:string){const history=story.trim()&&story!==text?[...(value?.previousStories||[]),story].slice(-5):value?.previousStories||[];onChange({story:text,previousStories:history});}
 function options(key:string){const row=choices[key];if(!row)return null;const stale=key==='story'?row.source!==JSON.stringify([life,fields]):key==='overview'||key==='advice'||key.startsWith('q:')?row.source!==story:false;
  return <div className="pastLifeCandidates">{stale&&<p role="status">內容已變更，請重新產生這組候選。</p>}{row.options.map((text,index)=><button type="button" key={index} disabled={stale||Boolean(busy)||(key==='events'&&fields.hasEvents==='沒有')} onClick={()=>{if(key==='story')replaceStory(replaceLifeStory(story,life,text));else if(key==='overview'||key==='advice'||key.startsWith('q:'))onChoose(key,text);else update(key,text);}}><b>選項 {index+1}</b><span>{text}</span></button>)}</div>;
 }
 const married=['是','有','有結親'].includes(fields.marriage),hasChildren=['是','有','有子女'].includes(fields.children),spouse=fields.gender==='男'?'妻子':fields.gender==='女'?'丈夫':'配偶';
 const chips=(key:string,values:readonly string[])=><div className="pastLifeTraitChoices">{values.map(text=><button type="button" key={text} aria-pressed={String(fields[key as keyof typeof fields]||'').split('、').includes(text)} onClick={()=>update(key,togglePastLifeTrait(String(fields[key as keyof typeof fields]||''),text))}>{text}</button>)}</div>;
 return <section className="pastLifeStudio" aria-label="前世故事與AI建議"><h3>1. 填寫故事資料</h3><p>先填已確認的資料，再生成故事；空白欄位不會自行補寫。</p>
 <label>填寫哪一世<select value={life} onChange={e=>{setLife(e.target.value);setError('');}} disabled={Boolean(busy)}>{lives.map(name=><option key={name}>{name}</option>)}</select></label>
 <details className="pastLifeInputPanel" open><summary>《{life}》資料</summary><div className="pastLifeFields">
 <label>朝代<input value={fields.era} onChange={e=>update('era',e.target.value)}/></label>
 <label>性別<select value={fields.gender} onChange={e=>update('gender',e.target.value)}><option value="">請選擇</option>{['男','女','其他／未明'].map(text=><option key={text}>{text}</option>)}</select></label>
 <label className="pastLifeFullRow">身分<input value={fields.identity} onChange={e=>update('identity',e.target.value)}/></label>
 <section className="pastLifeFamilyBlock"><h4>婚姻</h4><label>是否有結親<select value={['有結親','有'].includes(fields.marriage)?'是':['沒有結親','沒有'].includes(fields.marriage)?'否':fields.marriage} onChange={e=>update('marriage',e.target.value)}><option value="">請選擇</option>{['是','否','未明'].map(text=><option key={text}>{text}</option>)}</select></label>
 {married&&<div className="pastLifeDependent"><label>{spouse}個性<input value={fields.spousePersonality||''} onChange={e=>update('spousePersonality',e.target.value)} placeholder="選下方個性，或自行補充"/></label>{chips('spousePersonality',fields.gender==='男'?spouseTraits.male:fields.gender==='女'?spouseTraits.female:[])}</div>}</section>
 <section className="pastLifeFamilyBlock"><h4>子女</h4><label>是否有子女<select value={['有子女','有'].includes(fields.children)?'是':['沒有子女','沒有'].includes(fields.children)?'否':fields.children} onChange={e=>update('children',e.target.value)}><option value="">請選擇</option>{['是','否','未明'].map(text=><option key={text}>{text}</option>)}</select></label>
 {hasChildren&&<div className="pastLifeDependent pastLifeFamilyRow"><label>男孩人數<input type="number" min="0" step="1" value={fields.sons||''} onChange={e=>update('sons',e.target.value)}/></label><label>女孩人數<input type="number" min="0" step="1" value={fields.daughters||''} onChange={e=>update('daughters',e.target.value)}/></label></div>}</section>
 <div className="pastLifeFullRow"><label>個性<textarea value={fields.personality} onChange={e=>update('personality',e.target.value)} placeholder="可複選，也可自行輸入"/></label>{personalityGroups.map(group=><details key={group.label}><summary>{group.label}（10項）</summary>{chips('personality',group.options)}</details>)}</div>
 <label>特殊事件內容<textarea value={fields.events} onChange={e=>update('events',e.target.value)}/></label>
 </div><button type="button" disabled={Boolean(busy)||!Object.values(fields).some(v=>String(v||'').trim())} onClick={()=>void run('story')}>{busy==='story'?'生成中…':'確定生成《'+life+'》內容'}</button>{options('story')}</details>
  <h3>2. 確認故事</h3><label className="pastLifeStoryLabel">前世故事（可直接寫入與修改）<textarea value={story} onChange={e=>onChange({story:e.target.value})} placeholder="先完成故事；多世項目請保留每一世標題與內容。"/></label>
  {!!value?.previousStories?.length&&<button type="button" onClick={()=>{const history=value.previousStories!;onChange({story:history[history.length-1],previousStories:history.slice(0,-1)});}}>復原上一版故事</button>}
  <h3>3. 回答用戶問題</h3><p>依 Google 文件題目逐題顯示。生成後請逐題選入，最後按寫入才會更新諮詢單。</p>
  <button type="button" disabled={Boolean(busy)||!pastLifeHasStory(story)} onClick={()=>void run('replies')}>{busy==='replies'?'依故事產生中…':'依故事內容產生回覆'}</button>
  {questions.map((q,index)=><section key={q.slotIndex}><h4>問題{index+1}：{q.question}</h4>{options('q:'+q.slotIndex)}<label>此題回答（可編輯）<textarea value={questionAnswers[String(q.slotIndex)]||''} onChange={e=>onChoose('q:'+q.slotIndex,e.target.value)}/></label></section>)}
  {options('overview')&&<section><h4>綜觀今生：選入後可在下方回覆預覽修改</h4>{options('overview')}</section>}
  {relationship&&options('advice')&&<section><h4>兩人相處建議</h4>{options('advice')}</section>}
  {error&&<p className="pastLifeError" role="alert">{error}</p>}{busy==='source'&&<p role="status">正在讀取文件故事…</p>}
 </section>;
}
