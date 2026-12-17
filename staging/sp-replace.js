// Spotify for Creators: replace episode audio in place ("Upload new file" on the episode details page).
// Same episode ids, so every playlist keeps working. Reads __BASE + 'dia.json' [{t: episode title, src, size}]
// (curation/stage_dia.py), maps titles to ids from the episodes list (newest published copy of each title), then
// for each new or changed file: loads the details page in a hidden iframe, sets the audio file input, waits for
// "Your changes have been saved." Progress in window.__RW; done keys in localStorage.__fs_dia_done.
// Use: in a creators.spotify.com tab, window.__BASE = 'https://sehanthomas888.github.io/fourteen-stations/staging/';
//      eval(await (await fetch(__BASE + 'sp-replace.js?v=' + Date.now())).text()); __RWrun();
(() => {
  const SHOW = '5m3R9FWYfILrG3DbmHr7Lv', B = window.__BASE;
  const wk = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'])));
  let seq = 0; const cbs = {}; wk.onmessage = e => { cbs[e.data](); delete cbs[e.data]; };
  const sleep = window.__sleep = ms => new Promise(r => { const id = ++seq; cbs[id] = r; wk.postMessage({id, ms}); });
  let ifr = document.getElementById('__rwf');
  if (!ifr) { ifr = document.createElement('iframe'); ifr.id = '__rwf'; ifr.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:900px;opacity:0.01;z-index:-1'; document.body.appendChild(ifr); }
  const load = async (url, test, ms = 60000) => { ifr.src = url; const t0 = Date.now(); await sleep(1500);
    while (Date.now() - t0 < ms) { try { const d = ifr.contentDocument; if (d && test(d)) return d; } catch (e) {} await sleep(700); }
    throw new Error('timeout ' + url); };
  const rows = d => [...d.querySelectorAll('button[aria-label^="Show options menu for"]')].map(b => {
    let r = b; for (let i = 0; i < 8 && r && !/^(TR|LI)$/.test(r.tagName) && r.getAttribute('role') !== 'row'; i++) r = r.parentElement;
    const a = r && r.querySelector('a[href*="/episode/"][href$="/details"]');
    return {t: (b.getAttribute('aria-label').match(/^Show options menu for "(.*)"$/) || [])[1], id: a && a.getAttribute('href').split('/episode/')[1].split('/')[0],
            st: r && (r.innerText.match(/Draft|Published|Scheduled/) || [''])[0]}; });
  const doneSet = () => new Set(JSON.parse(localStorage.__fs_dia_done || '[]'));
  window.__RW = {running: true, cur: null, done: 0, fails: {}, log: [], ids: null};
  window.__RWrun = async (pages = 60) => {
    try {
      // Episode ids never change, so keep the title -> id map between runs and crawl (newest first) only for titles
      // still missing. A slow page gets a second try; an empty page means we are past the end of the list.
      const map = JSON.parse(localStorage.__fs_dia_ids || '{}'); __RW.ids = map;
      const crawl = async need => {
        const seen = new Set();
        for (let p = 1; p <= pages && need.some(t => !seen.has(t)); p++) {
          let d = null;
          for (let k = 0; k < 2 && !d; k++) { try { d = await load(`/pod/show/${SHOW}/episodes?currentPage=${p}`, d => rows(d).length >= 1 && rows(d).filter(r => r.st === 'Published').every(r => r.id), 40000); } catch (e) {} }
          if (!d) break;
          await sleep(1500); const rs = rows(d); if (!rs.length) break;
          for (const r of rs) if (r.st === 'Published' && r.t && !seen.has(r.t)) { seen.add(r.t); map[r.t] = r.id; }
          __RW.page = p;
        }
        localStorage.__fs_dia_ids = JSON.stringify(map);
      };
      __RW.crawl = crawl;
      while (__RW.running) {
        let man = []; try { man = await (await fetch(B + 'dia.json?v=' + Date.now(), {cache: 'no-store'})).json(); } catch (e) {}
        const done = doneSet(); const todo = man.filter(it => !done.has(it.t + '|' + it.size) && (__RW.fails[it.t] || 0) < 3);
        const need = todo.filter(it => !map[it.t]).map(it => it.t); if (need.length) await crawl(need);
        __RW.left = todo.length; __RW.staged = man.length;
        for (const it of todo) {
          if (!__RW.running) break; __RW.cur = it.t; const id = map[it.t];
          try {
            if (!id) throw new Error('no episode id');
            const blob = await (await fetch(B + it.src + '?v=' + it.size, {cache: 'no-store'})).blob();
            if (blob.size !== it.size) throw new Error('stale file ' + blob.size);
            const dd = await load(`/pod/show/${SHOW}/episode/${id}/details`, d => [...d.querySelectorAll('input[type=file]')].some(i => /m4a/.test(i.accept)) && [...d.querySelectorAll('button')].some(b => b.textContent.trim() === 'Upload new file'));
            await sleep(1200);
            const inp = [...dd.querySelectorAll('input[type=file]')].find(i => /m4a/.test(i.accept)); const W = ifr.contentWindow;
            const dt = new W.DataTransfer(); dt.items.add(new W.File([blob], it.src.split('/').pop(), {type: 'audio/mp4', lastModified: Date.now()}));
            inp.files = dt.files; inp.dispatchEvent(new W.Event('input', {bubbles: true})); inp.dispatchEvent(new W.Event('change', {bubbles: true}));
            let ok = false;
            for (let k = 0; k < 90 && !ok; k++) { await sleep(1000);
              ok = [...dd.querySelectorAll('[role=status]')].some(s => /changes have been saved/i.test(s.innerText));
              const err = [...dd.querySelectorAll('[role=alert],[role=status]')].map(s => s.innerText).find(x => /error|failed|went wrong/i.test(x));
              if (err) throw new Error(err.slice(0, 80)); }
            if (!ok) throw new Error('no save confirmation');
            // Optional new title (17 Dec 2026: breaks renamed when their rules talk was rewritten): type it into #title-input,
            // press Save, then reload the details page and check the title stuck.
            if (it.nt) {
              const url = `/pod/show/${SHOW}/episode/${id}/details`;
              // the page re-renders after an upload, so always query the iframe's live document
              const doc = () => ifr.contentDocument, W2 = () => ifr.contentWindow;
              const sv = () => [...(doc()?.querySelectorAll('button') || [])].find(b => b.textContent.trim() === 'Save');
              const ti = () => doc()?.querySelector('#title-input');
              await load(url, d => d.querySelector('#title-input')?.value && [...d.querySelectorAll('button')].some(b => b.textContent.trim() === 'Save'));
              await sleep(2500);
              if (ti().value !== it.nt) {
                Object.getOwnPropertyDescriptor(W2().HTMLInputElement.prototype, 'value').set.call(ti(), it.nt);
                ti().dispatchEvent(new (W2().Event)('input', {bubbles: true})); ti().dispatchEvent(new (W2().Event)('change', {bubbles: true}));
                for (let k = 0; k < 20 && !(sv() && !sv().disabled); k++) await sleep(500);
                if (!sv() || sv().disabled) throw new Error('Save stayed disabled for the title');
                sv().click();
                for (let k = 0; k < 60 && sv() && !sv().disabled; k++) await sleep(1000);
                await sleep(2000);
                await load(url + '?r=' + Date.now(), d => d.querySelector('#title-input')?.value);
                await sleep(1500);
                if (ti().value !== it.nt) throw new Error('title did not save: ' + ti().value);
              }
              map[it.nt] = id; localStorage.__fs_dia_ids = JSON.stringify(map);
            }
            const s = doneSet(); s.add(it.t + '|' + it.size); localStorage.__fs_dia_done = JSON.stringify([...s]);
            __RW.done++; __RW.log.push([it.t.replace(' · Dec 2026 · ', ' '), 'ok']);
          } catch (e) { __RW.fails[it.t] = (__RW.fails[it.t] || 0) + 1; __RW.log.push([it.t, e.message]); }
          await sleep(1500);
        }
        __RW.cur = null; await sleep(60000);
      }
    } catch (e) { __RW.err = e.message; __RW.running = false; }
  };
})();
