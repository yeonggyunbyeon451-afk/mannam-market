// 공통: config 읽기 + 색 하나로 전체 테마 만들기. 수강생은 고칠 필요 없어요.
(function () {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const str = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t); // t 만큼 b 쪽으로
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const W = [255, 255, 255], K = [0, 0, 0];
  const until = (c, bg, to, need) => { for (let t = 0; t <= 1.001; t += .04) { const m = mix(c, to, t); if (ratio(m, bg) >= need) return m; } return to; };

  function theme(color) {
    const c = hex(/^#[0-9a-f]{6}$/i.test(color || '') ? color : '#1f5fd1');
    const whiteOn = ratio(c, W) >= 3;
    const bgL = mix(c, W, .95), bgD = mix(c, K, .9), cardD = mix(c, K, .84);
    const wine = mix(c, K, .8), paper = mix(c, W, .95);
    const v = {
      '--pink': str(c),
      '--on': whiteOn ? '#ffffff' : str(mix(c, K, .82)),
      '--statbg': whiteOn ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.45)',
      '--hd1': str(mix(c, W, .3)), '--hd3': str(mix(c, K, .12)),
      '--pink2': `light-dark(${str(until(c, W, K, 4.6))},${str(until(c, cardD, W, 4.6))})`,
      '--bg': `light-dark(${str(bgL)},${str(bgD)})`,
      '--card': `light-dark(#ffffff,${str(cardD)})`,
      '--ink': `light-dark(${str(mix(c, K, .86))},${str(mix(c, W, .92))})`,
      '--mute': `light-dark(${str(until(mix(c, [110, 110, 110], .6), bgL, K, 4.6))},${str(until(mix(c, [170, 170, 170], .6), bgD, W, 4.6))})`,
      '--line': `light-dark(${str(mix(c, W, .8))},${str(mix(c, K, .66))})`,
      '--soft': `light-dark(${str(mix(c, W, .87))},${str(mix(c, K, .74))})`,
      // 명함용
      '--wine': str(wine), '--wine2': str(mix(c, K, .9)), '--wineglow': str(mix(c, K, .6)),
      '--paper': str(paper), '--paper2': str(mix(c, W, .84)),
      '--deep': str(until(c, paper, K, 4.6)),
      '--gold': str(until(mix(c, W, .25), wine, W, 6)),
      '--goldsoft': str(until(mix(c, [190, 190, 190], .55), wine, W, 4.6)),
      '--cbg': `light-dark(${str(mix(c, W, .9))},${str(mix(c, K, .9))})`,
    };
    const r = document.documentElement.style;
    for (const k in v) r.setProperty(k, v[k]);
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = str(wine);
    return v;
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  // 빌드 때 페이지 안에 넣어 둔 설정(window.CFG)을 쓰고, 없으면 config.json 을 읽어요
  function boot(run) {
    const go = cfg => { theme(cfg.color); run(cfg); credit(); };
    if (window.CFG) go(window.CFG);
    else fetch('config.json', { cache: 'no-cache' }).then(r => r.json()).then(raw => go(normalize(raw))).catch(() => go(normalize({})));
  }
  // 미리보기용 (빌드 없이 열었을 때): scripts/config.mjs 와 같은 규칙의 간단한 버전
  function normalize(raw) {
    const o = raw.office || {};
    let groups = (raw.groups || []).filter(g => g.name);
    if (!groups.length && raw.dongs) { const m = new Map(); raw.dongs.forEach(d => { const n = d.group || d.name; if (!m.has(n)) m.set(n, { name: n }); }); groups = [...m.values()]; }
    if (!groups.length) groups = (raw.regions || []).map(r => ({ name: (r.name || '').split(/\s+/).pop() }));
    const area = raw.area || groups.map(g => g.name).slice(0, 3).join('·');
    return { office: { position: '대표 공인중개사', logo: 'logo.png', ...o }, color: raw.color, area, groups: groups.map(g => g.name), title: raw.title || `${area} 아파트 실거래가 · 신고가` };
  }
  // 맨 아래 저작권 표시 (흐리고 작게)
  function credit() {
    if (window.OGTYPE || document.getElementById('cr')) return;
    const d = document.createElement('div'); d.id = 'cr';
    d.textContent = '© 담백한경제이프로 All rights reserved.';
    d.style.cssText = 'text-align:center;font-size:11px;letter-spacing:.02em;opacity:.38;padding:6px 0 calc(18px + env(safe-area-inset-bottom));color:inherit';
    document.body.appendChild(d);
  }
  window.T = { theme, boot, esc };
})();
