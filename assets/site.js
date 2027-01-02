/* ミニゲーム広場 共通スクリプト
   お気に入り・最近遊んだ・NEWマーク（ブラウザに保存）と、プレイ数（Cloudflare Worker）を扱う */
(() => {
  const API = 'https://api.lablab-studio.com';
  const MIN_SHOW = 100;          // この回数に届くまでプレイ数は出さない
  const NEW_DAYS = 30;           // 追加日からこの日数だけ NEW を付ける
  const EN = document.documentElement.lang === 'en';
  const T = EN
    ? { add: 'Add to favorites', remove: 'Remove from favorites', plays: n => n.toLocaleString('en-US') + ' plays' }
    : { add: 'お気に入りに追加', remove: 'お気に入りから外す',
        plays: n => (n >= 10000 ? Math.floor(n / 1000) / 10 + '万' : n.toLocaleString('ja-JP')) + ' plays' };

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let favs = load('ll_favs', []);
  let recent = load('ll_recent', []);
  const $$ = s => Array.from(document.querySelectorAll(s));

  /* お気に入り */
  function paintFavs() {
    for (const b of $$('.fav[data-game]')) {
      const on = favs.includes(b.dataset.game);
      b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', on ? T.remove : T.add);
      b.title = on ? T.remove : T.add;
    }
  }
  let mode = 'all';
  function filter() {
    const cards = $$('#games-grid .card');
    if (!cards.length) return;
    let shown = 0;
    for (const c of cards) { c.hidden = mode === 'fav' && !favs.includes(c.dataset.game); if (!c.hidden) shown++; }
    const empty = document.querySelector('.fav-empty');
    if (empty) empty.hidden = shown > 0;
    for (const b of $$('[data-filter]')) b.setAttribute('aria-pressed', b.dataset.filter === mode);
  }
  document.addEventListener('click', e => {
    const f = e.target.closest('.fav[data-game]');
    if (f) {
      e.preventDefault();
      const g = f.dataset.game;
      favs = favs.includes(g) ? favs.filter(x => x !== g) : [...favs, g];
      save('ll_favs', favs); paintFavs(); filter();
      return;
    }
    const c = e.target.closest('[data-filter]');
    if (c) { mode = c.dataset.filter; filter(); }
  });

  /* NEW マーク */
  const now = Date.now();
  for (const c of $$('.card[data-added]')) {
    const t = Date.parse(c.dataset.added);
    const tag = c.querySelector('.new');
    if (tag && t && now - t < NEW_DAYS * 864e5) tag.hidden = false;
  }

  /* 最近遊んだ（トップのみ） */
  const box = document.getElementById('recent');
  if (box) {
    const cards = new Map($$('#games-grid .card').map(c => [c.dataset.game, c]));
    const list = recent.filter(g => cards.has(g)).slice(0, 6);
    if (list.length) {
      const row = box.querySelector('.recent-row');
      for (const g of list) {
        const src = cards.get(g);
        const a = document.createElement('a');
        a.className = 'recent-item';
        a.href = src.querySelector('.card-link').getAttribute('href');
        const img = document.createElement('img');
        img.src = src.querySelector('.thumb').getAttribute('src');
        img.alt = '';
        img.width = 96; img.height = 96;
        const name = document.createElement('span');
        name.textContent = src.querySelector('h3').textContent;
        a.append(img, name);
        row.append(a);
      }
      box.hidden = false;
    }
  }

  /* プレイ数。トップではランキングと「いま人気No.1」も作る */
  const slots = $$('.plays[data-game]');
  if (slots.length) {
    fetch(API + '/counts').then(r => (r.ok ? r.json() : {})).then(c => {
      for (const s of slots) {
        const n = Number(c[s.dataset.game]) || 0;
        if (n >= MIN_SHOW) s.textContent = T.plays(n);
      }
      ranking(c);
    }).catch(() => {});
  }
  function ranking(c) {
    const sec = document.getElementById('rank');
    if (!sec) return;
    const list = $$('#games-grid .card').map(el => ({ el, g: el.dataset.game, n: Number(c[el.dataset.game]) || 0 }))
      .sort((a, b) => b.n - a.n).slice(0, 3).filter(x => x.n > 0);
    if (!list.length || list[0].n < MIN_SHOW) return;
    const ol = sec.querySelector('.rank');
    list.forEach((x, i) => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.href = x.el.querySelector('.card-link').getAttribute('href');
      const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = i + 1;
      const img = document.createElement('img'); img.src = x.el.querySelector('.thumb').getAttribute('src'); img.alt = ''; img.width = 72; img.height = 54;
      const tx = document.createElement('span'), b = document.createElement('b'), sm = document.createElement('small');
      b.textContent = x.el.querySelector('h3').textContent;
      sm.textContent = x.n >= MIN_SHOW ? T.plays(x.n) : '';
      tx.append(b, sm); a.append(rk, img, tx); li.append(a); ol.append(li);
    });
    sec.hidden = false;
    const badge = document.querySelector('.badge[data-feat]');
    if (badge && badge.dataset.feat === list[0].g) badge.textContent = EN ? 'No.1 right now' : 'いま人気 No.1';
  }

  /* ゲーム開始時に呼ばれる */
  window.LL = {
    played(g) {
      if (!g) return;
      recent = [g, ...recent.filter(x => x !== g)].slice(0, 10);
      save('ll_recent', recent);
      try { fetch(API + '/play', { method: 'POST', body: g, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {}); } catch (e) {}
    },
  };

  /* 表示の切り替え（トップのゲーム一覧）。スマホは最初から小さく並べる */
  const grid = document.getElementById('games-grid');
  function setView(v, keep) {
    if (!grid) return;
    grid.classList.toggle('compact', v === 'compact');
    for (const b of $$('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === v);
    if (keep) { try { localStorage.setItem('ll_view', v); } catch (e) {} }
  }
  if (grid) {
    let v = null; try { v = localStorage.getItem('ll_view'); } catch (e) {}
    setView(v || (matchMedia('(max-width: 600px)').matches ? 'compact' : 'large'));
    document.addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view, true); });
  }

  paintFavs(); filter();
})();
