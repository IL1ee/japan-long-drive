// JAPAN — THE LONG DRIVE: what the game needs to live on a phone's home screen
(function () {
  const $ = id => document.getElementById(id), touch = matchMedia('(pointer: coarse)').matches;
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const hosted = window.top === window && (location.protocol === 'https:' || location.hostname === 'localhost');

  // ---------- offline copy ----------
  if (hosted && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async reg => {
      // fonts arrive as their letters first appear, so look again a little later
      const keep = () => reg.active.postMessage({ keep: performance.getEntriesByType('resource').map(r => r.name) }); keep(); setTimeout(keep, 4000); setTimeout(keep, 20000);
    }).catch(() => { /* the game still runs online */ });
  }

  // ---------- install button ----------
  let ask = null; const button = $('m-install'), help = $('install');
  if (hosted && touch && !installed) button.hidden = false;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; button.hidden = false; }); // Android and desktop Chrome
  addEventListener('appinstalled', () => { button.hidden = true; });
  button.onclick = () => { if (ask) { ask.prompt(); ask = null; } else help.hidden = false; };
  $('i-close').onclick = () => { help.hidden = true; };

  // ---------- keep the screen on while driving and during the films ----------
  let lock = null, want = false;
  async function awake() {
    if (!('wakeLock' in navigator)) return;
    if (want && !lock && !document.hidden) { try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!want) lock.release(); } catch (e) { lock = null; } }
    else if (!want && lock) lock.release();
  }
  JLD.onMode = m => { want = m === 'drive' || m === 'cine'; awake(); };
  document.addEventListener('visibilitychange', awake);

  // ---------- photos go to the phone's own share sheet ----------
  if (touch && navigator.canShare) {
    $('gal-dl').textContent = 'Save or share';
    $('gal-dl').addEventListener('click', async e => {
      e.preventDefault(); const [head, data] = $('gal-img').src.split(','), raw = atob(data), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const type = /:(.*?);/.exec(head)[1], file = new File([bytes], 'japan-long-drive.' + (type === 'image/png' ? 'png' : 'jpg'), { type });
      if (navigator.canShare({ files: [file] })) try { await navigator.share({ files: [file] }); } catch (err) { /* closed the sheet */ }
    });
  }

  // ---------- phones drop the graphics memory of apps left in the background ----------
  $('world').addEventListener('webglcontextrestored', () => location.reload());
})();
