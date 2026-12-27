const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript');
function load(file,imports,globals={}){const c={exports:{},require:name=>{if(name in imports)return imports[name];throw Error(name)},Date,Intl,...globals};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,c);return c.exports;}
const lunar=load('lib/lunar-profile.ts',{});
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node==='string'||typeof node==='number')return String(node);if(Array.isArray(node))return node.map(text).join('');return text(node.props?.children);}
function nodes(tree,predicate,result=[]){if(!tree||typeof tree!=='object')return result;if(Array.isArray(tree)){tree.forEach(child=>nodes(child,predicate,result));return result;}if(predicate(tree))result.push(tree);nodes(tree.props?.children,predicate,result);return result;}
function harness(fetcher=async()=>{throw Error('Network forbidden in UI test')}){
 let index=0,tree;const slots=[],calls=[],saved=[];
 const hooks={useState(initial){const slot=index++;if(!(slot in slots))slots[slot]=typeof initial==='function'?initial():initial;return [slots[slot],value=>{slots[slot]=typeof value==='function'?value(slots[slot]):value}]},useRef(initial){const slot=index++;if(!(slot in slots))slots[slot]={current:initial};return slots[slot]},useEffect(){},useId(){return 'preview-edit'}};
 const customer={id:'demo-user',full_name:'示範用戶',gender:'男',phone:'0900000000',full_address:'範例地址',birth_date:'1980-01-01',...lunar.lunarProfile('1980-01-01'),birth_shichen:'午時（11:00–12:59）',line_display_name:'LINE 示範用戶'};
 const component=load('app/staff/CustomerEdit.tsx',{'react':hooks,'react-dom':{createPortal:node=>node},'react/jsx-runtime':require('react/jsx-runtime'),'@/lib/lunar-profile':lunar,'./customer-edit.module.css':{default:new Proxy({},{get:(_,key)=>'custPreview_'+String(key)})}},{document:{body:{}},fetch:async(...args)=>{calls.push(args);return fetcher(...args)}}).default;
 function render(){index=0;tree=component({customer,onSaved:profile=>saved.push(profile)});return tree;}
 function all(predicate){render();return nodes(tree,predicate);}
 function button(label){const found=all(node=>node.type==='button'&&text(node)===label)[0];if(!found)throw Error('Button missing: '+label);return found;}
 function change(key,value){const field=all(node=>['input','select'].includes(node.type)&&String(node.props.id).endsWith('-'+key))[0];if(!field)throw Error('Field missing: '+key);field.props.onChange({target:{value}});render();}
 function submit(){const form=all(node=>node.type==='form')[0];return form.props.onSubmit({preventDefault(){}});}
 function open(){button('編輯用戶資料').props.onClick();render();}
 render();return {render,all,button,change,submit,open,calls,saved,customer,text:()=>text(render())};
}
module.exports={harness,text,nodes,lunar};
