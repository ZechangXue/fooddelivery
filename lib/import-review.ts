import type {ImportDraft} from './paste-import';
export type ReviewDraft=ImportDraft & {locationReviewed?:boolean;phoneReviewed?:boolean};
export function reviewIssues(r:ReviewDraft):string[]{
 const issues:string[]=[],w=r.warnings||[];
 if(!r.name.trim())issues.push('缺少姓名');
 if(!r.buildingName.trim()||!r.address.trim()||!r.locationConfirmed||r.lat===null||r.lng===null||r.lat<51.542||r.lat>51.579||r.lng<-.309||r.lng>-.253)issues.push('公寓位置未确定');
 else if(!r.locationReviewed){
  if(w.some(x=>/对应多栋楼|地址中提到了|Ferrum 后的数字|地址与常客档案不同/.test(x)))issues.push('请确认具体公寓');
  else if(!r.customerId&&w.some(x=>/楼名.*拼写/.test(x)))issues.push('楼名按相近拼写匹配，请确认');
 }
 const phone=r.phone.trim(),digits=phone.replace(/\D/g,'');
 if(r.contact==='wechat'||/微信|wechat|\bwx\b/i.test(phone))issues.push('微信联系，没有电话');
 else if(!phone)issues.push('缺少电话');
 else if(!/^\+?[\d\s()-]+$/.test(phone)||digits.length<10||digits.length>15||(/^0/.test(phone)&&digits.length!==11))issues.push('电话号码格式或位数需核对');
 else if(!r.phoneReviewed){
  if(w.some(x=>/多个电话号码|这个号码已有顾客档案/.test(x)))issues.push('电话号码对应多人，请确认');
  else if(!r.customerId&&r.contact==='intl')issues.push('国际电话号码，请核对');
 }
 if(w.some(x=>/与第 \d+ 条联系方式相同/.test(x))&&!r.phoneReviewed)issues.push('与本批其他顾客联系方式重复');
 if(!Number.isInteger(r.quantity)||r.quantity<0||r.quantity>99||w.some(x=>/盒饭份数无法确认/.test(x)))issues.push('盒饭份数需确认');
 return issues;
}
