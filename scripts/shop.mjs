// 국토교통부 상업업무용 부동산(상가·사무실·건물) 매매 실거래가 → data/shop.json
// config.json 에 "shop": true 가 있을 때만 update.mjs 가 마지막에 불러요.
// 공공데이터포털에서 '국토교통부_상업업무용 부동산 매매 실거래가 자료'를 따로 활용신청해야 해요 (같은 인증키).
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { groupOf, baseDong, ROOT } from './config.mjs';

const API = process.env.SHOP_API || 'https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade';
const MONTHS = 37;        // 약 3년 (상가는 거래가 적어서 넓게 봐요)
const CACHE_AFTER = 3;    // 3달보다 오래된 달은 data/cache 에 보관 (신고가 늦게 올라오는 것 대비)
const pad = n => String(n).padStart(2, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? m[1].trim() : ''; };
const pick = (p, ...ts) => { for (const t of ts) { const v = tag(p, t); if (v) return v; } return ''; };
const num = v => +String(v || '').replace(/,/g, '') || 0;
const ERR = { '30': '인증키가 등록되지 않았어요', '22': '오늘 쓸 수 있는 호출 수를 넘었어요', '20': "'상업업무용 부동산 매매 실거래가 자료' 활용신청이 안 돼 있어요", '31': '인증키 사용 기간이 끝났어요' };

function months() {
  const now = new Date(Date.now() + 9 * 3600e3), out = [];
  for (let i = 0; i < MONTHS; i++) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); out.push(`${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}`); }
  return out;
}

let shown = false;
async function fetchMonth(KEY, lawd, ym) {
  const items = [];
  for (let page = 1; page < 30; page++) {
    const url = `${API}?serviceKey=${encodeURIComponent(KEY)}&LAWD_CD=${lawd}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=${page}`;
    let xml = '';
    for (let t = 0; t < 4; t++) {
      try { const r = await fetch(url); xml = await r.text(); if (r.ok && xml.includes('<resultCode>')) break; } catch (e) { xml = String(e); }
      await sleep(1500 * (t + 1));
    }
    const code = tag(xml, 'resultCode') || (xml.match(/<returnReasonCode>(\d+)/) || [])[1];
    if (code !== '000' && code !== '00') { const e = new Error(`${lawd} ${ym}: ${ERR[code] || tag(xml, 'resultMsg') || tag(xml, 'returnAuthMsg') || xml.slice(0, 200)}`); e.code = code; throw e; }
    const parts = xml.split('<item>').slice(1);
    if (parts.length && !shown) { shown = true; console.log('상가 자료 항목:', [...new Set([...parts[0].matchAll(/<([A-Za-z가-힣]+)>/g)].map(m => m[1]))].join(', ')); }
    for (const p of parts) {
      const y = pick(p, 'dealYear', '년'), m = pick(p, 'dealMonth', '월'), d = pick(p, 'dealDay', '일');
      items.push({
        dong: pick(p, 'umdNm', '법정동'), jibun: pick(p, 'jibun', '지번'),
        use: pick(p, 'buildingUse', '건물주용도'), kind: pick(p, 'buildingType', '유형'), zone: pick(p, 'landUse', '용도지역'),
        bAr: num(pick(p, 'buildingAr', '건물면적')), lAr: num(pick(p, 'plottageAr', '대지면적')),
        floor: pick(p, 'floor', '층'), year: num(pick(p, 'buildYear', '건축년도')),
        price: num(pick(p, 'dealAmount', '거래금액')), date: `${y}-${pad(m)}-${pad(d)}`,
        direct: pick(p, 'dealingGbn', '거래유형') === '직거래', cancelled: pick(p, 'cdealType', '해제여부') === 'O',
        share: /지분/.test(pick(p, 'shareDealingType', '지분거래구분')),
      });
    }
    if (page * 1000 >= num(tag(xml, 'totalCount'))) break;
  }
  return items;
}

export async function runShop(cfg, KEY) {
  const DATA = new URL('data/', ROOT), CACHE = new URL('cache/', DATA);
  mkdirSync(CACHE, { recursive: true });
  const all = [], recent = new Set(months().slice(0, CACHE_AFTER));
  let fetched = 0;
  try {
    for (const r of cfg.regions) for (const ym of months()) {
      const cf = new URL(`shop_${r.code}_${ym}.json`, CACHE);
      let items;
      if (!recent.has(ym) && existsSync(cf)) items = JSON.parse(readFileSync(cf, 'utf8'));
      else { items = await fetchMonth(KEY, r.code, ym); fetched++; if (!recent.has(ym)) writeFileSync(cf, JSON.stringify(items)); await sleep(150); }
      for (const x of items) all.push({ ...x, lawd: r.code });
    }
  } catch (e) {
    console.log(`::warning::상가 실거래가를 받지 못했어요: ${e.message}`);
    writeFileSync(new URL('shop.json', DATA), JSON.stringify({ updated: new Date().toISOString(), error: e.code === '20' ? 'apply' : 'fail', msg: e.message, groups: cfg.groups.map(g => g.name), items: [] }));
    return;
  }
  // 지역 버튼에 맞추고 날짜 순으로
  const rows = [];
  for (const x of all) {
    const g = groupOf(cfg, x.lawd, baseDong(x.dong));
    if (g < 0 || !x.price || !/^\d{4}-\d\d-\d\d$/.test(x.date)) continue;
    rows.push(x);
    x.g = g;
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const uses = [...new Set(rows.map(x => x.use).filter(Boolean))];
  const out = {
    updated: new Date().toISOString(), groups: cfg.groups.map(g => g.name), uses,
    // [날짜, 버튼, 동, 지번, 용도번호, 집합(1)/일반(0), 층, 건물㎡, 대지㎡, 금액(만원), 건축년도, 표시(1직거래 2해제 4지분), 용도지역]
    items: rows.map(x => [x.date, x.g, x.dong, x.jibun, uses.indexOf(x.use), /집합/.test(x.kind) ? 1 : 0, x.floor, x.bAr, x.lAr, x.price, x.year,
      (x.direct ? 1 : 0) + (x.cancelled ? 2 : 0) + (x.share ? 4 : 0), x.zone]),
  };
  writeFileSync(new URL('shop.json', DATA), JSON.stringify(out));
  console.log('상가 실거래', rows.length, '건 (새로 받은 달', fetched, '개)');
}
