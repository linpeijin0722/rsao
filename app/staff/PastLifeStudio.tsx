"use client";
import {useEffect,useRef,useState} from "react";
import {emptyPastLifeFields,pastLifeHasStory,type PastLifeDraft} from "@/lib/past-life-draft";

type Props={scope:string;value?:PastLifeDraft;questions:{slotIndex:number;question:string}[];relationship:boolean;questionAnswers:Record<string,string>;generate:(body:any)=>Promise<any>;onChange:(patch:Partial<PastLifeDraft>)=>void;onChoose:(key:string,text:string)=>void};
export default function PastLifeStudio({scope,value,questions,relationship,questionAnswers,generate,onChange,onChoose}:Props){
 const fields={...emptyPastLifeFields(),...value?.fields},story=value?.story||"";
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[choices,setChoices]=useState<Record<string,{options:string[];source:string}>>({});
 const current=useRef({scope,story,fields});current.current={scope,story,fields};
 useEffect(()=>{let active=true;if(!story){setBusy("source");generate({mode:"past_life_source"}).then(result=>{if(active&&!current.current.story)onChange({story:result.story||""});}).catch(e=>{if(active)setError(e instanceof Error?e.message:"故事讀取失敗");}).finally(()=>{if(active)setBusy("");});}return()=>{active=false;};},[scope]);
 const update=(key:string,text:string)=>onChange({fields:{...fields,[key]:text,...(key==='hasEvents'&&text==='沒有'?{events:''}:{})}});
 async function run(task:string,field?:string){if(busy)return;const snapshot=JSON.stringify(current.current),source=task==='story'?JSON.stringify(fields):story;setBusy(field||task);setError("");try{const result=await generate({mode:"past_life_ai",task,field,fields,story});if(snapshot!==JSON.stringify(current.current)){setError("故事或欄位已變更，請依最新內容重新產生；原稿已保留。");return;}setChoices(old=>({...old,...Object.fromEntries(result.rows.map((row:any)=>[row.key,{options:row.options,source}]))}));}catch(e){setError(e instanceof Error?e.message:"產生失敗，原稿已保留");}finally{setBusy("");}}
 function replaceStory(text:string){const history=story.trim()&&story!==text?[...(value?.previousStories||[]),story].slice(-5):value?.previousStories||[];onChange({story:text,previousStories:history});}
 function options(key:string){const row=choices[key];if(!row)return null;const stale=key==='story'?row.source!==JSON.stringify(fields):key==='overview'||key==='advice'||key.startsWith('q:')?row.source!==story:false;
  return <div className="pastLifeCandidates">{stale&&<p role="status">內容已變更，請重新產生這組候選。</p>}{row.options.map((text,index)=><button type="button" key={index} disabled={stale||Boolean(busy)||(key==='events'&&fields.hasEvents==='沒有')} onClick={()=>{if(key==='story')replaceStory(text);else if(key==='overview'||key==='advice'||key.startsWith('q:'))onChoose(key,text);else update(key,text);}}><b>選項 {index+1}</b><span>{text}</span></button>)}</div>;
 }
 const textFields=[['era','朝代'],['identity','身分'],['personality','個性'],['events','特殊事件內容']] as const;
 return <section className="pastLifeStudio" aria-label="前世故事與AI建議"><h3>先完成前世故事</h3><p>先選欄位、整理故事，再依故事產生問題回覆與今生建議。候選情節須由阿嫂確認，系統不會自行認定。</p>
  <div className="pastLifeFields">{textFields.map(([key,label])=><div key={key}><label>{label}{key==='events'?<textarea value={fields[key]} onChange={e=>update(key,e.target.value)}/>:<input value={fields[key]} onChange={e=>update(key,e.target.value)}/>}</label><button type="button" disabled={Boolean(busy)||(key==='events'&&fields.hasEvents==='沒有')} onClick={()=>void run('field',key)}>{busy===key?'產生中…':'產生可選內容'}</button>{options(key)}</div>)}
   {([['gender','性別',['男','女','其他／未明']],['marriage','是否有結親',['有結親','沒有結親','未明']],['children','是否有子女',['有子女','沒有子女','未明']],['hasEvents','是否有特殊事件',['有','沒有','未明']]] as const).map(([key,label,values])=><label key={key}>{label}<select value={fields[key]} onChange={e=>update(key,e.target.value)}><option value="">請選擇</option>{values.map(text=><option key={text}>{text}</option>)}</select></label>)}
  </div><button type="button" disabled={Boolean(busy)} onClick={()=>void run('story')}>{busy==='story'?'整理中…':'依已選欄位整理故事選項'}</button>{options('story')}
  <label className="pastLifeStoryLabel">前世故事（可直接寫入與修改）<textarea value={story} onChange={e=>onChange({story:e.target.value})} placeholder="先完成故事；多世項目請保留每一世標題與內容。"/></label>
  {!!value?.previousStories?.length&&<button type="button" onClick={()=>{const history=value.previousStories!;onChange({story:history[history.length-1],previousStories:history.slice(0,-1)});}}>復原上一版故事</button>}
  <button type="button" disabled={Boolean(busy)||!pastLifeHasStory(story)} onClick={()=>void run('replies')}>{busy==='replies'?'依故事產生中…':'依故事產生問題回覆與今生建議'}</button>
  {options('overview')&&<section><h4>綜觀今生：選入後可在下方回覆預覽修改</h4>{options('overview')}</section>}
  {relationship&&options('advice')&&<section><h4>兩人相處建議</h4>{options('advice')}</section>}
  {questions.map(q=>options('q:'+q.slotIndex)&&<section key={q.slotIndex}><h4>{q.question}</h4>{options('q:'+q.slotIndex)}<label>此題回答（可編輯）<textarea value={questionAnswers[String(q.slotIndex)]||''} onChange={e=>onChoose('q:'+q.slotIndex,e.target.value)}/></label></section>)}
  {error&&<p className="pastLifeError" role="alert">{error}</p>}{busy==='source'&&<p role="status">正在讀取文件故事…</p>}
 </section>;
}
