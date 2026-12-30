'use strict';
// One icon, two apps. This only switches on inside the shared icon, which starts at ?one=1. Safari and the separate Training icon
// never see it: each home-screen icon has its own storage, so the mark below exists only in the shared one.
// It keeps two small notes of its own (one_icon, one_room) and never reads or writes either app's entries.
(function () {
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage is off */ } };
  // An icon made from any page of this app is the shared one.
  const icon = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const start = new URLSearchParams(location.search).has('one'), TRAINING = new URL('../training-tracker/', document.baseURI).href;
  if (start || icon) set('one_icon', '1');
  const one = get('one_icon') === '1', here = tried => set('one_room', JSON.stringify(Object.assign({ room: 'wellness', at: Date.now() }, tried ? { tried: true } : null)));
  const saved = () => 'caches' in window ? caches.match(TRAINING + 'index.html').then(Boolean, () => false) : Promise.resolve(false);
  // The phone can say it's online on a dead signal, so look for the saved copy first and otherwise really try to reach the page.
  const there = async () => await saved() || fetch(TRAINING, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(4000) }).then(r => r.ok, () => false);
  // replace, not a normal link: with no page left behind, "back" can never bring up an old copy that then saves over newer entries.
  // The tracker's note (trk_home_v1, only read here) says whether a workout is going on. true: the session timer runs and was started less than
  // four hours ago, or today's sets are logged without a status and not saved yet. false: neither. null: no usable note.
  const workout = () => {
    try {
      const x = JSON.parse(get('trk_home_v1')); if (!x || x.v !== 1) return null; if (!x.days || typeof x.days !== 'object') return { timer: false, open: false };
      const n = new Date(), k = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'), s = x.days[k];
      return { timer: Object.values(x.days).some(y => y && y.running === true && typeof y.started === 'number' && n - y.started >= 0 && n - y.started < 144e5), open: !!s && s.logged === true && !s.status && s.saved !== true };
    } catch (e) { return null; }
  };
  const live = () => { const w = workout(); return !!w && w.timer; };
  window.Room = { one, live, training: async () => { if (await there()) { location.replace(TRAINING); return true; } return false; } };
  if (!one) return;
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  // The icon opens straight into Training while a workout is going on: always when the session timer runs, and without a timer when Training
  // was the last app used, less than two hours ago. Without a usable note from the tracker, only that last part counts. If Training couldn't
  // be opened that way, the next start stays here. Leaving stops this page from loading, so if nothing has opened after five seconds it is
  // loaded again, without the start mark.
  let last = null; try { last = JSON.parse(get('one_room')); } catch (e) { /* none */ }
  const age = last ? Date.now() - last.at : -1, was = workout(), recent = !!last && last.room === 'training' && age >= 0 && age < 72e5;
  const tried = !!last && last.tried === true, go = start && !tried && (was ? was.timer || (recent && was.open) : recent);
  here(go || (tried && !start));
  if (go) {
    const root = document.documentElement, stay = () => root.classList.remove('switching');
    root.classList.add('switching');
    saved().then(yes => {
      if (!yes) { stay(); here(); return; }
      location.replace(TRAINING); setTimeout(() => location.replace(new URL('./', document.baseURI).href), 5000);
    });
  }
  // Keep the other app ready for use without a connection from the first day.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(TRAINING + 'sw.js', { scope: TRAINING }).catch(() => {});
})();
