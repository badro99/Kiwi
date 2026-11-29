import { json } from '../../auth/_lib.js';
import { authorize } from './commercial.js';
import { readCommercial } from './_commercial.js';
import { hotelReservationsTableExists, hydrateReservation, resolveStayActor } from './_stay-events.js';
import { draftIdOK, digest, draftSource, draftRooms, buildDraft } from './_billing-draft.js';
const reply=(b,s=200)=>json(b,s,{'Cache-Control':'no-store'});
// The identical ordered snapshot is compared inside the single CAS write.
// An added room, cancellation or changed price cannot race a saved draft.
/* A completed individual stay must remain billable even when an older
 * checkout/sync path left a stale dossierId in raw_json.  A group id still
 * finds every member, while an exact reservation id is always accepted as a
 * safe fallback.  Keep the predicate identical in GET and the CAS write. */
const snapshotSQL=`SELECT COALESCE(json_group_array(json_object('id',id,'code',code,'room_type_id',room_type_id,'room_id',room_id,'check_in',check_in,'check_out',check_out,'start_at',start_at,'end_at',end_at,'status',status,'party_size',party_size,'customer_name',customer_name,'rate',rate,'total',total,'updated_ts',updated_ts,'raw_json',raw_json)),'[]') FROM (SELECT * FROM hotel_reservations WHERE merchant=? AND (id=? OR COALESCE(NULLIF(CASE WHEN json_valid(raw_json) THEN json_extract(raw_json,'$.hotel.dossierId') END,''),id)=?) ORDER BY id LIMIT 201)`;
const chargeSnapshotSQL=`SELECT COALESCE(json_group_array(json_object('id',id,'kind',kind,'saleId',sale_id,'stayId',stay_id,'roomId',room_id,'amountCents',amount_cents,'occurredTs',occurred_ts,'reversalOf',reversal_of,'label',label)),'[]') FROM (SELECT e.id,e.kind,e.sale_id,e.stay_id,e.room_id,e.amount_cents,e.occurred_ts,e.reversal_of,COALESCE(s.label,'') AS label FROM hotel_room_charge_events e LEFT JOIN sales s ON s.merchant=e.merchant AND s.id=e.sale_id WHERE e.merchant=? AND e.stay_id IN (SELECT id FROM hotel_reservations WHERE merchant=? AND (id=? OR COALESCE(NULLIF(CASE WHEN json_valid(raw_json) THEN json_extract(raw_json,'$.hotel.dossierId') END,''),id)=?)) ORDER BY e.occurred_ts,e.id LIMIT 2001)`;
async function load(env,merchant,id){
  // Stays use the reservations document as their canonical store until the
  // relational migration is present. Read the same source here; otherwise a
  // successfully saved group can be invisible to billing on that deployment.
  const ledger=await hotelReservationsTableExists(env);
  let raw,stays,chargeRaw='[]',roomCharges=[];
  if(ledger){
    const row=await env.DB.prepare(snapshotSQL).bind(merchant,id,id).first();
    raw=Object.values(row||{})[0];
    if(typeof raw!=='string')throw new Error('unavailable');
    const rows=JSON.parse(raw);
    if(rows.length>200)throw Object.assign(new Error(),{code:'billing-limit'});
    stays=rows.map(hydrateReservation);
    const chargeRow=await env.DB.prepare(chargeSnapshotSQL).bind(merchant,merchant,id,id).first();
    chargeRaw=Object.values(chargeRow||{})[0];
    if(typeof chargeRaw!=='string')throw new Error('unavailable');
    roomCharges=JSON.parse(chargeRaw);
    if(roomCharges.length>2000)throw Object.assign(new Error(),{code:'billing-limit'});
  }else{
    const row=await env.DB.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='reservations'").bind(merchant).first();
    raw=row?.data;
    if(typeof raw!=='string')throw Object.assign(new Error(),{code:'dossier-not-found'});
    const doc=JSON.parse(raw);
    if(!Array.isArray(doc.bookings))throw new Error('unavailable');
    stays=doc.bookings.filter(b=>b?.hotel && (b.id===id || (b.hotel.dossierId||b.id)===id));
    if(stays.length>200)throw Object.assign(new Error(),{code:'billing-limit'});
    if(new Set(stays.map(b=>b.id)).size!==stays.length)throw new Error('unavailable');
  }
  if(!stays.length)throw Object.assign(new Error(),{code:'dossier-not-found'});
  // The rooms list must survive broken billing material: a legacy row, a bad
  // status or a stale accepted quote hides no room. Money stays strict.
  let directory, directoryError=null;
  try { directory=await readCommercial(env,merchant); }
  catch(_) { directory={rev:0,accounts:[]}; directoryError='directory-unreadable'; }
  const feature='hotel-billing-draft:'+id;
  const stored=await env.DB.prepare('SELECT data,rev FROM store_docs WHERE merchant=? AND feature=?').bind(merchant,feature).first();
  // A malformed saved draft no longer bricks its dossier. The stored document
  // is left untouched and the next save overwrites it through the normal CAS.
  let saved=null, savedWarning=null;
  if (stored) { try { saved=JSON.parse(stored.data); if(!saved?.draft||saved.draft.kind!=='preinvoice'||!saved.input) throw new Error('bad-shape'); } catch(_) { saved=null; savedWarning='saved-unreadable'; } }
  // Dashboard folios linked by stayId are the only payments the server can
  // attribute to a stay. They inform paymentStatus, not the CAS digest: a
  // payment never makes a saved draft's lines stale. Unreadable → null, and
  // the draft says so instead of calling the stay unpaid.
  let folios=null;
  try {
    const roomsRow=await env.DB.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='rooms'").bind(merchant).first();
    const roomsDoc=roomsRow?.data ? JSON.parse(roomsRow.data) : {};
    folios=Array.isArray(roomsDoc?.folios) ? roomsDoc.folios : (roomsDoc?.folios == null ? [] : null);
  } catch(_) { folios=null; }
  let source, billingError=directoryError;
  try { source=draftSource(stays,directory.accounts,roomCharges,folios); }
  catch(e) { source=draftRooms(stays,directory.accounts); billingError=billingError||e.code||'billing-source-invalid'; }
  return {raw,chargeRaw,ledger,source,feature,rev:stored?Number(stored.rev):0,saved,savedWarning,sourceDigest:await digest(raw+'\n'+chargeRaw),directoryRev:directory.rev,billingError};
}
export function carryInput(input, source) {
  const payers=new Set(source.payers.map(p=>p.id)), lines=new Map(source.lines.map(l=>[l.id,l.amountCents]));
  const ex=Array.isArray(input?.extras)?input.extras:[], al=Array.isArray(input?.allocations)?input.allocations:[];
  const extras=ex.filter(e=>e&&payers.has(e.payer));
  for (const e of extras) lines.set('extra:'+e.id,e.unitCents*e.quantity);
  const allocations=al.filter(a=>a&&lines.has(a.lineId)&&Array.isArray(a.parts)&&a.parts.every(p=>payers.has(p?.payer))&&a.parts.reduce((s,p)=>s+p.amountCents,0)===lines.get(a.lineId));
  return {extras,allocations,note:typeof input?.note==='string'?input.note:'',dropped:ex.length-extras.length+al.length-allocations.length};
}
export async function onRequestGet({request,env}){
  try{
    const u=new URL(request.url),merchant=await authorize(request,env,u.searchParams.get('merchant')),id=u.searchParams.get('dossierId');
    if(!merchant)return reply({error:'unauthorized'},401);
    if(!draftIdOK(id))return reply({error:'invalid-dossier'},400);
    const d=await load(env,merchant,id);
    let preview=null, billingError=d.billingError, carried=null;
    if (!billingError) {
      try { preview=buildDraft(d.source,{extras:[],allocations:[]}); }
      catch(e) { billingError=e.code||'billing-build-failed'; }
    }
    // B40 · a changed dossier keeps the supplements and splits that still name its live rooms and payers.
    const stale=!!d.saved&&(d.saved.sourceDigest!==d.sourceDigest||d.saved.directoryRev!==d.directoryRev);
    if (preview && stale && d.saved?.input) {
      carried=carryInput(d.saved.input,d.source);
      try { preview=buildDraft(d.source,carried); } catch(_) { carried=null; }
    }
    if (billingError) d.source={...d.source,lines:[]};
    return reply({ok:true,dossierId:id,rev:d.rev,sourceDigest:d.sourceDigest,directoryRev:d.directoryRev,source:d.source,
      saved:d.saved,savedWarning:d.savedWarning,stale,preview,billingError,carried});
  }catch(e){return reply({error:e.code||'billing-unavailable'},e.code==='dossier-not-found'?404:503);}
}
export async function onRequestPost({request,env}){
  let b;try{b=await request.json();}catch(_){return reply({error:'bad-json'},400);}
  try{
    const merchant=await authorize(request,env,b?.merchant);
    if(!merchant)return reply({error:'unauthorized'},401);
    if(b.action!=='save-draft')return reply({error:'final-invoicing-not-enabled'},409);
    if(!draftIdOK(b.dossierId)||!draftIdOK(b.commandId))return reply({error:'invalid-dossier'},400);
    const d=await load(env,merchant,b.dossierId);
    // Writes fail closed with the specific reason while reads stay open:
    // without trustworthy lines there is nothing a draft may allocate.
    if (d.billingError) return reply({error:d.billingError},409);
    const requestHash=await digest(JSON.stringify({sourceDigest:b.sourceDigest,directoryRev:b.directoryRev,input:b.input}));
    if(d.saved?.commandId===b.commandId){
      if(d.saved.requestHash!==requestHash)return reply({error:'command-conflict'},409);
      return reply({ok:true,rev:d.rev,saved:d.saved,replayed:true});
    }
    if(b.rev!==d.rev||b.sourceDigest!==d.sourceDigest||b.directoryRev!==d.directoryRev)return reply({error:'draft-stale'},409);
    const draft=buildDraft(d.source,b.input||{}),actor=await resolveStayActor(request,env,merchant),now=Date.now();
    const saved={draft,input:b.input,sourceDigest:d.sourceDigest,directoryRev:d.directoryRev,commandId:b.commandId,requestHash,updatedAt:now,actor};
    const data=JSON.stringify(saved);if(new TextEncoder().encode(data).length>1000000)return reply({error:'billing-limit'},400);
    const directoryCheck="COALESCE((SELECT rev FROM store_docs WHERE merchant=? AND feature='hotel-commercial'),0)=?";
    const sourceCheck=d.ledger?`(${snapshotSQL})=? AND (${chargeSnapshotSQL})=?`:
      "(SELECT data FROM store_docs WHERE merchant=? AND feature='reservations')=? AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='hotel_reservations')";
    const result=await env.DB.prepare(`INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) SELECT ?,?,?,1,? WHERE ${sourceCheck} AND ${directoryCheck} AND (?=0 OR EXISTS(SELECT 1 FROM store_docs WHERE merchant=? AND feature=? AND rev=?))
      ON CONFLICT(merchant,feature) DO UPDATE SET data=excluded.data,rev=store_docs.rev+1,updated_ts=excluded.updated_ts WHERE store_docs.rev=?`)
      .bind(merchant,d.feature,data,now,...(d.ledger?[merchant,b.dossierId,b.dossierId,d.raw,merchant,merchant,b.dossierId,b.dossierId,d.chargeRaw]:[merchant,d.raw]),merchant,d.directoryRev,d.rev,merchant,d.feature,d.rev,d.rev).run();
    if(Number(result.meta?.changes)!==1)return reply({error:'draft-stale'},409);
    return reply({ok:true,rev:d.rev+1,saved});
  }catch(e){return reply({error:e.code||'billing-unavailable'},e.code?400:503);}
}
