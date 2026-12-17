// Paste into open.spotify.com, signed in as the account that owns the "Radio Rosetta" show (formerly "Fourteen Stations").
// Builds each station's public playlist in run order (DJ break episode, 3 songs, ... = 32 items) using only the
// web player's own menus: each song or episode page > More options > Add to playlist > the station playlist.
// (The playlist's own search box can't be used for breaks: Spotify search doesn't list a new episode for hours.)
// No Web API calls. Data:
//   stations.json and spotify-isrc.json ({appleId: [isrc, album]}) from the player site;
//   localStorage.__fs_tracks: ISRC -> search result rows [{id, name, artists, album, dur}] (made by __searchAll);
//   localStorage.__fs_eps: episode title -> episode id (made by __episodeIds from the show page).
// Monthly use: __searchAll(), then __episodeIds(), then for each station: open its playlist (or __newPlaylist()
// and __details(slug) for a new one), remove last month's items, and __buildStation(slug, playlistId).
window.__BASE = 'https://sehanthomas888.github.io/fourteen-stations/';
window.__SHOW = '5m3R9FWYfILrG3DbmHr7Lv';
// Timers from a Web Worker: a hidden or background tab throttles page timers to once a minute (17 Dec 2026).
window.__sleep = (() => { const wk = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)']))); let seq = 0; const cbs = {}; wk.onmessage = e => { cbs[e.data](); delete cbs[e.data]; }; return ms => new Promise(r => { const id = ++seq; cbs[id] = r; wk.postMessage({id, ms}); }); })();
window.__waitFor = async (fn, ms = 60000, what = '') => {
  const t = Date.now();
  while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await window.__sleep(300); }
  throw new Error('timeout: ' + what);
};
window.__setV = (el, v) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true}));
};
window.__norm = s => (s || '').toLowerCase().replace(/\s+-\s+(single|ep)$/, '').replace(/[’']/g, "'").trim();
// In-app navigation (keeps these helpers alive).
window.__go = path => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate', {state: {}})); };
window.__data = async () => {
  const st = await (await fetch(window.__BASE + 'stations.json', {cache: 'no-store'})).json();
  const m = (st.edition || '').match(/([A-Za-z]+)\s+(\d{4})/);
  st.ed = m ? m[1].slice(0, 3) + ' ' + m[2] : '';
  window.__ISRC = await (await fetch(window.__BASE + 'spotify-isrc.json', {cache: 'no-store'})).json();
  return st;
};

// 1. Find every song by ISRC on the search page (saved as it goes; rerun to retry timeouts).
window.__readRows = () => [...document.querySelectorAll('[data-testid="tracklist-row"]')].map(r => {
  const t = r.querySelector('a[href*="/track/"]');
  const al = r.querySelector('a[href*="/album/"]');
  return {id: t && t.getAttribute('href').split('/track/')[1].split('?')[0], name: t && t.textContent,
    artists: [...r.querySelectorAll('a[href*="/artist/"]')].map(a => a.textContent).join(', '),
    album: al && al.textContent, dur: (r.innerText.match(/\d+:\d\d/g) || []).pop()};
});
window.__searchAll = async () => {
  const st = await window.__data();
  const L = [...new Set(st.stations.flatMap(s => s.items.filter(x => x.t === 'song').map(x => (window.__ISRC[x.id] || [])[0]).filter(Boolean)))];
  const sp = JSON.parse(localStorage.__fs_tracks || '{}');
  window.__Q = {todo: L.filter(x => !(Array.isArray(sp[x]) && sp[x].length)).length, done: 0, empty: 0, timeouts: 0, running: true};
  for (const isrc of L) {
    if (Array.isArray(sp[isrc]) && sp[isrc].length) continue;
    const prev = (window.__readRows()[0] || {}).id;
    window.__go('/search/isrc%3A' + isrc + '/tracks');
    let res = null; const t = Date.now();
    while (Date.now() - t < 10000) {
      await window.__sleep(400);
      const rows = window.__readRows();
      if (rows.length && rows[0].id !== prev) { await window.__sleep(700); res = window.__readRows(); break; }
      if (/No results found/i.test(document.querySelector('main')?.innerText || '')) { res = []; break; }
    }
    if (res === null) window.__Q.timeouts++; else if (!res.length) window.__Q.empty++;
    sp[isrc] = res; window.__Q.done++;
    localStorage.__fs_tracks = JSON.stringify(sp);
  }
  window.__Q.running = false;
};
// The Spotify track for a station song: same album as on Apple Music if there is one, else the first result.
window.__trackFor = it => {
  const [isrc, album] = window.__ISRC[it.id] || [];
  const v = JSON.parse(localStorage.__fs_tracks || '{}')[isrc];
  const rows = (Array.isArray(v) ? v : []).filter(r => r && r.id);
  return (rows.find(r => window.__norm(r.album) === window.__norm(album)) || rows[0] || {}).id;
};

// 2. Episode ids from the show page (it lists new episodes at once, unlike search). The web player caches the
// show's episode list for the life of the tab, so load open.spotify.com fresh (and paste this file again) after
// the last episode is published.
window.__episodeIds = async () => {
  window.__go('/show/' + window.__SHOW);
  await window.__waitFor(() => document.querySelector('main a[href*="/episode/"]'), 20000, 'show episodes');
  const ids = {}; // fresh each run; first seen (newest) wins when two months share a title
  let last = -1;
  for (let k = 0; k < 60; k++) {
    document.querySelectorAll('main a[href*="/episode/"]').forEach(a => {
      const t = a.textContent.trim(); if (t && !ids[t]) ids[t] = a.getAttribute('href').split('/episode/')[1].split('?')[0];
    });
    const n = Object.keys(ids).length;
    if (n === last && k > 3) break; last = n;
    const links = document.querySelectorAll('main a[href*="/episode/"]');
    links[links.length - 1]?.scrollIntoView({block: 'end'});
    const more = [...document.querySelectorAll('main button')].find(b => /^(Load more|See more episodes|Show more)/i.test(b.textContent.trim()));
    if (more) more.click();
    await window.__sleep(1200);
  }
  localStorage.__fs_eps = JSON.stringify(ids);
  return Object.keys(ids).length;
};

// 3. Add one song or episode (by its page path) to the named playlist through More options > Add to playlist.
window.__addViaOnce = async (path, plName) => {
  const W = window.__waitFor, S = window.__sleep;
  const sel = '[data-testid="action-bar-row"] [data-testid="more-button"]';
  const prev = document.querySelector(sel)?.getAttribute('aria-label');
  window.__go(path);
  const more = await W(() => { const b = document.querySelector(sel); return b && location.pathname === path && b.getAttribute('aria-label') !== prev && b; }, 20000, 'page ' + path);
  await S(500);
  more.click();
  (await W(() => [...document.querySelectorAll('[role=menuitem]')].find(e => /^Add to playlist/.test(e.innerText.trim())), 8000, 'Add to playlist')).click();
  (await W(() => [...document.querySelectorAll('[role=menu] [role=menuitem]')].find(e => e.innerText.trim() === plName), 8000, 'playlist "' + plName + '" in menu')).click();
  await S(900);
  const dup = [...document.querySelectorAll('[role=dialog] button')].find(b => /^Don.t add/i.test(b.textContent.trim()));
  if (dup) { dup.click(); throw new Error('already in the playlist: ' + path); }
  await W(() => !document.querySelector('[role=menu]'), 5000, 'menu closed').catch(() => {});
};
// Same, with up to 3 retries from the Home page and a growing wait when a menu doesn't open (the web player slows
// down after an hour of building; 16 Dec 2026).
window.__addVia = async (path, plName) => {
  let last;
  for (let a = 0; a < 4; a++) {
    try { return await window.__addViaOnce(path, plName); }
    catch (e) {
      if (/already in the playlist/.test(e.message)) throw e; last = e;
      document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true}));
      window.__go('/'); await window.__sleep(3000 + a * 3000);
    }
  }
  throw last;
};
// Run order for one station as page paths; anything not found on Spotify is listed in .miss.
window.__plan = (st, s) => {
  const eps = JSON.parse(localStorage.__fs_eps || '{}');
  const out = [], miss = []; let k = 0;
  for (const it of s.items) {
    if (it.t === 'dj') {
      k++; const title = `${s.n} · ${st.ed} · Break ${k}: ${it.title}`;
      if (eps[title]) out.push('/episode/' + eps[title]); else miss.push('episode: ' + title);
    } else {
      const id = window.__trackFor(it);
      if (id) out.push('/track/' + id); else miss.push('song: ' + it.title + ' - ' + it.artist);
    }
  }
  return {paths: out, miss};
};
// Items in the open playlist, from its header ("12 songs", "1 episode", or "30 items" once both kinds are in).
window.__count = () => {
  const lines = (document.querySelector('main')?.innerText || '').split('\n');
  const end = lines.indexOf('List'); let n = 0;
  for (const l of lines.slice(0, end > 0 ? end : 15)) { const m = l.trim().match(/^(\d+) (songs?|episodes?|items?)$/); if (m) n += +m[1]; }
  return n;
};
// The open playlist's items in order. The list only renders the rows on screen, so scroll its container from the
// top to the bottom and collect them by row number. Rows without a More button are Spotify's recommendations.
window.__scroller = () => {
  let e = document.querySelector('main [aria-rowindex]');
  while (e && e !== document.body) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight) return e; e = e.parentElement; }
  return document.scrollingElement;
};
window.__playlistPathsOnce = async (wait = 700) => {
  const sc = window.__scroller(); const seen = new Map();
  const grab = () => document.querySelectorAll('main [aria-rowindex]').forEach(r => {
    const row = r.querySelector('[data-testid="tracklist-row"]'); if (!row || !row.querySelector('[data-testid="more-button"]')) return;
    const a = row.querySelector('a[href*="/track/"], a[href*="/episode/"]'); if (!a) return;
    seen.set(+r.getAttribute('aria-rowindex'), a.getAttribute('href').split('?')[0]);
  });
  sc.scrollTop = 0; await window.__sleep(wait + 500); grab();
  for (let k = 0; k < 60; k++) {
    const before = sc.scrollTop; sc.scrollTop += Math.max(150, sc.clientHeight * 0.5); await window.__sleep(wait); grab();
    if (sc.scrollTop === before) { await window.__sleep(wait); grab(); break; }
  }
  sc.scrollTop = 0;
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
};
// Patient reader: reads again, slower, until it has as many rows as the header count (a slow page reads short).
window.__playlistPaths = async () => {
  let got = [];
  for (let a = 0; a < 4; a++) {
    const n = window.__count(); if (n === 0) return [];
    got = await window.__playlistPathsOnce(900 + a * 500); if (got.length === n) return got;
    await window.__sleep(1500);
  }
  return got;
};
// Build: the station's playlist must exist (named "📻 <station>"); items already in it, in the right order, are
// kept and the rest are added. Ends on the playlist page with an order check, and records the id.
window.__buildStation = async (slug, playlistId) => {
  const st = await window.__data();
  const s = st.stations.find(x => x.slug === slug); if (!s) throw new Error('no station ' + slug);
  const plName = '📻 ' + s.n;
  const {paths, miss} = window.__plan(st, s);
  window.__P = {slug, i: 0, n: paths.length, miss, err: null, running: true};
  try {
    if (miss.length) throw new Error('missing ' + miss.join('; '));
    window.__go('/'); await window.__sleep(1200); window.__go('/playlist/' + playlistId);
    await window.__waitFor(() => location.pathname === '/playlist/' + playlistId && document.title.includes(s.n), 20000, 'playlist page');
    await window.__sleep(2500);
    const have = await window.__playlistPaths();
    if (have.some((p, i) => p !== paths[i])) throw new Error('playlist already holds other items: ' + have.join(','));
    for (let i = have.length; i < paths.length; i++) { window.__P.i = i; await window.__addVia(paths[i], plName); }
    window.__go('/'); await window.__sleep(1200); window.__go('/playlist/' + playlistId);
    await window.__waitFor(() => location.pathname === '/playlist/' + playlistId, 20000, 'playlist page');
    await window.__waitFor(() => window.__count() === paths.length, 20000, 'playlist count').catch(() => {});
    await window.__sleep(2000);
    // The list renders lazily; if the first read comes up short, read it once more.
    const same = got => got.length === paths.length && got.every((p, i) => p === paths[i]);
    let got = await window.__playlistPaths();
    if (!same(got)) { await window.__sleep(5000); got = await window.__playlistPaths(); }
    window.__P.ok = same(got);
    if (!window.__P.ok) window.__P.err = 'order check failed: ' + got.length + ' items';
  } catch (e) { window.__P.err = `#${window.__P.i}: ${e.message}`; }
  window.__P.running = false;
  try {
    const all = JSON.parse(localStorage.__fs_pl || '{}');
    all[slug] = {id: playlistId, url: 'https://open.spotify.com/playlist/' + playlistId, ok: !!window.__P.ok, err: window.__P.err};
    localStorage.__fs_pl = JSON.stringify(all);
  } catch (e) {}
  return window.__P;
};
// Several stations in a row. A station without a playlist yet (none in localStorage.__fs_pl) gets a new one with
// its name, description and cover. Progress in window.__R; stops at the first station that fails its check.
window.__buildNew = async slugs => {
  window.__R = {queue: slugs.slice(), done: [], err: null, running: true};
  for (const slug of slugs) {
    window.__R.cur = slug;
    try {
      const pl = JSON.parse(localStorage.__fs_pl || '{}');
      let id = pl[slug] && pl[slug].id;
      if (!id) {
        id = await window.__newPlaylist();
        pl[slug] = {id, url: 'https://open.spotify.com/playlist/' + id, ok: false}; localStorage.__fs_pl = JSON.stringify(pl);
        await window.__details(slug); await window.__sleep(1200);
      }
      const P = await window.__buildStation(slug, id);
      if (!P.ok) { window.__R.err = slug + ': ' + P.err; break; }
      window.__R.done.push(slug);
    } catch (e) { window.__R.err = slug + ': ' + e.message; break; }
  }
  window.__R.running = false;
};
// While episodes are still being published: build each station as soon as all six of its breaks are on the show
// page (rechecks every minute). Progress in window.__F. Because of the episode-list cache (see 2.), it only sees
// episodes published before the tab was loaded: simpler to publish everything first, reload, then __buildNew(all).
window.__followAll = async slugs => {
  window.__F = {left: slugs.slice(), done: [], err: null, running: true, waits: 0};
  while (window.__F.left.length) {
    const slug = window.__F.left[0];
    const st = await window.__data(); const s = st.stations.find(x => x.slug === slug);
    let plan = window.__plan(st, s);
    if (plan.miss.length) { try { await window.__episodeIds(); } catch (e) {} plan = window.__plan(st, s); }
    if (plan.miss.length) { window.__F.waiting = slug + ' needs ' + plan.miss.length; window.__F.waits++; await window.__sleep(60000); continue; }
    window.__F.waiting = null;
    await window.__buildNew([slug]);
    if (window.__R.err) { window.__F.err = window.__R.err; break; }
    window.__F.done.push(slug); window.__F.left.shift();
  }
  window.__F.running = false;
};
// Name, description and cover for the open playlist (Name & details dialog). The covers are our own art.
window.__details = async slug => {
  const st = await window.__data();
  const s = st.stations.find(x => x.slug === slug);
  [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Name & details').click();
  const name = await window.__waitFor(() => document.querySelector('[data-testid="playlist-edit-details-name-input"]'), 10000, 'details dialog');
  window.__setV(name, '📻 ' + s.n);
  window.__setV(document.querySelector('[data-testid="playlist-edit-details-description-input"]'),
    // descriptions.json "spotify" (via stations.json "sd"): starts "Tap Break 1 to tune in." because the iPhone app's
    // play button skips an episode at the top of a playlist (found 2026-11-25); keep that line every month.
    s.sd || ('Tap Break 1 to tune in. ' + (s.d || `Fan-made radio station hosted by ${s.h}.`) + ' Shuffle off · radio-rosetta.vercel.app'));
  const blob = await (await fetch(window.__BASE + 'covers/' + slug + '.jpg')).blob();
  const inp = document.querySelector('[data-testid="image-file-picker"]');
  const dt = new DataTransfer(); dt.items.add(new File([blob], slug + '.jpg', {type: 'image/jpeg'})); inp.files = dt.files;
  inp.dispatchEvent(new Event('change', {bubbles: true}));
  await window.__sleep(2500);
  document.querySelector('[data-testid="playlist-edit-details-save-button"]').click();
  await window.__waitFor(() => !document.querySelector('[data-testid="playlist-edit-details-name-input"]'), 20000, 'details saved');
};
// Empty a station playlist (last month's items) through each row's More options > Remove from this playlist.
// The playlist itself, its link, name, cover and followers stay.
// A playlist holding a single episode shows it as a card, not a list row (found 16 Dec 2026: this is why the
// first item was left behind every month), so the card is removed through its own More options at the end.
window.__clearPlaylist = async playlistId => {
  window.__go('/playlist/' + playlistId);
  await window.__waitFor(() => location.pathname === '/playlist/' + playlistId, 20000, 'playlist page');
  await window.__waitFor(() => document.querySelector('main [aria-rowindex]'), 20000, 'rows').catch(() => {});
  await window.__sleep(2500);
  const mine = () => [...document.querySelectorAll('main [aria-rowindex] [data-testid="tracklist-row"]')].filter(r => r.querySelector('[data-testid="more-button"]'));
  for (let k = 0; k < 60 && mine().length; k++) {
    const rows = mine(); rows[rows.length - 1].querySelector('[data-testid="more-button"]').click();
    (await window.__waitFor(() => [...document.querySelectorAll('[role=menuitem]')].find(e => /^Remove from this playlist/.test(e.innerText.trim())), 8000, 'Remove item')).click();
    await window.__sleep(1500);
  }
  if (mine().length) return mine().length;
  for (let k = 0; k < 3; k++) {
    await window.__sleep(1500);
    const card = [...document.querySelectorAll('main [data-testid="more-button"]')].find(b => /^More options for /.test(b.getAttribute('aria-label') || '') && !/📻/.test(b.getAttribute('aria-label')));
    if (!card) break;
    card.click();
    (await window.__waitFor(() => [...document.querySelectorAll('[role=menuitem]')].find(e => /^Remove from this playlist/.test(e.innerText.trim())), 8000, 'Remove card')).click();
    await window.__sleep(2000);
  }
  window.__go('/'); await window.__sleep(1500); window.__go('/playlist/' + playlistId); await window.__sleep(3500);
  return window.__count();
};
// New empty public playlist from Your Library > Create > Playlist; returns its id.
window.__newPlaylist = async () => {
  const before = location.pathname;
  const c = document.querySelector('button[aria-label="Create"]') || [...document.querySelectorAll('button')].find(b => /^create/i.test(b.getAttribute('aria-label') || ''));
  if (!c) throw new Error('no Create button');
  c.click();
  const item = await window.__waitFor(() => [...document.querySelectorAll('[role=menuitem], [role=menu] button')].find(e => /^Playlist/.test(e.innerText.trim())), 8000, 'Playlist menu item');
  item.click();
  await window.__waitFor(() => location.pathname !== before && /^\/playlist\//.test(location.pathname), 20000, 'new playlist page');
  await window.__sleep(1500);
  return location.pathname.split('/playlist/')[1];
};
