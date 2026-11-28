export type BackgroundChoice={label:string;value?:string;gender?:'男'|'女';children?:BackgroundChoice[]};
const leaf=(label:string,value?:string,gender?:'男'|'女'):BackgroundChoice=>({label,value:value??label,gender});
const branch=(label:string,value:string,children:BackgroundChoice[]):BackgroundChoice=>({label,value,children});
export function birthBackgroundChoices(gender:string):BackgroundChoice[]{return [
 branch('父母疼愛','自幼受到父母疼愛',[leaf('細心照顧','父母細心照顧自己'),leaf('願意栽培','家裡願意給資源栽培自己'),leaf('管教嚴格','雖受疼愛，父母仍管教嚴格'),leaf('過於溺愛','父母過於溺愛，讓自己養成嬌縱的性子'),leaf('老來得子','自己是家中老來得子，備受寵愛','男')]),
 branch('不受家裡待見',gender==='女'?'因為是女娃，不受家裡待見':'從小不受家裡待見',[leaf('容易自卑','造成自己容易自卑的心性'),leaf('過度討好','造成自己容易過度討好的心性'),leaf('充滿防備','造成自己充滿防備心'),leaf('凡事靠自己','讓自己凡事都想靠自己')]),
 branch('書香門第','出身書香門第',[
 branch('出身背景','',[leaf('京官之家','父親是朝中的清流文官'),leaf('地方大員','父親在地方任官'),leaf('武將世家','出身武將世家'),leaf('沒落貴族','家族雖有爵位，卻已無實權')]),
 branch('幼年遭遇','',[leaf('嚴格家教','自幼家教嚴格，讀書習禮'),leaf('讀四書五經','自幼研讀四書五經'),leaf('琴棋書畫','家裡教自己琴棋書畫'),leaf('父親遭貶','父親遭貶官流放，家道中落'),leaf('庶出受壓','自己是庶出，時常受到嫡母打壓'),leaf('隨父遷徙','隨父親赴任，幼年常四處遷徙')])]),
 branch('富商豪強','出身富商或地方豪強之家',[
 branch('出身背景','',[leaf('鹽商茶商','家裡經營鹽茶生意'),leaf('官商往來','家中經商，與官府多有利益往來'),leaf('海商商隊','家裡經營海商或遠途商隊'),leaf('大地主','家裡田連阡陌，是地方大地主'),leaf('錢莊當鋪','家裡經營錢莊或當鋪')]),
 branch('幼年遭遇','',[leaf('捐官求名','家裡因商賈身分受輕視，想藉捐官求取功名'),leaf('學習經商','自幼學算盤，跟著家人經商'),leaf('遭勒索破產','家裡遭山賊或官府勒索，後來破產'),leaf('被安排聯姻','被家裡安排與官宦或商家聯姻')])]),
 branch('平民溫飽','出身小康溫飽的平民之家',[
 branch('家中生計','',[leaf('自耕農','家裡有田有地，靠耕作維生'),branch('手工人家','',[leaf('鐵匠','家裡以打鐵維生'),leaf('木匠','家裡以木工維生'),leaf('織布','家裡以織布維生')]),branch('小商人家','',[leaf('城鎮小販','家人在城鎮做小販維生'),leaf('茶館掌櫃','家裡經營茶館')]),branch('行醫教書','',[leaf('江湖郎中','家人以行醫維生'),leaf('教書先生','家人以教書維生')])]),
 branch('幼年遭遇','',[leaf('安穩長大','安穩長大，後來承接家業'),leaf('天災失產','家裡遇上蝗災或旱災，逐漸變成貧農'),leaf('徭役兵役','年少時被徵召服徭役或兵役'),leaf('拜師學藝','拜入地方武館或師門學藝')])]),
 branch('家境清苦','家境清苦',[
 branch('被父母賣掉','自己被父母賣掉',[leaf('富貴人家','賣到富貴人家當丫鬟','女'),leaf('書僮小廝','賣到富貴人家當書僮或小廝','男'),leaf('戲班賣藝','被賣進戲班，學唱戲或賣藝'),leaf('青樓','被賣入青樓，後來淪落風塵','女'),leaf('牙行轉賣','經牙行或人販子轉賣到遠方'),leaf('童養媳','被送到大戶人家當童養媳','女'),leaf('沖喜新娘','被賣到大戶人家當沖喜新娘','女'),leaf('淨身入宮','被淨身送入宮中當太監','男')]),
 branch('流民乞丐','後來淪為流民或乞丐',[leaf('與家人失散','逃荒途中與家人失散'),leaf('被丐幫收留','後來被丐幫收留'),leaf('破廟遇師','在破廟遇到隱居的師父'),leaf('偷搶度日','為求活命，靠偷搶勉強度日')]),
 branch('寄人籬下','自幼寄人籬下',[leaf('投靠親戚','投靠親戚，卻時常受到苛待'),leaf('寄居寺觀','寄居寺廟或道觀，隨人修習'),leaf('小沙彌小道士','被收留在寺觀，做小沙彌或小道士','男'),leaf('慈幼機構','被地方收養孤兒的機構收留')]),
 branch('賣身抵債','家裡讓自己簽賣身契抵債',[leaf('地主債主','被交給當地惡霸地主抵債'),leaf('錢莊債主','因家裡欠下高利債，被交給錢莊抵債'),leaf('賦稅抵債','因家裡無力繳納賦稅，被交由官府處置')])]),
 branch('家庭和睦','父母雙全，家庭和睦',[leaf('恩愛嚴教','父母恩愛，但管教很嚴'),leaf('受溺愛','父母溺愛，讓自己養成嬌縱習性'),leaf('大家庭','家族人丁興旺，自幼在大家庭長大')]),
 branch('單親孤兒','',[leaf('自幼喪父','自幼喪父，由寡母含辛茹苦拉拔長大'),leaf('自幼喪母','自幼喪母，繼母入門後受到苛待'),leaf('父母雙亡','父母雙亡，吃百家飯長大'),leaf('幼時被棄','幼時被遺棄在路邊或河邊，不知自己的身世')]),
 branch('嫡庶身分','家裡妻妾同住，彼此多有爭執',[leaf('正室嫡出','自己是正室嫡出，備受重視，也背負許多責任'),leaf('姨娘庶出','自己是姨娘所生，從小小心翼翼看人臉色'),leaf('外室子女','自己是外室所生，不被家族承認')]),
 branch('特殊身世','',[branch('罪臣之後','自己是罪臣之後',[leaf('謀反抄家','家族因謀反案遭到抄家'),leaf('貪污抄家','家族因貪污案遭到抄家'),leaf('男丁流放','家中男丁被流放'),leaf('女眷沒官','家中女眷被沒入官府為奴或充入教坊')]),branch('江湖兒女','自己從小接觸江湖凶險',[leaf('鏢師人家','父母是鏢師'),leaf('綠林人家','父母是綠林人士'),leaf('刺客人家','父母是刺客')]),branch('隱士之後','自幼隨家人避世隱居',[leaf('醫家之後','家人是醫術高明的隱士'),leaf('鑄劍師之後','家人是鑄劍師'),leaf('前朝遺老','家人是前朝遺老')]),branch('邊關異族','自己在邊關長大',[leaf('西域血緣','家中有中原與西域族人的血緣'),leaf('塞外血緣','家中有中原與塞外族人的血緣'),leaf('熟悉兩地','熟悉兩地語言與習俗')])])
];}
export function growthBackgroundChoices():BackgroundChoice[]{return [
 branch('求學學藝','成長過程中',[leaf('私塾讀書','家裡送自己進私塾讀書'),leaf('跟師學藝','跟著師父學一門技藝'),leaf('遇啟蒙老師','遇到願意啟蒙自己的老師'),leaf('習武入門','拜入武館或師門習武')]),
 branch('遵從安排','自己遵從家裡的安排',[leaf('承接家業','接手家中的生意或手藝'),leaf('留家幫忙','留在家裡幫忙農活與家務'),leaf('準備婚事','依父母安排準備婚事')]),
 branch('不接受安排','自己不接受父母的安排',[leaf('想自己作主','希望人生可以由自己作主'),leaf('反對婚事','不願接受家裡安排的婚事'),leaf('與家人爭執','因此常與家人爭執'),leaf('離家謀生','後來離開家裡，另尋生路')]),
 branch('離開家鄉','長大後離開家鄉',[leaf('外出謀生','到外地尋找生計'),leaf('得到引薦','因緣之下得到他人引薦'),leaf('進京求功名','進京求取功名'),leaf('隨商隊遠行','跟隨商隊到遠方做事')]),
 branch('家道中落','成長時家道中落',[leaf('災荒遷徙','因災荒被迫離鄉'),leaf('家人失散','遷徙途中與家人失散'),leaf('提早扛家計','年紀還小就必須負擔家計')]),
 branch('入宮生活','年幼時被送入宮中',[leaf('宮女女侍','成為宮女或女侍','女'),leaf('淨身為宦','被淨身後在宮中做內官','男'),leaf('受教習管束','起初不懂宮中規矩，常受教習嚴格管束'),leaf('逐漸受重用','漸漸熟悉進退分寸，後來得到重用')])
];}
export function visibleBackgroundChoices(nodes:BackgroundChoice[],gender:string):BackgroundChoice[]{return nodes.filter(node=>!node.gender||node.gender===gender).map(node=>({...node,children:node.children?visibleBackgroundChoices(node.children,gender):undefined}));}
export function backgroundSentence(path:BackgroundChoice[]){return path.map(node=>node.value||'').filter(Boolean).join('，');}
export function toggleBackgroundSentence(value:string,sentence:string){const lines=value.split('\n');return lines.includes(sentence)?lines.filter(line=>line!==sentence).join('\n').trim():[value.trim(),sentence].filter(Boolean).join('\n');}

export function careerBackgroundChoices():BackgroundChoice[]{return [
 branch('工作順手','後來做事漸漸順手',[leaf('熟悉本分','能把分內的事情做好'),leaf('累積手藝','做得久了，手藝也越來越熟練'),leaf('獨當一面','後來已能獨當一面')]),
 branch('得人信任','自己在職務上漸漸得人信任',[leaf('辦事穩妥','交代的事都會仔細辦妥'),leaf('受上司重用','後來得到上司重用'),leaf('受人愛戴','待人公道，受到身邊的人愛戴')]),
 branch('貴人提攜','後來得到貴人提攜',[leaf('引薦職務','被引薦到新的職務'),leaf('傳授本領','有人願意傳授自己本領'),leaf('升遷掌事','漸漸升遷，開始掌管更多事情')]),
 branch('遇到阻力','後來工作上遇到阻力',[leaf('同儕排擠','受到同儕排擠'),leaf('遭人嫉妒','因表現出色，招來他人嫉妒'),leaf('受到刁難','做事時常遭到刁難'),leaf('不被重用','雖有能力，卻一直未獲重用')]),
 branch('誤交朋友','後來因結交不當的朋友受到影響',[leaf('被人牽連','被牽連進是非'),leaf('判斷下降','漸漸急躁，判斷力也不如以往'),leaf('名聲受損','原本的名聲與信任慢慢流失')]),
 branch('職務變動','後來職務有所變動',[leaf('轉換生計','離開原職，另謀生計'),leaf('失去職務','失去原本的職務'),leaf('被罷官','遭到舉報，後來被罷官'),leaf('回鄉生活','回到家鄉過日子')])
];}
type ChoiceDescriptor={id:string;prefix:string;text:string;original:string};
function backgroundDescriptors(nodes:BackgroundChoice[],path:BackgroundChoice[]=[]):ChoiceDescriptor[]{return nodes.flatMap(node=>{const next=[...path,node];if(node.children)return backgroundDescriptors(node.children,next);const prefix=next.slice(0,-1).map(row=>row.value||'').filter(Boolean).join('，'),raw=node.value||'',text=prefix==='自幼受到父母疼愛'?raw.replace(/^父母細心/,'細心'):raw;return [{id:next.map(row=>row.label).join('/'),prefix,text,original:backgroundSentence(next)}];});}
function readBackground(value:string,nodes:BackgroundChoice[]){const descriptors=backgroundDescriptors(nodes),ids=new Set<string>(),untouched:string[]=[];for(const line of value.split('\n').filter(Boolean)){const legacy=descriptors.find(row=>row.original===line);if(legacy){ids.add(legacy.id);continue;}let parsed=false;for(const prefix of Array.from(new Set(descriptors.map(row=>row.prefix)))){if(prefix&&!line.startsWith(prefix+'，'))continue;let rest=prefix?line.slice(prefix.length+1):line;const found:string[]=[];while(rest){const row=descriptors.filter(row=>row.prefix===prefix).sort((a,b)=>b.text.length-a.text.length).find(row=>rest===row.text||rest.startsWith(row.text+'，'));if(!row)break;found.push(row.id);rest=rest.slice(row.text.length).replace(/^，/,'');}if(!rest&&found.length){found.forEach(id=>ids.add(id));parsed=true;break;}}if(!parsed)untouched.push(line);}return {descriptors,ids,untouched};}
export function hasBackgroundSelection(value:string,path:BackgroundChoice[],nodes:BackgroundChoice[]){return readBackground(value,nodes).ids.has(path.map(row=>row.label).join('/'));}
export function toggleBackgroundSelection(value:string,path:BackgroundChoice[],nodes:BackgroundChoice[]){const {descriptors,ids,untouched}=readBackground(value,nodes),id=path.map(row=>row.label).join('/');if(ids.has(id))ids.delete(id);else ids.add(id);const groups=new Map<string,string[]>();for(const selected of ids){const row=descriptors.find(row=>row.id===selected);if(row){const list=groups.get(row.prefix)||[];if(!list.includes(row.text))list.push(row.text);groups.set(row.prefix,list);}}return [...untouched,...Array.from(groups,([prefix,parts])=>[prefix,...parts].filter(Boolean).join('，'))].join('\n');}
