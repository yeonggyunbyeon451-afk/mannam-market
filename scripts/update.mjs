// 국토교통부 아파트 매매 실거래가 → data/data.json, data/h/*.json
// GitHub Actions가 매일 새벽 실행해요. 지역은 config.json 에서 읽어요.
// 직접 실행: SERVICE_KEY=... node scripts/update.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { loadConfig, groupOf, short, baseDong, ROOT } from './config.mjs';

const cfg = loadConfig();
if (!cfg.ready) { console.log('config.json 이 아직 비어 있어서 실거래가는 건너뛰어요. (설정 도우미로 만든 config.json 을 올려 주세요)'); process.exit(0); }
const KEY = process.env.SERVICE_KEY;
if (!KEY) { console.log('::error::SERVICE_KEY 가 없어요. Settings → Secrets and variables → Actions 에 공공데이터포털 인증키를 SERVICE_KEY 이름으로 넣어 주세요.'); process.exit(1); }

// 공공데이터포털 '아파트 매매 실거래가 자료'와 '…상세 자료' 중 활용신청한 쪽을 자동으로 써요
const APIS = process.env.RTMS_API ? [process.env.RTMS_API] : [
  'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev',
  'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade',
];
let API = APIS[0], apiFixed = APIS.length === 1;
const MONTHS = 37;          // 전고점 계산용 약 3년
const LIST_DAYS = 90;       // 목록에 보여 줄 기간
const SPARK_DAYS = 365;     // 카드 속 작은 그래프 기간
const FROM_YM = process.env.FROM_YM || '200601'; // 상세 그래프 '전체' 시작 (국토부 자료는 2006년부터)
const CACHE_AFTER = 24;     // 이보다 오래된 달은 한 번 받아 data/cache 에 보관하고 다시 받지 않아요
const H_FILES = 16;         // 상세 그래프 자료를 나눠 담는 파일 수 (data/h/0~15.json)

const DATA = new URL('data/', ROOT), CACHE = new URL('cache/', DATA);
mkdirSync(CACHE, { recursive: true });
const pad = n => String(n).padStart(2, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function monthList(limit) {
  const now = new Date(Date.now() + 9 * 3600e3); // KST
  const out = [];
  for (let i = 0; ; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const ym = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}`;
    if (ym < FROM_YM || (limit && i >= limit)) break;
    out.push(ym);
  }
  return out;
}

const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? m[1].trim() : ''; };
const ERR = { '30': '인증키가 등록되지 않았어요 (SERVICE_KEY 를 확인해 주세요)', '22': '오늘 쓸 수 있는 호출 수를 넘었어요', '20': '이 API 활용신청이 안 돼 있어요', '31': '인증키 사용 기간이 끝났어요' };

async function fetchMonth(lawd, ym) {
  if (apiFixed) return fetchMonth1(lawd, ym);
  let last;
  for (const api of APIS) {
    API = api;
    try { const r = await fetchMonth1(lawd, ym); apiFixed = true; console.log('사용하는 API:', api.split('/')[4]); return r; } catch (e) { last = e; }
  }
  throw last;
}
async function fetchMonth1(lawd, ym) {
  const items = [];
  for (let page = 1; page < 50; page++) {
    const url = `${API}?serviceKey=${encodeURIComponent(KEY)}&LAWD_CD=${lawd}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=${page}`;
    let xml = '';
    for (let t = 0; t < 4; t++) {
      try { const r = await fetch(url); xml = await r.text(); if (r.ok && xml.includes('<resultCode>')) break; } catch (e) { xml = String(e); }
      await sleep(1500 * (t + 1));
    }
    const code = tag(xml, 'resultCode') || (xml.match(/<returnReasonCode>(\d+)/) || [])[1];
    if (code !== '000' && code !== '00') throw new Error(`${lawd} ${ym}: ${ERR[code] || tag(xml, 'resultMsg') || tag(xml, 'returnAuthMsg') || xml.slice(0, 200)}`);
    for (const p of xml.split('<item>').slice(1)) {
      items.push({
        apt: tag(p, 'aptNm') || tag(p, '아파트'), dong: tag(p, 'umdNm') || tag(p, '법정동'),
        area: +(tag(p, 'excluUseAr') || tag(p, '전용면적')), floor: +(tag(p, 'floor') || tag(p, '층')),
        price: +(tag(p, 'dealAmount') || tag(p, '거래금액')).replace(/,/g, ''), year: +(tag(p, 'buildYear') || tag(p, '건축년도')),
        date: `${tag(p, 'dealYear') || tag(p, '년')}-${pad(tag(p, 'dealMonth') || tag(p, '월'))}-${pad(tag(p, 'dealDay') || tag(p, '일'))}`,
        direct: (tag(p, 'dealingGbn') || tag(p, '거래유형')) === '직거래', cancelled: (tag(p, 'cdealType') || tag(p, '해제여부')) === 'O',
      });
    }
    if (page * 1000 >= +tag(xml, 'totalCount')) break;
  }
  return items;
}

// ── 1. 받기 (오래된 달은 보관본 사용) ──
const recentMonths = new Set(monthList(MONTHS));
const full = [];
let fresh = 0, fails = 0;
for (const { code: lawd, name } of cfg.regions) {
  const list = monthList();
  console.log(`${name || lawd}: ${list.length}개월`);
  for (let i = 0; i < list.length; i++) {
    const ym = list[i], file = new URL(`${lawd}_${ym}.json`, CACHE);
    let items;
    if (i >= CACHE_AFTER && existsSync(file)) items = JSON.parse(readFileSync(file, 'utf8'));
    else {
      try { items = await fetchMonth(lawd, ym); fresh++; }
      catch (e) {
        if (++fails <= 3) console.log(`::warning::${e.message}`);
        if (fresh === 0 && fails >= 3) { console.log(`::error::국토부 자료를 받지 못했어요: ${e.message}`); process.exit(1); }
        continue;
      }
      if (i >= CACHE_AFTER) writeFileSync(file, JSON.stringify(items));
      await sleep(100);
    }
    for (const x of items) {
      const dong = baseDong(x.dong);
      const g = groupOf(cfg, lawd, dong);
      if (g < 0) continue;
      full.push({ ...x, dong, lawd, g, ym });
    }
  }
}
const all = full.filter(x => recentMonths.has(x.ym));
console.log('받은 거래', all.length, '(전체', full.length, '건, 새로 받은 달', fresh, ', 실패', fails, ')');
if (!all.length) { console.log('::error::최근 3년 거래가 0건이에요. config.json 의 지역 코드와 동 이름(법정동)을 확인해 주세요.'); process.exit(1); }

const dayNo = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
for (const x of full) { x.day = dayNo(x.date); x.key = `${x.lawd}|${x.dong}|${x.apt}|${Math.round(x.area)}`; }
full.sort((a, b) => a.day - b.day);
all.sort((a, b) => a.day - b.day);

// ── 2. 전고점: 같은 단지·같은 면적에서 그날 이전(최근 3년)까지 해제 안 된 거래 최고가 ──
const best = new Map();
for (let i = 0; i < all.length;) {
  let j = i; while (j < all.length && all[j].day === all[i].day) j++;
  for (let k = i; k < j; k++) all[k].prevMax = best.get(all[k].key) || 0;
  for (let k = i; k < j; k++) if (!all[k].cancelled) best.set(all[k].key, Math.max(best.get(all[k].key) || 0, all[k].price));
  i = j;
}
const latest = Math.max(...all.map(x => x.day));
const recent = all.filter(x => x.day > latest - LIST_DAYS).sort((a, b) => b.day - a.day || b.price - a.price);

// ── 3. 동 좌표 (지도 이름표 자리). config.coords → 보관본 → 오픈스트리트맵 검색 순서 ──
const COORDS = new URL('coords.json', DATA);
const saved = existsSync(COORDS) ? JSON.parse(readFileSync(COORDS, 'utf8')) : {};
const pts = [], pIdx = new Map();
for (const x of recent) {
  const k = `${x.lawd}|${x.dong}`;
  if (!pIdx.has(k)) { pIdx.set(k, pts.length); pts.push([x.dong, x.g, 0, 0, x.lawd]); }
}
async function geocode(lawd, dong) {
  const r = cfg.regions.find(r => r.code === lawd) || {};
  const qs = [`${r.name} ${dong}`, `${short(r.name)} ${dong}`];
  for (const q of qs) {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'apt-market-template/1.0 (github actions)' } });
      const j = await res.json();
      if (j[0]) return [+(+j[0].lat).toFixed(5), +(+j[0].lon).toFixed(5)];
    } catch {}
    await sleep(1100); // 오픈스트리트맵 규칙: 1초에 한 번
  }
  return null;
}
let geo = 0;
for (const p of pts) {
  const k = `${p[4]}|${p[0]}`;
  const c = cfg.coords[p[0]] || cfg.coords[k] || saved[k];
  if (c) { p[2] = +c[0]; p[3] = +c[1]; continue; }
  if (geo < 80) { const g = await geocode(p[4], p[0]); geo++; if (g) { saved[k] = g; p[2] = g[0]; p[3] = g[1]; } await sleep(1100); }
}
// 못 찾은 동은 같은 지역 이름표 근처에 둥글게 놓아요
const known = pts.filter(p => p[2]);
pts.filter(p => !p[2]).forEach((p, n) => {
  const near = known.filter(q => q[1] === p[1]).length ? known.filter(q => q[1] === p[1]) : known;
  const c = near.length ? [near.reduce((s, q) => s + q[2], 0) / near.length, near.reduce((s, q) => s + q[3], 0) / near.length]
    : cfg.map && cfg.map.lat ? [+cfg.map.lat, +cfg.map.lng] : [37.5665, 126.978];
  const a = n * 2.4, rr = 0.006 + 0.002 * n;
  p[2] = +(c[0] + Math.sin(a) * rr).toFixed(5); p[3] = +(c[1] + Math.cos(a) * rr * 1.25).toFixed(5);
});
writeFileSync(COORDS, JSON.stringify(saved, null, 0));
if (geo) console.log('동 좌표 새로 찾음', geo, '곳');

// ── 4. 목록 (data.json) ──
const base = latest - LIST_DAYS + 1;
const apts = [], aIdx = new Map();
const D = recent.map(x => {
  if (!aIdx.has(x.apt)) { aIdx.set(x.apt, apts.length); apts.push(x.apt); }
  return [pIdx.get(`${x.lawd}|${x.dong}`), aIdx.get(x.apt), Math.round(x.area * 100) / 100, x.floor, x.price, x.day - base, x.year, (x.direct ? 1 : 0) + (x.cancelled ? 2 : 0), x.prevMax];
});
const keyOf = x => `${aIdx.get(x.apt)}|${pIdx.get(`${x.lawd}|${x.dong}`)}|${Math.round(x.area)}`;
const need = new Set(recent.map(x => x.key));

// 1년 작은 그래프
const S = {}, byKey = new Map();
for (const x of all) if (need.has(x.key) && !x.cancelled && x.day > latest - SPARK_DAYS) { if (!byKey.has(x.key)) byKey.set(x.key, { x, v: [] }); byKey.get(x.key).v.push([x.day, x.price]); }
for (const { x, v } of byKey.values()) {
  const step = Math.max(1, Math.ceil(v.length / 10)), o = [];
  for (let k = 0; k < v.length; k += step) o.push(v[k]);
  if (o[o.length - 1] !== v[v.length - 1]) o.push(v[v.length - 1]);
  const f = [v.length]; let pd = 0; for (const p of o) { f.push(p[0] - pd, p[1]); pd = p[0]; }
  S[keyOf(x)] = f;
}

// 전체 거래 기록 (카드를 누르면 펼쳐지는 상세 그래프용)
const H = {}, hist = new Map();
for (const x of full) if (need.has(x.key)) { if (!hist.has(x.key)) hist.set(x.key, []); hist.get(x.key).push(x); }
for (const v of hist.values()) {
  const f = [v.length]; let pd = base;
  for (const x of v) { f.push(x.day - pd, x.price, x.floor, (x.direct ? 1 : 0) + (x.cancelled ? 2 : 0)); pd = x.day; }
  H[keyOf(v[0])] = f;
}

const bd = new Date(base * 864e5);
const out = {
  base: `${bd.getUTCFullYear()}-${pad(bd.getUTCMonth() + 1)}-${pad(bd.getUTCDate())}`, updated: new Date().toISOString(),
  groups: cfg.groups.map(g => g.name), pts: pts.map(p => p.slice(0, 4)), apts, D, S, hf: H_FILES,
};
writeFileSync(new URL('data.json', DATA), JSON.stringify(out));
const HDIR = new URL('h/', DATA);
rmSync(HDIR, { recursive: true, force: true }); mkdirSync(HDIR, { recursive: true });
const parts = Array.from({ length: H_FILES }, () => ({}));
for (const [k, v] of Object.entries(H)) parts[+k.split('|')[0] % H_FILES][k] = v;
parts.forEach((p, n) => writeFileSync(new URL(`${n}.json`, HDIR), JSON.stringify({ base: out.base, H: p })));
console.log('목록', D.length, '건, 최신 거래일', new Date(latest * 864e5).toISOString().slice(0, 10));

// 상가 실거래가 (config.json 에 "shop": true 일 때만)
if (cfg.shop) { const { runShop } = await import('./shop.mjs'); await runShop(cfg, KEY); }
