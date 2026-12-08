const fs=require('fs'),ts=require('typescript'),a=require('node:assert/strict');require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:1,target:9}}).outputText,p);
const {parseCustomerText}=require('../lib/paste-import.ts');const map=JSON.parse(fs.readFileSync('public/data/wembley.json')),state={customers:[],buildings:[],days:[]};
// Same structure as the reported batch; all contact numbers are synthetic.
const raw=`canvas arthurhouse 周yz +44 07700900001 - 放在外卖柜 - 房间号1340 - 拍照片
Canvas Arthur House - 刘文涛 - 07700900002 - 卷心菜
alameda - 07700900003 - DY🌟
20 First Way, Wembley HA9 0PE Pavilion Court - 微信联系 - niK__0ki`;
for(const input of [raw,raw.replaceAll('\n','\r\n'),raw.replaceAll(' ','\u00a0'),raw.split('\n').reverse().join('\n')]){
 const rows=parseCustomerText(input,state,map);a.equal(rows.length,4);
 const byName=Object.fromEntries(rows.map(r=>[r.name,r]));a.deepEqual(Object.keys(byName).sort(),['周yz','刘文涛','DY🌟','niK__0ki'].sort());
 a.equal(byName['周yz'].buildingName,'Canvas - Arthur House');a.equal(byName['周yz'].phone,'07700900001');a.equal(byName['周yz'].unit,'房间号1340');a(byName['周yz'].note.includes('拍照片'));a(byName['周yz'].note.includes('放在外卖柜'));
 a.equal(byName['刘文涛'].note,'卷心菜');a.equal(byName['DY🌟'].buildingName,'Alameda');a(!byName['DY🌟'].note.includes('niK'));
 a(byName['niK__0ki'].buildingName.includes('Pavilion Court'));a.equal(byName['niK__0ki'].contact,'wechat');a.equal(byName['niK__0ki'].phone,'');a.equal(byName['niK__0ki'].locationConfirmed,false);a(rows.filter(r=>r.name!=='niK__0ki').every(r=>r.locationConfirmed));
}
for(const prefix of ['+44 0','0044 0','+44 (0)','+44 ']){
 const r=parseCustomerText('Arthur House - Test - '+prefix+'7700900001',state,map)[0];a.equal(r.phone,'07700900001');a.equal(r.name,'Test');
}
const continuation=parseCustomerText('Alameda - Test - 07700900001\n微信联系\n带饮料',state,map);a.equal(continuation.length,1);a(continuation[0].note.includes('带饮料'));
console.log('PASS four contacts including street-address WeChat-only customer, compact Arthurhouse, UK country code + trunk zero, and note continuations');

const known={...state,buildings:[{id:'pavilion',name:'Pavilion Court',address:'20 First Way, Wembley HA9 0PE',lat:51.55,lng:-.27}]};
const existing=parseCustomerText(raw,known,map);a.equal(existing.length,4);a.equal(existing[3].buildingId,'pavilion');a.equal(existing[3].locationConfirmed,true);
