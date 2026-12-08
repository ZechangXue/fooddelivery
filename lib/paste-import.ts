import {editTrip,nextTrip} from './delivery';
import type {State,Place,Day,MapData,Customer} from './delivery';
/** unit: room / flat / floor found in the paste; placeAddress: canonical building address when matched. */
export type ImportDraft={key:string;raw:string;name:string;phone:string;address:string;buildingName:string;quantity:number;note:string;customerId:string;buildingId:string;lat:number|null;lng:number|null;locationConfirmed:boolean;warnings:string[];unit?:string;placeAddress?:string;contact?:'uk'|'intl'|'wechat'|'none'};
export type ImportRow={name:string;phone:string;quantity:number;note:string;customerId:string;building:Place;locationConfirmed:boolean};
export function normalized(value:string){return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');}
/** Identity key for a contact: digits for phone numbers (UK +44 folded to 0), normalized text for WeChat IDs, '' when empty. */
export function phoneKey(value:string){let digits=value.replace(/\D/g,'');if(digits.length<7)return value.trim()?'id:'+normalized(value.replace(/^\s*(?:微信号?|wechat|wx|vx)\s*[:：]?\s*/i,'')):'';if(digits.startsWith('0044'))digits='0'+digits.slice(4);else if(digits.startsWith('44')&&digits.length===12)digits='0'+digits.slice(2);else if(digits.startsWith('00'))digits=digits.slice(2);return digits;}
// UK (+44/0044/0…/bare 7…), other countries (+CC or 00CC, up to 15 digits) and Chinese mobiles without +86.
const phonePattern=/(?<![\d+])(?:(?:\+44|0044)[\s()-]*(?:(?:\(0\)|0)[\s-]*)?(?:\d[\s()-]*){9}\d|(?:\+|00)(?!44)[1-9](?:[ ()-]?\d){6,14}|0(?:[\s()-]*\d){9,10}|7(?:[ \t()-]*\d){9}|1[3-9]\d{9})(?!\d)/g;
/** Turn a matched phone into a dialable, consistently formatted value. */
function formatPhone(match:string,warnings:string[]):{phone:string;contact:'uk'|'intl'}{
 let phone=match.replace(/\(0\)/,'').replace(/[^+\d]/g,'');
 if(phone.startsWith('0044'))phone='+44'+phone.slice(4);
 if(phone.startsWith('00'))phone='+'+phone.slice(2);
 if(phone.startsWith('+44'))phone='0'+phone.slice(3).replace(/^0/,'');
 if(/^7\d{9}$/.test(phone)){phone='0'+phone;warnings.push('英国手机号已补开头 0，请核对');}
 if(/^1[3-9]\d{9}$/.test(phone)){phone='+86'+phone;warnings.push('识别为中国手机号，已补 +86');return {phone,contact:'intl'};}
 if(phone.startsWith('+')){warnings.push('非英国号码（'+phone.slice(0,3)+'…），请核对能否拨打');return {phone,contact:'intl'};}
 if(/^0\d{9}$/.test(phone))warnings.push('电话号码位数不足，请核对；未猜补数字');
 return {phone,contact:'uk'};
}
const wechatIdPattern=/(?:微信号?|wechat(?:\s*id)?|\bwx|\bvx)\s*[:：]\s*([A-Za-z][\w-]{4,19}|[^\s,，;；|]{1,20})/i;
function quantityNumber(value:string){if(/^\d+$/.test(value))return Number(value);const digits:Record<string,number>={'零':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};if(value.includes('十')){const [a,b]=value.split('十');return (a?digits[a]:1)*10+(b?digits[b]:0);}return digits[value]??NaN;}
function words(value:string){return value.normalize('NFKC').toLowerCase().replace(/&/g,' and ').replace(/\brd\b/g,'road').replace(/\bgarden\b/g,'gardens').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');}
function hasName(text:string,name:string){const n=words(name).replace(/^the /,'');return (' '+words(text)+' ').includes(' '+n+' ')&&!!n;}
export function groupNames(tags:Record<string,string>){return [...new Set([tags['delivery:group'],...(tags['delivery:group_aliases']||'').split(';')].filter(Boolean))];}
export function locationNames(tags:Record<string,string>){return [...new Set([tags.name,tags['addr:housename'],tags.alt_name,tags.short_name,tags['delivery:aliases']].filter(Boolean).flatMap(s=>s.split(';')).map(s=>s.trim()).filter(Boolean))];}
export function suggestLocations(text:string,buildings:Place[],map:MapData):{place:Place;existing:boolean;ambiguous?:boolean}[]{
 const candidates:{place:Place;existing:boolean;score:number}[]=[];const groups=new Set(map.features.flatMap(f=>groupNames(f.t)).map(words));
 const specificity=(name:string)=>/\b(house|heights|court|tower|apartments|lodge|east|west|south|north)\b/i.test(name)?100:0;
 for(const p of buildings)if(!groups.has(words(p.name))&&(hasName(text,p.name)||normalized(text)===normalized(p.address)))candidates.push({place:p,existing:true,score:1002+p.name.length+specificity(p.name)});
 for(const f of map.features){
  const name=f.t.name||f.t['addr:housename'];if(!name||!f.t.building||(groups.has(words(name))&&f.t['delivery:catalogue']!=='yes'))continue;
  const aliases=locationNames(f.t),matched=aliases.filter(n=>hasName(text,n)&&!groupNames(f.t).some(g=>words(g)===words(n))).sort((a,b)=>b.length-a.length)[0];
  const group=f.t['delivery:group'];const groupMatch=groupNames(f.t).some(g=>hasName(text,g));
  const street=f.t['addr:street'],number=f.t['addr:housenumber'],postcode=f.t['addr:postcode'];
  const addressMatch=!!street&&hasName(text,street)&&!!number&&hasName(text,number);
  const postcodeMatch=!!postcode&&normalized(text).includes(normalized(postcode));
  if(!matched&&!groupMatch&&!addressMatch)continue;
  const lat=f.p.reduce((s,p)=>s+p[1],0)/f.p.length,lng=f.p.reduce((s,p)=>s+p[0],0)/f.p.length;
  if(lat<51.542||lat>51.579||lng<-.309||lng>-.253)continue;
  const already=buildings.find(p=>normalized(p.name)===normalized(name)||aliases.some(a=>normalized(a)===normalized(p.name)));
  const score=matched?1000+matched.length+specificity(matched):addressMatch?800:groupMatch&&postcodeMatch?900:group!.length;
  candidates.push({place:already||{id:'',name,address:[name,number,street,postcode].filter(Boolean).join(', '),lat,lng},existing:!!already,score});
 }
 const seen=new Set<string>();const ranked=candidates.sort((a,b)=>b.score-a.score).filter(c=>{const key=normalized(c.place.name);if(seen.has(key))return false;seen.add(key);return true;});
 const ambiguous=ranked.length>1&&ranked[0].score===ranked[1].score;
 return ranked.map(({place,existing})=>({place,existing,ambiguous}));
}
/** Split on , ; | and spaced dashes, but never inside brackets: "(先打电话,拍照片)" stays one note. */
function splitOutsideParens(input:string){
 const parts:string[]=[];let depth=0,buf='';
 for(let i=0;i<input.length;i++){
  const ch=input[i];
  if(ch==='('||ch==='（')depth++;else if((ch===')'||ch==='）')&&depth)depth--;
  if(!depth){
   if(/[,，;；|—–]/.test(ch)){parts.push(buf);buf='';continue;}
   const dash=input.slice(i).match(/^\s+-\s+/);if(dash&&/\s/.test(ch)){parts.push(buf);buf='';i+=dash[0].length-1;continue;}
  }
  buf+=ch;
 }
 parts.push(buf);return parts;
}
// Extract handoff instructions before guessing names or addresses.
function extractNotes(input:string){
 const notes:string[]=[];
 const explicit=input.match(/(?:备注|notes?|instructions?)\s*[:：]\s*(.*)$/i);
 if(explicit){notes.push(explicit[1].trim());input=input.slice(0,explicit.index);}
 const rest=splitOutsideParens(input).map(part=>{
  part=part.trim().replace(/^[-—–]+\s*|\s*[-—–]+$/g,'');
  // "带两份饮料", "加一份米饭", "先打电话": a request phrased as a whole clause.
  if(/^(?:带|加|多|少|不要|别|先|麻烦)\p{Script=Han}/u.test(part)&&!/\d{3}|[A-Za-z]{3}/.test(part)){notes.push(part);return '';}
  const match=part.match(/(?:带零钱|带现金|带点零钱|带点现金|带些零钱|准备零钱|找零|单点|带饮料|饮料零食|饮料|微信联系|联系微信|按门铃|多蔬菜|多萝卜|米饭|锅包肉)|(?:请)?(?:放到?|放在|放进|送到|送至|留在|存放|交给|交到|不要按|别按|不要打|不用打|到了|到后|到达后|到楼下|打电话|发短信|联系我)|(?:只会|只说|会说|说|用)?(?:英语|英文|中文)(?![\p{L}])|(?:现金|已付款|已付|转账|刷卡|货到付款)|\b(?:please\s+)?(?:leave|put|drop|place)\s+(?:it\s+|the\s+(?:food|order)\s+)?(?:in|at|outside|by|into|inside|with)\b|\b(?:speak(?:s)?\s+English|English\s+only|cash(?:\s+only|\s+payment|\s+on\s+delivery)?|paid|call\s+(?:me|on\s+arrival)|text\s+me|do\s+not\s+(?:ring|call)|don't\s+(?:ring|call))\b|(?:月饼|月餅|\bmoon\s*cakes?\b)|^[\s\p{Extended_Pictographic}\uFE0F\u200D]+$|^(?:英文|英语|中文|English)$/iu);
  // "房间号0335 (先打电话,拍照片)": an aside in brackets is an instruction, not a name or address.
  const aside=part.match(/\(([^()]*)\)/);
  const insideAside=!!match&&!!aside&&match.index!>aside.index!&&match.index!<aside.index!+aside[0].length;
  if((!match||insideAside)&&aside&&aside.index!>0&&/\p{Script=Han}|\b(?:please|call|text|leave|ring)\b/iu.test(aside[1])){notes.push(aside[1].trim());return (part.slice(0,aside.index)+part.slice(aside.index!+aside[0].length)).trim();}
  if(!match)return part;
  notes.push(part.slice(match.index).trim());
  return part.slice(0,match.index).trim();
 }).filter(x=>x.trim());
 return {rest:rest.join(', '),note:notes.filter(Boolean).join('；')};
}



/** Optimal string alignment distance: a swapped pair of letters (Wembely/Wembley) counts as one edit. */
function editDistance(a:string,b:string){const d=Array.from({length:a.length+1},()=>new Array<number>(b.length+1).fill(0));for(let i=0;i<=a.length;i++)d[i][0]=i;for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);}return d[a.length][b.length];}
const aliasCache=new WeakMap<MapData,{compact:string[];specific:string[]}>();
function mapAliases(map:MapData){
 let cached=aliasCache.get(map);if(cached)return cached;
 const named=map.features.filter(f=>f.t.building&&(f.t.name||f.t['addr:housename']));
 const all=[...new Set(named.flatMap(f=>locationNames(f.t)))];
 const groups=new Set(named.flatMap(f=>groupNames(f.t)).map(words));
 cached={compact:all.filter(a=>/\b(house|court)\b/i.test(a)),specific:all.filter(a=>!groups.has(words(a))&&/[a-z]/i.test(a)&&normalized(a).length>=6)};
 aliasCache.set(map,cached);return cached;
}
// Letting-agent prefixes that are not part of a building name ("QL solar" = Quintain Living Solar).
const noisePrefix=/(?<![\p{L}\p{N}])(?:QL|quintain\s+living|quintain)(?![\p{L}\p{N}])/giu;
function correctCompactAddress(text:string,map:MapData,warnings:string[]){
 const {compact,specific}=mapAliases(map);
 text=text.replace(noisePrefix,' ');
 text=text.replace(/\b[a-z]{2,}(?:house|court)\b/gi,token=>{const options=compact.map(a=>({a,d:editDistance(normalized(token),normalized(a))})).filter(x=>x.d<=1).sort((a,b)=>a.d-b.d);const names=[...new Set(options.filter(x=>x.d===options[0]?.d).map(x=>normalized(x.a)))];if(names.length!==1)return token;const match=options[0];if(match.d>0)warnings.push('楼名拼写已匹配为 '+match.a+'，请核对');return match.a;});
 // Misspelt multi-word names ("Ark Wembely", "canvas author house"): only when no building name is spelt correctly.
 if(specific.some(a=>hasName(text,a)))return text;
 const tokens=[...text.matchAll(/[A-Za-z][A-Za-z']*/g)];let best:{alias:string;start:number;end:number;d:number;len:number}|undefined;
 for(const alias of specific){
  const target=normalized(alias),count=words(alias).split(' ').length,limit=target.length>=10?2:target.length>=7?1:0;if(!limit)continue;
  for(let i=0;i+count<=tokens.length;i++){
   const span=tokens.slice(i,i+count),start=span[0].index!,end=span[count-1].index!+span[count-1][0].length;
   if(/[\d\n]/.test(text.slice(start,end)))continue;
   const candidate=normalized(text.slice(start,end));if(candidate[0]!==target[0]||Math.abs(candidate.length-target.length)>limit)continue;
   const d=editDistance(candidate,target);
   if(d>0&&d<=limit&&(!best||d<best.d||(d===best.d&&target.length>best.len)))best={alias,start,end,d,len:target.length};
  }
 }
 if(!best)return text;
 warnings.push('楼名「'+text.slice(best.start,best.end)+'」按拼写相近匹配为 '+best.alias+'，请核对');
 return text.slice(0,best.start)+best.alias.replace(/\s+-\s+/g,' ')+text.slice(best.end);
}

/** A phone line with its own name/address text (not just "07… - 两份 - 月饼") cannot belong to a preceding standalone record. */
function hasOwnContent(line:string){return /\p{L}/u.test(extractNotes(line.replace(phonePattern,' ')).rest.replace(/[\d一二两三四五六七八九十]+\s*(?:份|盒)/g,'').replace(/(?:电话|手机|phone|tel|mobile)\s*[:：]?/gi,''));}
// A phone is a record anchor, not a line boundary: keep address/name lines with it.
export function splitCustomerMessages(input:string,standalone:(line:string)=>boolean=()=>false):string[]{
 const clean=input.split('\n').filter(line=>!/^\s*(?:(?:.{1,60}\s+)?\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?|(?:昨天|今天|前天|星期[一二三四五六日天])?\s*\d{1,2}:\d{2})\s*$/.test(line)).join('\n');
 return clean.split(/\n\s*\n/).flatMap(block=>{
  const rows:string[]=[],lines=block.split('\n').map(s=>s.trim()).filter(Boolean);
  // current: record being built; next: lines after a phone that may start the following record.
  // A standalone line (building + name, no phone; e.g. a WeChat-only customer) is a complete record on its own.
  let current:string[]=[],next:string[]=[],hasPhone=false,currentStandalone=false;
  const flush=(lines:string[])=>{if(lines.length)rows.push(lines.join(', '));};
  for(const line of lines){
   const phones=line.match(phonePattern)||[];
   const alone=!phones.length&&standalone(line);
   if(alone&&(hasPhone||currentStandalone)){flush([...current,...next]);current=[line];next=[];hasPhone=false;currentStandalone=true;continue;}
   if(currentStandalone&&phones.length&&hasOwnContent(line)){flush(current);current=[line];next=[];hasPhone=true;currentStandalone=false;continue;}
   if(phones.length&&hasPhone){flush(current);current=[...next,line];next=[];}
   else if(hasPhone){
    const noteOnly=!extractNotes(line).rest.replace(/[-—–\s,，;；]/g,'');
    const addressContinuation=/^(?:地址|address)\s*[:：]/i.test(line)&&!/(?:地址|\baddress\b|\bhouse\b|\bgardens?\b|\broad\b|\bway\b|\blandsby\b|\bferrum\b|\bscape\b|\brobinson\b)/i.test(current.join(' '));
    if(!next.length&&(addressContinuation||noteOnly||/^(?:备注|邮编|份数|数量|电话|手机|postcode|notes?)\s*[:：]/i.test(line)))current.push(line);
    else next.push(line);
   }else{if(!current.length)currentStandalone=alone;current.push(line);}
   if(phones.length){hasPhone=true;currentStandalone=false;}
  }
  flush([...current,...next]);
  return rows.filter(Boolean);
 });
}

/** WeChat multi-select copies sender labels on a separate colon-terminated line. */
export function stripWeChatHeaders(input:string){
 return input.split('\n').filter(line=>{
  const text=line.trim();
  if(!/[:：]$/.test(text))return true;
  if(/^(?:姓名|名字|客户|地址|电话|手机|备注|邮编|数量|份数|name|address|phone|tel|notes?|postcode)\s*[:：]$/i.test(text))return true;
  return !(/^[^\n:：]{1,80}[:：]$/.test(text));
 }).join('\n');
}

const allAliasCache=new WeakMap<MapData,string[]>();
function allAliases(state:State,map:MapData){
 let base=allAliasCache.get(map);
 if(!base){base=map.features.filter(f=>f.t.building).flatMap(f=>[...locationNames(f.t),...groupNames(f.t)]);allAliasCache.set(map,base);}
 return [...new Set([...state.buildings.map(p=>p.name),...base].filter(Boolean).flatMap(n=>[n,n.replace(/^The /i,'')]).flatMap(n=>[n,n.replace(/\bGardens\b/gi,'Garden')]))].sort((a,b)=>b.length-a.length);
}
const patternCache=new Map<string,RegExp>();
function escapeRegex(text:string){return text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,String.raw`\s+`);}
function aliasPattern(alias:string){let p=patternCache.get(alias);if(!p){p=new RegExp(String.raw`(?<![\p{L}\p{N}])`+escapeRegex(alias)+String.raw`(?![\p{L}\p{N}])`,'giu');patternCache.set(alias,p);}p.lastIndex=0;return p;}
function specificallyNamed(text:string,place:Place,map:MapData,primary?:Place){
 const feature=(p?:Place)=>p&&map.features.find(f=>(f.t.name||f.t['addr:housename'])===p.name);
 const f=feature(place),street=feature(primary)?.t['addr:street'];
 const groups=f?groupNames(f.t).map(words):[];
 // "812 Landsby West, 10 Elvin Gardens": the second name is just the first building's street.
 return [place.name,...(f?locationNames(f.t):[])].some(n=>!groups.includes(words(n))&&!(street&&words(n)===words(street))&&hasName(text,n));
}
/** Room / flat / floor for the driver: "房间号0522", "Flat 702", "11楼", or a number next to the building name ("515 Landsby West", "Cherry House 311"). */
function findUnit(text:string,reserved:string[]){
 const labelled=text.match(/(?:房间号?|房号|门牌号?|room|rm\.?|flat|apt\.?|apartment|unit)\s*[:：#]?\s*(?:no\.?\s*)?([A-Za-z]?\d{1,5}[A-Za-z]?)(?![\d])/i);
 if(labelled)return labelled[0].trim();
 const floor=text.match(/(\d{1,2})\s*(?:楼|层|\/F\b|(?:st|nd|rd|th)?\s*floor\b)/i);
 if(floor)return floor[0].trim();
 const street=String.raw`\b(?:way|road|rd|street|st|lane|walk|gardens?|avenue|ave|drive|close|place|crescent|boulevard|square|parade)\b`;
 for(const alias of reserved){
  const esc=escapeRegex(alias),streetLike=new RegExp(street+'$','i').test(alias);
  const before=streetLike?null:text.match(new RegExp(String.raw`(?<![\d.])(\d{2,5}[A-Za-z]?)\s*[-,，#]?\s*`+esc+String.raw`(?![\p{L}\p{N}])`,'iu'));
  if(before)return '房号 '+before[1];
  const after=text.match(new RegExp(String.raw`(?<![\p{L}\p{N}])`+esc+String.raw`\s*[-,，#]?\s*(\d{2,5}[A-Za-z]?)(?!\d)(?!\s*`+street+')','iu'));
  if(after)return '房号 '+after[1];
 }
 return '';
}

export function parseCustomerText(input:string,state:State,map:MapData):ImportDraft[]{
 const normalizedInput=stripWeChatHeaders(input.normalize('NFKC').replace(/\r/g,'')).trim();if(!normalizedInput)throw new Error('请先粘贴顾客信息');
 if(normalizedInput.length>15000)throw new Error('一次最多粘贴 15000 个字，请分批导入');
 const isStandalone=(line:string)=>{
  if(/^\s*(?:姓名|名字|客户|地址|电话|手机|备注|邮编|数量|份数|name|address|phone|tel|notes?|postcode)\s*[:：]/i.test(line))return false;
  // Explicit WeChat contact plus an address starts a record even if the building is not in the catalogue.
  // An unmatched location must be reviewed as its own customer, never absorbed into the previous one.
  const explicitContact=wechatIdPattern.test(line)||/微信联系|联系微信|加微信|微信沟通|wechat\s+only/i.test(line);
  if(explicitContact&&(suggestLocations(correctCompactAddress(line,map,[]),state.buildings,map).length||/\b(?:house|court|gardens?|apartments?|heights|road|rd|way|street|lane|walk)\b|公寓|大厦/i.test(line)))return true;
  const clean=extractNotes(correctCompactAddress(line,map,[])).rest;
  if(!suggestLocations(clean,state.buildings,map).length)return false;
  let remainder=clean.replace(/\bcanvas\s+students?\b/gi,' ');
  for(const alias of allAliases(state,map))remainder=remainder.replace(aliasPattern(alias),' ');
  return /[\p{L}]/u.test(remainder.replace(/[-+,;\s]/g,''))&&!/\b(flat|road|rd|way|walk|gardens?|wembley)\b|\d{2}|邮编/i.test(remainder);
 };
 const chunks=splitCustomerMessages(normalizedInput,isStandalone);
 if(chunks.length>25)throw new Error('一次最多识别 25 位顾客（这次识别到 '+chunks.length+' 位），请分批粘贴');
 const drafts=chunks.map((raw,index)=>{
  const warnings:string[]=[];let rest=raw.replace(/^\s*\d+[.)、]\s*/,'');
  // Contact: phone (UK / international / Chinese) or a WeChat ID for customers without a phone.
  const phones=rest.match(phonePattern)||[];let phone='',contact:ImportDraft['contact']='none';const contactNotes:string[]=[];
  if(phones[0])({phone,contact}=formatPhone(phones[0],warnings));
  if(phones.length>1)warnings.push('这一条有多个电话号码，请拆成每人一条');
  rest=rest.replace(phonePattern,' ');
  const wx=rest.match(wechatIdPattern);
  if(wx){rest=rest.replace(wx[0],' ');if(phone)contactNotes.push('微信 '+wx[1]);else{phone='微信 '+wx[1];contact='wechat';}}
  const wechatOnly=/微信联系|联系微信|加微信|微信沟通|wechat\s+only/i.test(rest);
  if(!phone&&wechatOnly)contact='wechat';
  if(!phone)warnings.push(wechatOnly?'没有电话，客人用微信联系':'未识别到电话或微信号，请补充或核对');
  rest=correctCompactAddress(rest,map,warnings);
  const addressInput=rest;
  const unresolvedFerrum=rest.match(/\bferrum\s*(\d{2,})\b/i);
  if(unresolvedFerrum)warnings.push('Ferrum 后的数字可能包含房号，请确认具体楼栋；原文已保留');
  const single=/单点/.test(rest);
  // "两份" is the box count; "带两份饮料" / "米饭两份" describe extras and stay in the note.
  const box=rest.match(/盒饭\s*([\d一二两三四五六七八九十]+)\s*(?:份|盒)?|([\d一二两三四五六七八九十]+)\s*(?:份|盒)\s*盒饭/);
  const q=box||(!single?rest.match(/(?<![带加各要\d])([\d一二两三四五六七八九十]+)\s*(?:份|盒|餐|meals?\b|portions?\b)(?!\s*(?:饮料|饮品|米饭|饭|汤|可乐|七喜|雪碧|水|小菜|甜品|单点|零食))|(?:\bx|×)\s*(\d{1,2})\b|[-—–]\s*(\d{1,2})\s*$/i):null);
  let quantity=q?quantityNumber(q[1]||q[2]||q[3]):single?0:1;
  if(!q&&single)warnings.push('纯单点，盒饭记为 0 盒；仍参与配送');
  if(!Number.isInteger(quantity)||quantity<0||quantity>99){quantity=single?0:1;warnings.push('盒饭份数无法确认，请核对');}
  if(q)rest=rest.slice(0,q.index)+' '+rest.slice(q.index!+q[0].length);
  // Preserve complete dish text and quantities in notes before guessing names.
  const extracted=extractNotes(rest);rest=extracted.rest;let note=[extracted.note,...contactNotes].filter(Boolean).join('；');
  const nameMatch=rest.match(/(?:姓名|名字|客户|name)\s*(?:[:：]|是)\s*([^,，;；]+)/i);
  let name=nameMatch?.[1]?.trim()||'';if(nameMatch)rest=rest.replace(nameMatch[0],' ');
  rest=rest.replace(/(?:电话|手机|联系方式|phone|tel|数量|份数|quantity)\s*[:：]?/gi,' ').replace(/(?:地址|address)\s*[:：]/gi,' ');
  const addressRemainder=rest;
  // Reserve known address phrases before extracting a person's name, including mixed WeChat text.
  const reserved:string[]=[];
  if(unresolvedFerrum){reserved.push(unresolvedFerrum[0]);rest=rest.replace(unresolvedFerrum[0],' ');}
  rest=rest.replace(/\bcanvas\s+students?\b/gi,'Canvas');
  for(const alias of allAliases(state,map))rest=rest.replace(aliasPattern(alias),match=>{reserved.push(match);return ' ';});
  rest=rest.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi,' ');
  const unit=findUnit(addressInput,reserved);
  if(unit&&!unit.startsWith('房号 '))rest=rest.replace(unit,' ');
  // Split "311 张博文" / "张博文 311" so a room number never sticks to a name.
  const tokens=rest.split(/[+,，;；|]/).flatMap(t=>t.split(/(?<=^\s*\d{1,5}[A-Za-z]?)\s+|\s+(?=\d{1,5}[A-Za-z]?\s*$)/)).map(t=>t.trim().replace(/^[-—–\s]+|[-—–\s]+$/g,'')).filter(Boolean);
  const locs=unresolvedFerrum?[]:suggestLocations(addressInput,state.buildings,map);
  const looksAddress=(t:string)=>/\b(house|gardens?|road|rd|street|st|lane|way|heights|court|tower|apartments|lodge|avenue|ave|boulevard|park|drive|close|walk|place|flat|floor|building|wembley|ferrum|landsby|robinson|scape|sterling|room|rm|apt|unit)\b|\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b|公寓|街|路|楼|栋|层|房间|房号|邮编|postcode/i.test(t)||/^#?\d+[A-Za-z]?(?:\s|$)/.test(t)||locs.some(p=>normalized(t)===normalized(p.place.name));
  const candidates=tokens.filter(t=>!looksAddress(t));
  if(!name&&candidates.length){name=candidates[0];candidates.shift();}
  const extra=candidates.filter(t=>normalized(t)!==normalized(name));
  if(extra.length){note=[...extra,note].filter(Boolean).join('；');if(name)warnings.push('「'+extra.join('、')+'」不像姓名或地址，已放入备注（可能是微信名或口味要求）');}
  let addressText=addressRemainder;
  for(const part of [name,...extra].filter(Boolean)){const at=addressText.indexOf(part);if(at>=0)addressText=addressText.slice(0,at)+addressText.slice(at+part.length);}
  const address=addressText.split(/[+,，;；|]/).map(t=>t.trim().replace(/^[-—–\s]+|[-—–\s]+$/g,'')).filter(Boolean).join(', ');

  let existing:Customer|undefined;const matches=phone?state.customers.filter(c=>phoneKey(c.phone)===phoneKey(phone)):[];
  if(matches.length===1){existing=matches[0];if(name&&normalized(name)!==normalized(existing.name)){note=[name,note].filter(Boolean).join('；');warnings.push('按唯一电话号码匹配常客；原文中的其他称呼已保留为备注，请核对');}name=existing.name;}
  if(matches.length&&!existing)warnings.push('这个号码已有顾客档案，请选择对应顾客或确认是新顾客');
  if(!existing&&name&&!phone&&locs[0]?.existing){const byName=state.customers.filter(c=>normalized(c.name)===normalized(name)&&c.buildingId===locs[0].place.id);if(byName.length===1)existing=byName[0];}
  const existingPlace=existing?state.buildings.find(p=>p.id===existing!.buildingId):undefined;
  const selected=unresolvedFerrum?undefined:(locs[0]?.ambiguous?undefined:locs[0])||(existingPlace?{place:existingPlace,existing:true}:undefined);
  if(!selected&&!locs.length&&!unresolvedFerrum)warnings.push('地址文字已识别，但离线楼栋库未匹配到位置，请选择或标记入口');
  if(locs[0]?.ambiguous)warnings.push('此名称对应多栋楼，请在下面选择具体楼栋');
  // Only flag a second building when it is named specifically, not merely through a shared group (Landsby, Canvas…).
  if(!locs[0]?.ambiguous&&locs.length>1&&normalized(locs[0].place.name)!==normalized(locs[1].place.name)&&specificallyNamed(addressInput,locs[1].place,map,locs[0].place))warnings.push('地址中提到了 '+locs[0].place.name+' 和 '+locs[1].place.name+'，请核对交接楼栋');
  if(existing?.note&&!note){note=existing.note;warnings.push('沿用了常客档案里的备注「'+existing.note+'」，本次不需要可清空');}
  if(!name&&existing)name=existing.name;if(!name&&contact==='wechat'&&phone.startsWith('微信 '))name=phone.slice(3);if(!name)warnings.push('未识别到姓名，请补充');
  if(existingPlace&&selected&&selected.place.id!==existingPlace.id)warnings.push('地址与常客档案不同，确认后将更新该顾客楼栋');
  return {key:'row-'+index,raw,name,phone:phone||existing?.phone||'',address:address||selected?.place.address||'',buildingName:selected?.place.name||address,quantity,note,customerId:existing?.id||'',buildingId:selected?.existing?selected.place.id:'',lat:selected?.place.lat??null,lng:selected?.place.lng??null,locationConfirmed:!!selected,warnings,unit,placeAddress:selected?.place.address,contact};
 });
 // Same contact twice in one paste is usually a duplicated message.
 drafts.forEach((r,i)=>{const key=phoneKey(r.phone);const first=key?drafts.findIndex(x=>phoneKey(x.phone)===key):-1;if(first>=0&&first<i)r.warnings.push('与第 '+(first+1)+' 条联系方式相同，可能重复，请删除其中一条');});
 return drafts;
}
export function applyCustomerImport(state:State,rows:ImportRow[],selectedDay:Day,addToDay:boolean):State{
 const next:State={...state,buildings:state.buildings.map(p=>({...p})),customers:state.customers.map(c=>({...c})),days:[...state.days]};
 const storedDay=state.days.find(d=>d.date===selectedDay.date);
 if(addToDay&&selectedDay.finishedAt)selectedDay=nextTrip(selectedDay);
 const orders=selectedDay.orders.map(o=>({...o}));const seen=new Set<string>();
 for(const row of rows){
  if(!row.locationConfirmed)throw new Error('请先确认新楼栋的交接位置');
  let building=next.buildings.find(p=>p.id===row.building.id);if(building&&!state.buildings.some(p=>p.id===building!.id)&&(normalized(building.name)!==normalized(row.building.name)||Math.abs(building.lat-row.building.lat)+Math.abs(building.lng-row.building.lng)>.0004))throw new Error('同一新楼栋的入口信息不一致，请核对后保存');
  if(!building){const named=next.buildings.find(p=>normalized(p.name)===normalized(row.building.name));if(named){if(normalized(named.address)!==normalized(row.building.address)&&Math.abs(named.lat-row.building.lat)+Math.abs(named.lng-row.building.lng)>.0004)throw new Error('已有同名楼栋，请从已有楼栋中选择，避免重复地址');building=named;}else{building={...row.building};next.buildings.push(building);}}
  let c=row.customerId?next.customers.find(c=>c.id===row.customerId):undefined;if(row.customerId&&!c)throw new Error('所选顾客已不存在，请重新识别');
  if(!c){const matches=next.customers.filter(c=>normalized(c.name)===normalized(row.name)&&(row.phone?phoneKey(c.phone)===phoneKey(row.phone):c.buildingId===building!.id));if(matches.length===1)c=matches[0];}
  const customer={id:c?.id||crypto.randomUUID(),name:row.name,phone:row.phone,buildingId:building.id,note:row.note};
  if(seen.has(customer.id))throw new Error('粘贴内容里有重复顾客，请移除重复的一条后保存');seen.add(customer.id);
  if(c)next.customers=next.customers.map(x=>x.id===c!.id?customer:x);else next.customers.push(customer);
  if(addToDay){const order=orders.find(o=>o.customerId===customer.id);if(order)order.quantity=row.quantity;else orders.push({customerId:customer.id,quantity:row.quantity});}
 }
 if(addToDay){if(orders.length>25)throw new Error('加入后超过 25 位顾客，请减少本次导入人数');const d=editTrip(selectedDay,{orders});next.days=[d,...next.days.filter(x=>x.date!==d.date)].sort((a,b)=>b.date.localeCompare(a.date));}
 return next;
}

export function searchLocations(text:string,buildings:Place[],map:MapData){
 const exact=suggestLocations(text,buildings,map);const q=words(text);if(!q)return [];
 const extra=map.features.filter(f=>f.t.building&&[...locationNames(f.t),...groupNames(f.t),[f.t['addr:housenumber'],f.t['addr:street'],f.t['addr:postcode']].filter(Boolean).join(' ')].some(v=>words(v).includes(q))).flatMap(f=>suggestLocations(f.t.name||f.t['addr:housename']||'',buildings,map));
 const seen=new Set<string>();return [...exact,...extra].filter(x=>{const k=normalized(x.place.name);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,30);
}
