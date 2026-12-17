// 구글 뉴스(RSS) → data/news.json (우리 지역 부동산 뉴스). 키가 필요 없어요.
// 검색어와 지역 낱말은 config.json 의 지역 버튼(groups)에서 자동으로 만들어요.
// 구글 뉴스가 응답하지 않으면 기존 news.json 을 그대로 두고 조용히 끝나요.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { loadConfig, newsWords, short, ROOT } from './config.mjs';

const cfg = loadConfig();
if (!cfg.ready) { console.log('config.json 이 아직 비어 있어서 뉴스는 건너뛰어요.'); process.exit(0); }

const RSS = process.env.NEWS_RSS_URL || 'https://news.google.com/rss/search';
mkdirSync(new URL('data/', ROOT), { recursive: true });
const OUT = new URL('data/news.json', ROOT);

// 지역 버튼마다 기사 제목에서 찾을 낱말
const AREAS = newsWords(cfg);
// 이 낱말만 있어도 기사를 남겨요 (지역 표시 없이 '전체'에만 보여요). 예: 시 이름
const GENERAL = [...new Set([...cfg.news.general, ...cfg.regions.map(r => r.name.split(/\s+/)).filter(p => p.length === 3).map(p => p[1].replace(/[시군]$/, '')).filter(w => w.length >= 2)])];
// 검색어: 직접 적은 것이 있으면 그것만, 없으면 지역 낱말 × (아파트, 재건축) 로 만들어요
const QUERIES = cfg.news.queries.length ? cfg.news.queries : (() => {
  const q = new Set();
  AREAS.forEach(ws => ws.slice(0, 3).forEach(w => { q.add(`${w} 아파트`); q.add(`${w} 재건축`); }));
  cfg.regions.forEach(r => q.add(`${short(r.name)} 부동산`));
  GENERAL.forEach(w => q.add(`${w} 아파트`));
  cfg.news.extra.forEach(w => q.add(w));
  return [...q].slice(0, 24);
})();
console.log('검색어:', QUERIES.join(', '));
console.log('지역 낱말:', AREAS.map((w, i) => `${cfg.groups[i].name}=[${w.join(',')}]`).join(' '));

const RE_WORDS = /아파트|부동산|재건축|재개발|리모델링|분양|청약|전세|월세|매매|집값|시세|신고가|실거래|입주|정비|조합|토지거래|단지|주택|래미안|자이|힐스테이트|아크로|푸르지오|디에이치|르엘|써밋|e편한|더샵|롯데캐슬|아이파크|데시앙|오티에르/;
const NOISE = /소방|화재|음식물|쓰레기|세미나|봉사|기부|축제|부고|인사\]/;
const NOT_NEWS = /브런치|프리미엄콘텐츠|^Daum$|블로그|티스토리|YouTube|유튜브|카페/i;
const KEEP_DAYS = 30, KEEP_MAX = 60;

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ''; };
const norm = t => t.replace(/[^가-힣a-zA-Z0-9]/g, '').slice(0, 24);
// 같은 소식을 여러 언론사가 쓴 기사 묶기
const grams = t => { const s = t.replace(/\[[^\]]*\]/g, '').replace(/[^가-힣a-zA-Z0-9]/g, ''); const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
const quoted = t => (t.match(/['‘"“]([^'’"”]{4,})['’"”]/g) || []).map(q => q.slice(1, -1).replace(/\s/g, ''));
function sameStory(a, b) {
  if (Math.abs(Date.parse(a.p) - Date.parse(b.p)) > 4 * 864e5) return false;
  const qa = quoted(a.t), qb = quoted(b.t);
  if (qa.some(q => qb.includes(q))) return true;
  const ga = grams(a.t), gb = grams(b.t); let n = 0;
  for (const v of ga) if (gb.has(v)) n++;
  return n / Math.max(1, Math.min(ga.size, gb.size)) >= 0.5;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function search(q) {
  const qs = new URLSearchParams({ q: `${q} when:30d`, hl: 'ko', gl: 'KR', ceid: 'KR:ko' });
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await fetch(`${RSS}?${qs}`, { headers: { 'User-Agent': 'Mozilla/5.0 (news-bot)' } });
      const xml = await r.text();
      if (r.ok && xml.includes('<rss')) return xml.split('<item>').slice(1);
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (t === 3) { console.log(`::warning::'${q}' 검색 실패: ${e.message}`); return null; }
      await sleep(2000 * t);
    }
  }
}

let old = [];
if (existsSync(OUT)) { try { old = JSON.parse(readFileSync(OUT, 'utf8')).items || []; } catch {} }
// 지역 설정이 바뀌었으면 예전 기사의 지역 표시를 다시 계산해요
const areasOf = t => AREAS.map((ws, i) => ws.some(w => t.includes(w)) ? i : -1).filter(i => i >= 0);
const keep = t => { const a = areasOf(t); return (a.length || GENERAL.some(g => t.includes(g))) && RE_WORDS.test(t) && !NOISE.test(t) ? a : null; };
old = old.map(x => ({ ...x, a: keep(x.t) })).filter(x => x.a);

const found = [];
let ok = 0;
for (const q of QUERIES) {
  const items = await search(q);
  if (items) ok++;
  for (const it of items || []) {
    const s = tag(it, 'source');
    let t = tag(it, 'title');
    if (s && t.endsWith(' - ' + s)) t = t.slice(0, -(s.length + 3)).trim();
    const u = tag(it, 'link'), p = new Date(tag(it, 'pubDate'));
    if (!t || !/^https?:\/\//.test(u) || isNaN(p) || NOT_NEWS.test(s)) continue;
    const a = keep(t);
    if (a) found.push({ t, d: '', u, s, p: p.toISOString(), a });
  }
  await sleep(800);
}
if (ok === 0) { console.log('::warning::구글 뉴스를 하나도 받지 못해서 기존 news.json 을 그대로 둡니다.'); process.exit(0); }

const since = Date.now() - KEEP_DAYS * 864e5;
const seenU = new Set(), seenT = new Set(), items = [];
for (const x of [...found, ...old].sort((a, b) => b.p.localeCompare(a.p))) {
  if (Date.parse(x.p) < since || Date.parse(x.p) > Date.now() + 36e5) continue;
  const nt = norm(x.t);
  if (seenU.has(x.u) || seenT.has(nt) || items.some(k => sameStory(k, x))) continue;
  seenU.add(x.u); seenT.add(nt); items.push(x);
}
const outItems = items.slice(0, KEEP_MAX);
writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), groups: cfg.groups.map(g => g.name), items: outItems }));
console.log(`뉴스 ${outItems.length}건 저장 (이번에 찾은 관련 기사 ${found.length}건)`);
