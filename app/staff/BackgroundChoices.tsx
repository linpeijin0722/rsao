"use client";
import {useState} from 'react';
import {type BackgroundChoice,visibleBackgroundChoices,backgroundSentence,toggleBackgroundSentence} from '@/lib/past-life-background';
export default function BackgroundChoices({nodes,gender,value,onChange}:{nodes:BackgroundChoice[];gender:string;value:string;onChange:(value:string)=>void}){
 const [opened,setOpened]=useState<string[]>([]);
 function level(rows:BackgroundChoice[],path:BackgroundChoice[],depth:number){const active=opened[depth],selected=rows.find(row=>row.label===active);return <div className={depth?'pastLifeTreeChildren':'pastLifeTreeRoot'}><div className="pastLifeTraitChoices">{rows.map(node=>{const next=[...path,node],text=backgroundSentence(next),chosen=value.split('\n').includes(text);return <button type="button" key={node.label} aria-pressed={node.children?undefined:chosen} aria-expanded={node.children?active===node.label:undefined} onClick={()=>node.children?setOpened([...opened.slice(0,depth),...(active===node.label?[]:[node.label])]):onChange(toggleBackgroundSentence(value,text))}>{node.label}</button>;})}</div>{selected?.children&&level(selected.children,[...path,selected],depth+1)}</div>;}
 return level(visibleBackgroundChoices(nodes,gender),[],0);
}
