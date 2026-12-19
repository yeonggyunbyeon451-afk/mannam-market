// 구글 뉴스(RSS) → data/news.json (우리 지역 부동산 뉴스). 키가 필요 없어요.
// 분당 지역이 명확한 부동산 뉴스만 수집하고 기존 기사에도 같은 조건을 적용해요.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { loadConfig, ROOT } from './config.mjs';

const cfg = loadConfig();
if (!cfg.ready) { console.log('config.json 이 아직 비어 있어서 뉴스는 건너뛰어요.'); process.exit(0); }

const RSS = process.env.NEWS_RSS_URL || 'https://news.google.com/rss/search';
mkdirSync(new URL('data/', ROOT), { recursive: true });
const OUT = new URL('data/news.json', ROOT);

// 만남마켓: 분당구임을 제목에서 확인할 수 있는 기사만 수집해요.
const LOCAL = /분당|미금역/;
const SEONGNAM = /성남(?:시)?/;
// 동 이름의 접미사를 제거하지 않아요. 구미(경북), 금곡(타 지역)과 구별합니다.
// 분당구로 설정된 동만 지역 단지명으로도 분류합니다. 타 지역 동명·마을명은 기존 지역 확인 조건으로 차단합니다.
const ALIASES = {
  금곡동: ['청솔마을'],
  구미동: ['까치마을', '하얀마을', '무지개마을'],
  정자동: ['정든마을', '상록마을', '한솔마을', '느티마을', '더샵 분당하이스트'],
};
const AREAS = cfg.groups.map(g => [...new Set([...(g.dongs.length ? g.dongs : [g.name]), ...(g.code === '41135' ? ALIASES[g.name] || [] : [])])]);
const OUTSIDE = /경북|경상북도|구미시|형곡(?:동)?|구미옥계|인천|부산|남양주|양산|수원|화성|진주|울산|대구|광주광역시|서울|용인|고양|안산|천안|포항|경산/;
const QUERIES = cfg.news.queries.length ? cfg.news.queries : (() => {
  const q = new Set();
  AREAS.forEach(ws => ws.forEach(w => {
    q.add('"분당" "' + w + '" 부동산');
    q.add('"성남" "' + w + '" 아파트');
    // 같은 동명·마을명이 있는 다른 시군이 검색되는 것을 줄입니다.
    if (/동$/.test(w)) q.add('"분당" "' + w + '" 재건축');
  }));
  ['분당 아파트', '분당 재건축', '분당 부동산', '미금역 부동산'].forEach(w => q.add(w));
  cfg.news.extra.forEach(w => q.add(w));
  return [...q].slice(0, 36);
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

let previous = {};
if (existsSync(OUT)) { try { previous = JSON.parse(readFileSync(OUT, 'utf8')); } catch {} }
let old = previous.items || [];
// 지역 설정이 바뀌었으면 예전 기사의 지역 표시를 다시 계산해요
const areasOf = t => AREAS.map((ws, i) => ws.some(w => t.includes(w)) ? i : -1).filter(i => i >= 0);
const keep = t => {
  if (typeof t !== 'string' || !RE_WORDS.test(t) || NOISE.test(t) || OUTSIDE.test(t)) return null;
  const a = areasOf(t);
  // 지역이 불명확하면 기사 수가 줄더라도 노출하지 않습니다.
  return LOCAL.test(t) || (SEONGNAM.test(t) && a.length) ? a : null;
};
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
if (ok === 0) console.log('::warning::구글 뉴스 수집 실패: 기존 기사에도 지역 필터를 적용합니다.');

const since = Date.now() - KEEP_DAYS * 864e5;
const seenU = new Set(), seenT = new Set(), items = [];
for (const x of [...found, ...old].sort((a, b) => b.p.localeCompare(a.p))) {
  if (Date.parse(x.p) < since || Date.parse(x.p) > Date.now() + 36e5) continue;
  const nt = norm(x.t);
  if (seenU.has(x.u) || seenT.has(nt) || items.some(k => sameStory(k, x))) continue;
  seenU.add(x.u); seenT.add(nt); items.push(x);
}
// 분당 전체 기사가 많아도 지역별 확인 기사를 최대 10건씩 먼저 확보합니다.
const priority = new Set();
for (let i = 0; i < AREAS.length; i++) {
  for (const x of items.filter(x => x.a.includes(i)).slice(0, 10)) priority.add(x);
}
const outItems = [...priority, ...items.filter(x => !priority.has(x))].slice(0, KEEP_MAX).sort((a,b) => b.p.localeCompare(a.p));
writeFileSync(OUT, JSON.stringify({ updated: ok > 0 ? new Date().toISOString() : (previous.updated || null), groups: cfg.groups.map(g => g.name), items: outItems }));
console.log(`뉴스 ${outItems.length}건 저장 (이번에 찾은 관련 기사 ${found.length}건)`);
