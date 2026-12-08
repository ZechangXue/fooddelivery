import {normalized,type ImportDraft,type ImportRow} from '../lib/paste-import';
/** Convert native review drafts to the same cloud payload as the web review. */
export function prepareImportRows(rows:ImportDraft[]):ImportRow[]{
 const ids=new Map<string,string>();
 return rows.map(r=>{
  if(!r.name.trim()||!r.buildingName.trim()||!r.address.trim()||!r.locationConfirmed||r.lat===null||r.lng===null||r.lat<51.542||r.lat>51.579||r.lng<-.309||r.lng>-.253||!Number.isInteger(r.quantity)||r.quantity<0||r.quantity>99)throw Error('请补齐姓名、楼栋位置和有效份数');
  const key=normalized(r.buildingName),id=r.buildingId||ids.get(key)||crypto.randomUUID();ids.set(key,id);
  const unit=r.unit?.trim()||'',note=(unit&&!normalized(r.note).includes(normalized(unit))?[unit,r.note.trim()].filter(Boolean).join('；'):r.note.trim()).slice(0,250);
  return {name:r.name.trim(),phone:r.phone.trim(),quantity:r.quantity,note,customerId:r.customerId,building:{id,name:r.buildingName.trim(),address:(r.placeAddress||r.address).trim(),lat:r.lat,lng:r.lng},locationConfirmed:r.locationConfirmed};
 });
}
