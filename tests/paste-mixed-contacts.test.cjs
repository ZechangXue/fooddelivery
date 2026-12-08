const fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict');require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,p);
const {parseCustomerText,phoneKey}=require('../lib/paste-import.ts');
const map=JSON.parse(fs.readFileSync('public/data/wembley.json')),state={revision:0,buildings:[],customers:[],days:[]};
// Same shapes as a real 19-customer WeChat batch (Dec 2026); names and numbers are synthetic.
const raw=`Scape Wembley, HA9 0TF Rui Chen 07700900201 - 现金 - 小猪
Trevor - 07700900202 - Brookline 11楼
Landsby East - 啾啾 - 07700900203
Canada Garden Varley - 07700900204 - 贼贼
Brookline - 萱 - 07700900205
felda house - Jiening - 07700900206 - 长安
Ark Wembely，Harper，07700900207
alameda - 07700900208 - DY🌟
515 landsby west - 07700900209 - 1_Sen
cherry house 311 张三 07700900210
QL solar  felix 07700900211
canvas author house - +49 1630000000 - 两份 - 房间号0522 - 带两份饮料（七喜+可乐各一瓶）
Arthur House - 某人 - 07700900212 - 房间号0335 （先打电话，拍照片）
Canvas Student - Arthur House - Bin - 07700900213
scape house - 07700900214 - 涂才 - 现金（带7磅）
Canvas Arthur House - 刘四 - 07700900215 - 卷心菜
Canvas Barnard Point - 宗五 - 07700900216
Flat 702, Barnard Point, 577 North End Road, Wembley, HA9 0QJ - Yu Shen - 07700900217 - 圣主
penny 07700900218 - robinson south 1027 - 番茄大王`;
const rows=parseCustomerText(raw,state,map);
assert.equal(rows.length,19,'one record per line, including the +49 number');
assert.deepEqual(rows.map(r=>r.name),['Rui Chen','Trevor','啾啾','贼贼','萱','Jiening','Harper','DY🌟','1_Sen','张三','felix','','某人','Bin','涂才','刘四','宗五','Yu Shen','penny']);
assert.deepEqual(rows.map(r=>r.buildingName),['Scape Wembley','Brookline Building','Landsby East','Varley','Brookline Building','Felda House','ARK Wembley','Alameda','Landsby West','Cherry House','Solar','Canvas - Arthur House','Canvas - Arthur House','Canvas - Arthur House','Scape Wembley','Canvas - Arthur House','Canvas Wembley - Barnard Point','Canvas Wembley - Barnard Point','The Robinson South']);
assert(rows.every(r=>r.locationConfirmed));
assert.equal(rows[11].phone,'+491630000000');assert.equal(rows[11].contact,'intl');assert.equal(rows[11].quantity,2);assert.equal(rows[11].note,'带两份饮料(七喜+可乐各一瓶)');assert.equal(rows[11].unit,'房间号0522');
assert.equal(rows[12].note,'先打电话,拍照片');assert.equal(rows[12].unit,'房间号0335');
assert.deepEqual([rows[1].unit,rows[8].unit,rows[9].unit,rows[17].unit,rows[18].unit],['11楼','房号 515','房号 311','Flat 702','房号 1027']);
assert(rows[6].warnings.some(w=>w.includes('拼写相近')));
assert(!rows[2].warnings.some(w=>w.includes('请核对交接楼栋')),'Landsby group must not raise a two-building warning');
assert(rows.filter((r,i)=>i!==11).every(r=>r.quantity===1&&!r.warnings.some(w=>w.includes('份数'))));
console.log('PASS 19 mixed WeChat customers: foreign phone, typos, agent prefix, room numbers, bracket notes, extras vs box count');

// Contact variants: WeChat-only, WeChat ID, Chinese mobile, 00-prefixed numbers, duplicates.
const wx=parseCustomerText(`Birch House - 小明 - 微信联系
Landsby West - 微信号：tom_2024 - 两份
Alameda - 李雷 - 13812345678
Solar - Anna - 0033 6 12 34 56 78
Felda House, Bob, 07700900301
Felda House, Bob again, 07700 900301`,state,map);
assert.equal(wx.length,6);
assert.equal(wx[0].phone,'');assert.equal(wx[0].contact,'wechat');assert.equal(wx[0].name,'小明');assert(wx[0].warnings.some(w=>w.includes('微信联系')));
assert.equal(wx[1].phone,'微信 tom_2024');assert.equal(wx[1].name,'tom_2024');assert.equal(wx[1].quantity,2);
assert.equal(wx[2].phone,'+8613812345678');assert.equal(wx[2].name,'李雷');
assert.equal(wx[3].phone,'+33612345678');assert.equal(wx[3].name,'Anna');
assert(wx[5].warnings.some(w=>w.includes('与第 5 条')));
assert.equal(phoneKey('+44 7700 900301'),phoneKey('07700900301'));assert.notEqual(phoneKey('微信 tom_2024'),phoneKey('微信 jerry'));assert.equal(phoneKey(''),'');
console.log('PASS WeChat-only, WeChat ID, Chinese/French numbers and in-batch duplicate contacts');

const inline=parseCustomerText("Trevor 07700900401 Brookline 11楼 - 带饮料",state,map)[0];
assert.equal(inline.name,"Trevor");assert.equal(inline.unit,"11楼");assert.equal(inline.note,"带饮料");
