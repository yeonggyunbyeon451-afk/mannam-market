// 페이지 묶기: config.json 내용을 페이지에 넣고, 카톡 미리보기 그림을 만들어 _site/ 에 모아요.
// GitHub Actions가 이 _site 폴더를 GitHub Pages로 올려요.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, cpSync, readdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, ROOT } from './config.mjs';

const cfg = loadConfig();
// 워크플로가 '올릴지 말지' 알 수 있게 알려 줘요
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `ready=${cfg.ready}\n`, { flag: 'a' });
const OUT = new URL('_site/', ROOT);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const read = f => readFileSync(new URL(f, ROOT), 'utf8');
const copy = (from, to = from) => { if (existsSync(new URL(from, ROOT))) cpSync(new URL(from, ROOT), new URL(to, OUT), { recursive: true }); };
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
copy('assets');
copy('setup.html');
writeFileSync(new URL('.nojekyll', OUT), '');

// 아직 설정 전이면 설정 도우미만 올려요
if (!cfg.ready) {
  copy('setup.html', 'index.html');
  console.log('config.json 이 비어 있어서 설정 도우미 페이지만 올립니다.');
  process.exit(0);
}

// 주소: config.siteUrl → GitHub 저장소 이름으로 계산
const [owner = '', repo = ''] = (process.env.GITHUB_REPOSITORY || '').split('/');
let site = cfg.siteUrl || (owner ? (repo.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner.toLowerCase()}.github.io/` : `https://${owner.toLowerCase()}.github.io/${repo}/`) : '');
if (site && !site.endsWith('/')) site += '/';

// 페이지에 넣을 설정 (화면에 필요한 것만)
const O = cfg.office;
const client = { office: O, color: cfg.color, area: cfg.area, groups: cfg.groups.map(g => g.name), title: cfg.title, site, shop: cfg.shop };
const inject = html => html.replace('/*CFG*/null', JSON.stringify(client).replace(/</g, '\\u003c'));
const names = cfg.groups.map(g => g.name).join('·');
const PAGES = {
  'index.html': { title: cfg.title, desc: cfg.description || `${O.name}에서 알려 드리는 ${names} 아파트 실거래가와 신고가. 지도에서 바로 확인하세요. 매일 새벽 갱신.`, og: 'og.png' },
  'news.html': { title: `${cfg.area} 부동산 뉴스`, desc: `${O.name}에서 매일 새벽 모아 드리는 ${names} 재건축·분양·시세 소식.`, og: 'og-news.png' },
  'card.html': { title: `${O.name}${O.ceo ? ` · ${O.ceo} 대표` : ''}`, desc: `오늘의 ${cfg.area} 신고가와 부동산 뉴스가 매일 새로 담기는 명함이에요. 눌러서 뒤집어 보세요.`, og: 'og-card.png' },
};
if (cfg.shop) PAGES['shop.html'] = { title: `${cfg.area} 상가 실거래가`, desc: `${O.name}에서 알려 드리는 ${names} 상가·사무실·건물 매매 실거래가. 매일 새벽 갱신.`, og: 'og.png' };
for (const [file, p] of Object.entries(PAGES)) {
  const url = site + (file === 'index.html' ? '' : file);
  const meta = [
    `<meta name="description" content="${attr(p.desc)}">`,
    `<meta property="og:type" content="website">`,
    site && `<meta property="og:url" content="${attr(url)}">`,
    `<meta property="og:site_name" content="${attr(O.name)}">`,
    `<meta property="og:title" content="${attr(p.title)}">`,
    `<meta property="og:description" content="${attr(p.desc)}">`,
    `<meta property="og:image" content="${attr(site + p.og)}">`,
    `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].filter(Boolean).join('\n');
  let html = inject(read(file)).replace('<!--META-->', meta).replace(/<title>[^<]*<\/title>/, `<title>${attr(p.title)}</title>`);
  writeFileSync(new URL(file, OUT), html);
}

// 그림·자료 복사
for (const f of readdirSync(ROOT)) if (/\.(png|jpe?g|webp|gif|svg|ico)$/i.test(f)) copy(f);
copy('data/data.json', 'data.json');
copy('data/news.json', 'news.json');
if (cfg.shop) copy('data/shop.json', 'shop.json');
copy('data/h', 'h');
copy('config.json');

// 카톡 미리보기 그림: 직접 올린 og*.png 가 있으면 그것을 쓰고, 없으면 크롬으로 만들어요
const chrome = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(b => { try { execFileSync('which', [b], { stdio: 'ignore' }); return true; } catch { return false; } });
for (const [type, file] of [['market', 'og.png'], ['news', 'og-news.png'], ['card', 'og-card.png']]) {
  if (existsSync(new URL(file, ROOT))) { console.log(`${file}: 직접 올린 그림을 써요`); continue; }
  if (!chrome) { console.log(`::warning::크롬이 없어서 ${file} 을 만들지 못했어요`); continue; }
  const tmp = new URL(`.og-${type}.html`, ROOT);
  writeFileSync(tmp, inject(read('scripts/og.html')).replace(`/*TYPE*/'market'`, JSON.stringify(type)));
  try {
    execFileSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      '--window-size=1200,630', '--virtual-time-budget=15000', '--run-all-compositor-stages-before-draw',
      `--screenshot=${fileURLToPath(new URL(file, OUT))}`, tmp.href], { stdio: 'ignore', timeout: 90000 });
    console.log(`${file} 만들었어요`);
  } catch (e) { console.log(`::warning::${file} 을 만들지 못했어요 (${e.message})`); }
  unlinkSync(tmp);
}
console.log('완성:', site || '(주소는 GitHub에서 정해져요)');
