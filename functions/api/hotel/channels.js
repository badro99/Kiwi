// Owner-only hotel channel connections. Full iCal URLs never leave the server.
import { json, readSession, readCookie, SESS_COOKIE } from '../../auth/_lib.js';
import { tenantFor } from '../_private.js';
import { encryptFeed, normalizeFeedUrl, syncHotelChannels } from './_channels.js';
import { exportToken, connectedFeed, liveRooms, platformFeed, replaceLinks, PLATFORMS } from './_ical-export.js';

const PROVIDERS = new Set(PLATFORMS);
const str = (v, n=200) => String(v == null ? '' : v).trim().slice(0,n);
async function merchantFor(request, env, asked) {
  const session = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET).catch(() => null);
  if (!session?.aid) return '';
  return tenantFor(request, env, asked, { strict:true });
}
const roomExists = async (env, merchant, roomId) => (await liveRooms(env, merchant)).includes(roomId);
async function rows(env, merchant, origin) {
  const result = await env.DB.prepare("SELECT id,channel,label,status,config,created_ts,last_ts,last_err FROM channel_links WHERE merchant=? AND channel IN ('booking','airbnb','expedia','agoda') ORDER BY created_ts DESC").bind(merchant).all();
  return Promise.all((result.results || []).map(async (x) => {
    let cfg; try { cfg = JSON.parse(x.config || '{}'); } catch (_) { cfg = {}; }
    const lastSyncAt=+x.last_ts||0, lastError=str(x.last_err,180);
    const health=x.status==='paused'?'paused':lastError?'error':!lastSyncAt?'pending':Date.now()-lastSyncAt>45*60*1000?'stale':'healthy';
    return {
      id:x.id, channel:x.channel, label:x.label || '', status:x.status, roomId:str(cfg.roomId,64),
      createdAt:+x.created_ts||0, lastSyncAt, lastError, hasFeed:!!cfg.feedEnc, health,
      exportUrl: cfg.roomId ? origin + '/api/hotel/ical?token=' + await exportToken(env.AUTH_SECRET, merchant, String(cfg.roomId), connectedFeed(x.id, cfg)) : '',
      syncMode:'ical-import', capabilities:{ importsReservations:true, pushesAvailability:false, pushesRates:false },
    };
  }));
}

export async function onRequestGet({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error:'not-configured' },503);
  const merchant = await merchantFor(request,env,new URL(request.url).searchParams.get('merchant'));
  if (!merchant) return json({ error:'unauthorized' },401);
  return json({ ok:true, merchant, channels:await rows(env,merchant,new URL(request.url).origin) });
}
export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error:'not-configured' },503);
  let body; try { body=await request.json(); } catch (_) { return json({ error:'bad-json' },400); }
  const merchant=await merchantFor(request,env,body?.merchant); if(!merchant)return json({error:'unauthorized'},401);
  const action=str(body?.action||'save',20);
  if(action==='sync') {
    const result=await syncHotelChannels(env,{merchant,limit:50});
    return json({ ...result, channels:await rows(env,merchant,new URL(request.url).origin) },result.failed===result.processed&&result.processed?502:200);
  }
  if(action==='status') {
    const id=str(body?.id,64), status=body?.status==='paused'?'paused':'active';
    await env.DB.prepare("UPDATE channel_links SET status=? WHERE id=? AND merchant=? AND channel IN ('booking','airbnb','expedia','agoda')").bind(status,id,merchant).run();
    return json({ok:true,channels:await rows(env,merchant,new URL(request.url).origin)});
  }
  if (action === 'links' || action === 'replace-links') {
    const platform = str(body?.channel, 20); if (!PROVIDERS.has(platform)) return json({ error:'invalid' }, 400);
    if (action === 'replace-links') await replaceLinks(env, merchant, platform);
    const base = new URL(request.url).origin + '/api/hotel/ical?token=', feed = await platformFeed(env, merchant, platform);
    const links = await Promise.all((await liveRooms(env, merchant)).slice(0, 600).map(async (roomId) => ({ roomId, url: base + await exportToken(env.AUTH_SECRET, merchant, roomId, feed) })));
    return json({ ok:true, channel:platform, links }, 200, { 'Cache-Control':'no-store' });
  }
  if(action!=='save')return json({error:'bad-action'},400);
  const channel=str(body?.channel,20), roomId=str(body?.roomId,64), label=str(body?.label,80);
  if(!PROVIDERS.has(channel)||!roomId||!label||!(await roomExists(env,merchant,roomId)))return json({error:'invalid'},400);
  const feed=normalizeFeedUrl(body?.feedUrl,channel); if(!feed)return json({error:'invalid-feed-url'},400);
  const id='chl-'+crypto.randomUUID(), secret=crypto.randomUUID()+crypto.randomUUID();
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)))].map((b)=>b.toString(16).padStart(2,'0')).join('');
  const config=JSON.stringify({v:1,roomId,feedEnc:await encryptFeed(feed,env.AUTH_SECRET)}), now=Date.now();
  await env.DB.prepare("INSERT INTO channel_links (id,merchant,channel,label,hash,config,status,created_ts,last_err) VALUES (?,?,?,?,?,?,'active',?,'')").bind(id,merchant,channel,label,hash,config,now).run();
  const result=await syncHotelChannels(env,{merchant,limit:50});
  return json({ok:true,id,sync:result,channels:await rows(env,merchant,new URL(request.url).origin)},201);
}
export async function onRequestDelete({ request, env }) {
  if(!env.DB||!env.AUTH_SECRET)return json({error:'not-configured'},503);
  let body;try{body=await request.json();}catch(_){return json({error:'bad-json'},400);}
  const merchant=await merchantFor(request,env,body?.merchant);if(!merchant)return json({error:'unauthorized'},401);
  const id=str(body?.id,64);await env.DB.prepare("DELETE FROM channel_links WHERE id=? AND merchant=? AND channel IN ('booking','airbnb','expedia','agoda')").bind(id,merchant).run();
  return json({ok:true,channels:await rows(env,merchant,new URL(request.url).origin)});
}
