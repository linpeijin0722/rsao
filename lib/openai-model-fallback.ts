// Only switch models for model retirement / access errors, never for billing or invalid input.
const unavailableModels=new Set<string>();
const retired=/^gpt-5-mini(?:-2025-08-07)?$/;
export function openAIModelCandidates(preferred:string){
 const configured=(process.env.OPENAI_FALLBACK_MODELS||'gpt-6.1-terra,gpt-6-luna').split(',').map(value=>value.trim()).filter(Boolean);
 return [...new Set([preferred.trim(),...configured])].filter(model=>model&&!retired.test(model)&&!unavailableModels.has(model));
}
export async function fetchOpenAIWithFallback(url:string,init:RequestInit):Promise<Response>{
 const original=JSON.parse(String(init.body||'{}'));
 const models=openAIModelCandidates(String(original.model||'gpt-6.1-terra'));
 if(!models.length)throw Error('目前設定的 AI 模型皆已停用或無法存取，請更新備援模型設定；原稿已保留');
 let last:Response|undefined;
 for(const model of models){
  const response=await fetch(url,{...init,body:JSON.stringify({...original,model,...(!original.reasoning&&/^gpt-6/.test(model)?{reasoning:{effort:"low"}}:{})})});
  if(response.ok)return response;
  let error:any;try{error=(await response.clone().json()).error||{}}catch{return response}
  const message=String(error.message||'');
  const modelFailure=[400,403,404,410].includes(response.status)&&(error.code==='model_not_found'||error.code==='model_deprecated'||error.code==='model_not_available'||/model.{0,120}(?:deprecated|decommissioned|retired|does not exist|not available|no longer available)/i.test(message));
  if(!modelFailure)return response;
  unavailableModels.add(model);last=response;
 }
 return last!;
}
