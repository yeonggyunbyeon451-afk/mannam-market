// config.json 을 읽어서 모든 스크립트가 같은 모양으로 쓰도록 정리해요.
// 수강생은 이 파일을 고칠 필요가 없어요. config.json 만 바꾸면 됩니다.
import { readFileSync, existsSync, readdirSync } from 'node:fs';

export const ROOT = new URL('../', import.meta.url);

export function loadConfig() {
  let raw = {};
  try { raw = JSON.parse(readFileSync(new URL('config.json', ROOT), 'utf8')); }
  catch (e) { console.log(`::error::config.json 을 읽지 못했어요. 쉼표나 따옴표가 빠졌는지 확인해 주세요. (${e.message})`); }
  // 다운로드할 때 'config (1).json'처럼 이름이 바뀌어 올라온 경우: 빈 config.json 대신 그 파일을 써요
  const filled = c => !!(c && c.office && String(c.office.name || '').trim() && (c.regions || []).length);
  if (!filled(raw)) {
    const alt = readdirSync(ROOT).filter(f => /^config\s*\(\d+\)\.json$/i.test(f))
      .sort((a, b) => +b.match(/\d+/)[0] - +a.match(/\d+/)[0]);
    for (const f of alt) {
      try {
        const c = JSON.parse(readFileSync(new URL(f, ROOT), 'utf8'));
        if (filled(c)) { raw = c; console.log(`::warning::config.json 이 비어 있어서 '${f}' 를 대신 읽었어요. 파일 이름을 config.json 으로 바꿔 두면 좋아요.`); break; }
      } catch {}
    }
  }
  const o = raw.office || {};
  const office = {
    name: s(o.name), ceo: s(o.ceo), position: s(o.position) || '대표 공인중개사',
    regNo: s(o.regNo), bizNo: s(o.bizNo), address: s(o.address), mapQuery: s(o.mapQuery),
    phone: s(o.phone), mobile: s(o.mobile), kakao: s(o.kakao), slogan: s(o.slogan),
    logo: s(o.logo), photo: s(o.photo), blog: s(o.blog), naverLand: s(o.naverLand), callMobile: o.callMobile !== false,
  };
  // 그림 파일: config에 이름이 없으면 logo.* / profile.* 를 찾아요
  const files = readdirSync(ROOT).filter(f => /\.(png|jpe?g|webp|gif|svg)$/i.test(f));
  const find = (want, re) => (want && files.find(f => f.toLowerCase() === want.toLowerCase())) || files.find(f => re.test(f)) || '';
  office.logo = find(office.logo, /^logo\.(png|jpe?g|webp|svg|gif)$/i);
  office.photo = find(office.photo, /^(profile|photo)\.(png|jpe?g|webp)$/i);
  // 설정에 적은 사진 이름과 올린 파일 이름이 다르면(예: '사진.png' ↔ '사진1.jpg'), 로고·카톡그림이 아닌 남은 사진 하나를 써요
  if (o.photo && !office.photo) {
    const rest = files.filter(f => f !== office.logo && !/^og/i.test(f) && /\.(png|jpe?g|webp)$/i.test(f));
    if (rest.length === 1) { office.photo = rest[0]; console.log(`::warning::config.json 의 사진 '${o.photo}' 이 없어서 '${rest[0]}' 을 대신 썼어요.`); }
    else console.log(`::warning::config.json 의 사진 '${o.photo}' 을 저장소에서 찾지 못했어요. 같은 이름으로 올려 주세요.`);
  }

  const regions = (raw.regions || []).map(r => ({ code: s(r.code), name: s(r.name) })).filter(r => /^\d{5}$/.test(r.code));

  // 지역 버튼(묶음). 예전 설정 도우미의 dongs 형식도 읽어요.
  let groups = (raw.groups || []).map(g => ({ name: s(g.name), code: s(g.code), dongs: (g.dongs || []).map(s).filter(Boolean), news: (g.news || []).map(s).filter(Boolean) }));
  const coords = { ...(raw.coords || {}) };
  if (!groups.length && Array.isArray(raw.dongs)) {
    for (const d of raw.dongs) {
      const name = s(d.group) || s(d.name);
      let g = groups.find(x => x.name === name);
      if (!g) groups.push(g = { name, code: '', dongs: [], news: [] });
      if (d.code) g.code = s(d.code); else if (d.name) g.dongs.push(s(d.name));
      if (d.name && d.lat && d.lng && !d.code) coords[s(d.name)] = [+d.lat, +d.lng];
    }
  }
  // '당산동1가'처럼 나뉜 동은 '당산동' 하나로 봐요. 이름이 같은 버튼은 하나로 합쳐요.
  const merged = [];
  for (const g of groups) {
    const had = g.dongs.length;
    g.dongs = [...new Set(g.dongs.map(baseDong))].filter(d => !merged.some(m => m.name !== g.name && m.code === g.code && m.dongs.includes(d)));
    if (!g.name || (had && !g.dongs.length) || !(g.code || g.dongs.length)) continue;
    const same = merged.find(m => m.name === g.name && m.code === g.code && !!m.dongs.length === !!g.dongs.length);
    if (same) { same.dongs = [...new Set([...same.dongs, ...g.dongs])]; same.news = [...new Set([...same.news, ...g.news])]; }
    else merged.push(g);
  }
  groups = merged;
  if (!groups.length) groups = regions.map(r => ({ name: short(r.name) || r.code, code: r.code, dongs: [], news: [] }));

  const area = s(raw.area) || groups.map(g => g.name).slice(0, 3).join('·');
  const n = raw.news || {};
  const cfg = {
    office, area, regions, groups, coords,
    color: /^#[0-9a-f]{6}$/i.test(s(raw.color)) ? s(raw.color) : '#1f5fd1',
    title: s(raw.title) || `${area} 아파트 실거래가 · 신고가`,
    description: s(raw.description),
    map: raw.map || null,
    news: { queries: (n.queries || []).map(s).filter(Boolean), extra: (n.extra || []).map(s).filter(Boolean), general: (n.general || []).map(s).filter(Boolean) },
    siteUrl: s(raw.siteUrl),
    shop: raw.shop === true,
  };
  cfg.ready = !!(office.name && regions.length);
  return cfg;
}

const s = v => (v == null ? '' : String(v)).trim();
// '영등포동1가' → '영등포동' (을지로1가처럼 '동'이 없는 이름은 그대로)
export const baseDong = d => String(d || '').replace(/동\d+가$/, '동');
// '서울 서초구' → '서초구', '경기 수원시 영통구' → '영통구'
export const short = name => (name || '').split(/\s+/).pop();

// 거래 한 건이 어느 지역 버튼에 들어가는지 (없으면 -1 = 빼요)
export function groupOf(cfg, lawd, dong) {
  let i = cfg.groups.findIndex(g => g.dongs.includes(dong) && (!g.code || g.code === lawd));
  if (i < 0) i = cfg.groups.findIndex(g => !g.dongs.length && g.code === lawd);
  return i;
}

// 뉴스에서 지역을 알아보는 낱말: 버튼 이름을 · / , 로 나눈 것 + 동 이름(끝의 '동' 뺀 것)
export function newsWords(cfg) {
  return cfg.groups.map(g => {
    const w = new Set(g.news);
    for (const p of g.name.split(/[·\/,\s]+/)) {
      if (p.length < 2 || /전체$|^(기타|일대|주변|외|그외|나머지)$/.test(p)) continue;
      w.add(p);
      if (p.length > 2 && /[시구군동]$/.test(p)) w.add(p.slice(0, -1));
    }
    for (const d of g.dongs) { const b = d.replace(/\d*(동|가|리)$/, ''); w.add(b.length >= 2 ? b : d); }
    if (g.code && !g.dongs.length) { const r = cfg.regions.find(r => r.code === g.code); if (r) { const k = short(r.name); w.add(k); if (k.length > 2) w.add(k.replace(/[구시군]$/, '')); } }
    return [...w].filter(x => x.length >= 2);
  });
}

export { existsSync };
