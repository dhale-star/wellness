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
  const one = get('one_icon') === '1', here = () => set('one_room', JSON.stringify({ room: 'wellness', at: Date.now() }));
  const saved = () => 'caches' in window ? caches.match(TRAINING + 'index.html').then(Boolean, () => false) : Promise.resolve(false);
  // The phone can say it's online on a dead signal, so look for the saved copy first and otherwise really try to reach the page.
  const there = async () => await saved() || fetch(TRAINING, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(4000) }).then(r => r.ok, () => false);
  // replace, not a normal link: with no page left behind, "back" can never bring up an old copy that then saves over newer entries.
  window.Room = { one, training: async () => { if (await there()) { location.replace(TRAINING); return true; } return false; } };
  if (!one) return;
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  // Training was in use less than two hours ago (the phone closes apps between sets): open it again. The note is cleared first,
  // so if Training can't open, the next start stays here. Leaving stops this page from loading, so if nothing has opened
  // after five seconds it is loaded again, without the start mark.
  let last = null; try { last = JSON.parse(get('one_room')); } catch (e) { /* none */ }
  const age = last ? Date.now() - last.at : -1;
  here();
  if (start && last && last.room === 'training' && age >= 0 && age < 72e5) {
    const root = document.documentElement, stay = () => root.classList.remove('switching');
    root.classList.add('switching');
    saved().then(yes => {
      if (!yes) { stay(); return; }
      location.replace(TRAINING); setTimeout(() => location.replace(new URL('./', document.baseURI).href), 5000);
    });
  }
  // Keep the other app ready for use without a connection from the first day.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(TRAINING + 'sw.js', { scope: TRAINING }).catch(() => {});
})();
