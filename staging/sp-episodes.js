// Paste into creators.spotify.com (signed in, the show's own pages). Builds the month's episodes (126 since Dec 2026: 9 per station) from the
// public player data (stations.json on GitHub Pages) and publishes them one by one: audio from breaks/, title,
// HTML description with credits, the station cover as episode art, not explicit, not promotional, publish now.
// The site does a full page load after every publish, which would wipe an injected script, so each episode is
// made inside a same-origin iframe of the episode wizard and this page keeps running.
// Start with __publishAll(fromIndex); progress in window.__S (and localStorage __fs_ep_done).
window.__BASE = 'https://sehanthomas888.github.io/fourteen-stations/';
window.__SHOW = location.pathname.match(/show\/([A-Za-z0-9]+)/)?.[1] || '5m3R9FWYfILrG3DbmHr7Lv';
window.__sleep = ms => new Promise(r => setTimeout(r, ms));
window.__waitFor = async (fn, ms = 60000, what = '') => {
  const t = Date.now();
  while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await window.__sleep(300); }
  throw new Error('timeout: ' + what);
};
window.__toHtml = d => d.split('\n\n').map(p => '<p>' + p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/(https:\/\/\S+)/g, '<a href="$1">$1</a>') + '</p>').join('');
window.__loadEps = async () => {
  const st = await (await fetch(window.__BASE + 'stations.json', {cache: 'no-store'})).json();
  const m = (st.edition || '').match(/([A-Za-z]+)\s+(\d{4})/); const ed = m ? m[1].slice(0, 3) + ' ' + m[2] : '';
  const eps = [];
  for (const s of st.stations) {
    let k = 0; const nb = s.items.filter(x => x.t === 'dj').length;
    s.items.forEach((it, i) => {
      if (it.t !== 'dj') return; k++; const nx = s.items[i + 1];
      eps.push({t: `${s.n} · ${ed} · Break ${k}: ${it.title}`, s: it.src, slug: s.slug, k,
        d: `DJ break ${k} of ${nb} on ${s.n}, a fan-made radio station hosted by ${s.h}. ${nx ? `Up next on the station: ${nx.title} by ${nx.artist}${/[.!?]$/.test(nx.artist) ? '' : '.'}` : 'The station signs off until next month.'}\n\n` +
           `These episodes play between the songs in the ${s.n} playlist on Spotify, part of Radio Rosetta: ${st.stations.length} stations, 24 songs each, refreshed monthly. All stations: https://radio-rosetta.vercel.app/\n\n` +
           'Fictional characters, synthetic voices. Voices: ' + (s.v || 'Meta Expresso and EARS speech datasets (CC BY-NC 4.0)') + '. Non-commercial, not monetized.'});
    });
  }
  return eps;
};
window.__art = async slug => {
  const im = await new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = window.__BASE + 'covers/' + slug + '.jpg'; });
  const c = document.createElement('canvas'); c.width = c.height = 1400;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 1400, 1400);
  return new Promise(ok => c.toBlob(b => ok(b), 'image/jpeg', 0.92));
};
window.__frame = () => {
  let f = document.getElementById('__fsf');
  if (!f) {
    f = document.createElement('iframe'); f.id = '__fsf';
    f.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:999999;background:#fff;border:0';
    document.body.appendChild(f);
  }
  return f;
};
window.__publishOne = async e => {
  const {__waitFor: W, __sleep: S} = window;
  const f = window.__frame();
  const D = () => f.contentDocument, FW = () => f.contentWindow;
  const B = t => [...D().querySelectorAll('button')].find(b => b.textContent.trim() === t && !b.disabled);
  const setV = (el, v) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
    el.dispatchEvent(new (FW().Event)('input', {bubbles: true})); el.dispatchEvent(new (FW().Event)('change', {bubbles: true}));
  };
  const setFile = (inp, blob, name, type) => {
    const dt = new (FW().DataTransfer)(); dt.items.add(new (FW().File)([blob], name, {type})); inp.files = dt.files;
    inp.dispatchEvent(new (FW().Event)('input', {bubbles: true})); inp.dispatchEvent(new (FW().Event)('change', {bubbles: true}));
  };
  f.src = 'about:blank'; await S(300);
  f.src = `/pod/show/${window.__SHOW}/episode/wizard`;
  const audio = await W(() => D().querySelector('input[type=file][accept*=".m4a"]'), 60000, 'audio input');
  const r = await fetch(window.__BASE + e.s); if (!r.ok) throw new Error('audio ' + r.status);
  setFile(audio, await r.blob(), `${e.slug}-${e.k}.m4a`, 'audio/mp4');
  setV(await W(() => D().querySelector('#title-input'), 60000, 'title'), e.t);
  const html = [...D().querySelectorAll('input[type=checkbox]')].find(x => x.closest('label')?.textContent.trim() === 'HTML');
  if (html && !html.checked) html.click();
  setV(await W(() => D().querySelector('textarea[name=description]'), 10000, 'description'), window.__toHtml(e.d));
  (await W(() => B('Change'), 30000, 'art Change')).click();
  await S(600);
  setFile(await W(() => D().querySelector('input[type=file][accept^="image"]'), 10000, 'image input'), await window.__art(e.slug), e.slug + '.jpg', 'image/jpeg');
  (await W(() => B('Save'), 15000, 'art Save')).click();
  await W(() => !/Saving/.test(D().querySelector('[role=dialog]')?.innerText || '') && !B('Save'), 90000, 'art saved');
  await W(() => /Preview ready/.test(D().body.innerText), 180000, 'audio processed');
  if (D().querySelector('#title-input')?.value !== e.t) throw new Error('title lost');
  (await W(() => B('Next'), 30000, 'Next')).click();
  (await W(() => D().querySelector('#publish-date-now'), 90000, 'publish date')).click();
  await S(400);
  (await W(() => B('Publish'), 30000, 'Publish')).click();
  // After publishing the site leaves the wizard (Episodes list with "Episode published!", or Home). Once audio
  // is uploaded the wizard's own address is /episode/<draft id>/wizard, so test for "/wizard" anywhere.
  await W(() => !/\/wizard/.test(FW().location.pathname) || /Episode published/.test(D().body.innerText), 120000, 'published');
  await S(2000);
};
window.__publishAll = async (from = 0, to = Infinity) => {
  const eps = await window.__loadEps();
  window.__S = {i: from, n: eps.length, done: [], err: null, running: true};
  for (let i = from; i < Math.min(eps.length, to); i++) {
    window.__S.i = i;
    try {
      // One retry from a fresh wizard (a failed try can leave an unpublished draft, which nobody sees).
      try { await window.__publishOne(eps[i]); } catch (e1) { window.__S.retries = (window.__S.retries || 0) + 1; await window.__sleep(5000); await window.__publishOne(eps[i]); }
      window.__S.done.push(i);
      try { localStorage.__fs_ep_done = String(i); } catch (e) {}
    } catch (err) { window.__S.err = `#${i} ${eps[i].t}: ${err.message}`; break; }
  }
  window.__S.running = false;
};
