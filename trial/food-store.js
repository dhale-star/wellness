'use strict';
// FoodStore: food entries in a database of their own. It works the way store.js does (entries are only ever added, a fix is a new entry),
// but the two never open each other's database, so a problem in one can't reach the other.
const FoodStore = (() => {
  const APP = Store.APP, V = 1, DB = 'wellness-food-trial', FORMAT = 'wellness-food', FILE = 'Test Food ';
  const SETUP = new Set(['food', 'meal', 'order', 'target', 'correction']); // a phone holding only these has no days yet
  const M = HLModel, listeners = new Set();
  let db = null, events = [], ids = new Set(), unsaved = [], lastMs = 0, logId = '', meta = {}, error = '', failed = false, loaded = false, retrying = null, rev = 0;

  const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
  const emit = () => { rev++; listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); };

  // ---------- database ----------
  function open() {
    if (db) return Promise.resolve(db);
    return new Promise((ok, no) => {
      let rq; try { rq = indexedDB.open(DB, 1); } catch (e) { no(e); return; }
      setTimeout(() => no(new Error('storage did not answer')), 8000);
      rq.onupgradeneeded = () => { const d = rq.result; d.createObjectStore('events', { keyPath: 'id' }); d.createObjectStore('meta'); };
      rq.onsuccess = () => { db = rq.result; db.onclose = () => { db = null; }; db.onversionchange = () => { db.close(); db = null; }; ok(db); };
      rq.onerror = () => no(rq.error); rq.onblocked = () => no(new Error('blocked'));
    });
  }
  function run(stores, mode, work) {
    return open().then(d => new Promise((ok, no) => {
      let tx; try { tx = d.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); } catch (e) { no(e); return; }
      const slow = setTimeout(() => { no(new Error('storage did not answer')); try { tx.abort(); } catch (x) { /* already over */ } }, 6000);
      tx.oncomplete = () => { clearTimeout(slow); ok(); };
      tx.onerror = tx.onabort = () => { clearTimeout(slow); no(tx.error || new Error('write stopped')); };
      try { work(tx); } catch (e) { try { tx.abort(); } catch (x) { /* already over */ } no(e); }
    }));
  }
  // iPhones can drop the database connection in the background, so one failure gets a fresh connection and a second try.
  async function safe(stores, mode, work) {
    try { return await run(stores, mode, work); }
    catch (e) { try { if (db) db.close(); } catch (x) { /* already closed */ } db = null; return run(stores, mode, work); }
  }
  function freeze(x) { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; }
  function take(list) { for (const e of list) if (!ids.has(e.id)) { freeze(e); ids.add(e.id); events.push(e); if (e.ms > lastMs) lastMs = e.ms; } }
  async function stored() {
    const got = { events: [], meta: {} };
    await safe(['events', 'meta'], 'readonly', tx => {
      got.meta = {}; tx.objectStore('events').getAll().onsuccess = e => { got.events = e.target.result; };
      tx.objectStore('meta').openCursor().onsuccess = e => { const c = e.target.result; if (c) { got.meta[c.key] = c.value; c.continue(); } };
    });
    return got;
  }
  async function load() {
    try {
      const got = await stored(); take(got.events); meta = Object.assign(got.meta, meta); logId = meta.logId || logId;
      if (!logId) { logId = 'food-' + rnd(12); await setMeta('logId', logId); }
      loaded = true; if (!unsaved.length) error = '';
    } catch (e) { error = (e && e.message) || 'storage unavailable'; }
    emit(); return loaded;
  }
  // Another copy of the app may have saved, erased or restored something while this one was in the background.
  async function refresh() {
    if (!loaded) { await load(); return; }
    try {
      const got = await stored();
      if ((got.meta.logId && got.meta.logId !== logId) || got.events.length !== events.length - unsaved.length) { events = []; ids = new Set(); take(got.events); take(unsaved); meta = got.meta; logId = meta.logId || logId; emit(); }
    } catch (e) { /* the next save will report it */ }
    if (unsaved.length) retry();
  }

  // ---------- writing ----------
  function make(type, fields) {
    lastMs = Math.max(Date.now(), lastMs + 1); // always moves forward, so "newest wins" holds even if the clock is changed
    return Object.assign({ id: Date.now().toString(36) + '-' + rnd(8), type, v: V, app: 'wellness ' + APP, ms: lastMs, logged: M.iso(Date.now()) }, JSON.parse(JSON.stringify(fields)));
  }
  const put = list => safe(['events'], 'readwrite', tx => { const s = tx.objectStore('events'); list.forEach(e => s.put(e)); });
  const settle = list => { const done = new Set(list.map(e => e.id)); unsaved = unsaved.filter(e => !done.has(e.id)); if (!unsaved.length) { error = ''; failed = false; } };
  // Shows on screen at once; resolves true only when the phone confirms it is stored. A list is stored in one step: all of it or none.
  async function add(list) {
    list = Array.isArray(list) ? list : [list]; take(list); unsaved = unsaved.concat(list); emit();
    try { await put(list); settle(list); emit(); return true; } catch (e) { error = (e && e.message) || 'write failed'; failed = true; emit(); return false; }
  }
  function retry() {
    if (retrying) return retrying;
    const list = unsaved.slice(); if (!list.length) return Promise.resolve(true);
    retrying = put(list).then(() => { settle(list); return true; }, e => { error = (e && e.message) || 'write failed'; return false; }).finally(() => { retrying = null; emit(); });
    return retrying;
  }
  function setMeta(k, v) { if (v === undefined) delete meta[k]; else meta[k] = v; return safe(['meta'], 'readwrite', tx => { const s = tx.objectStore('meta'); if (v === undefined) s.delete(k); else s.put(v, k); }).then(() => true, () => false); }

  // ---------- export, restore, erase ----------
  async function sha256(text) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join(''); }
  // The same shape as the Wellness export: one line about the file, one entry per line, END.
  async function exportFile() {
    const list = events.slice().sort((a, b) => a.ms - b.ms || (a.id < b.id ? -1 : 1)), body = list.map(e => JSON.stringify(e)).join('\n'), at = M.iso(Date.now());
    const head = { format: FORMAT, v: V, app: APP, log: logId, exported: at, count: list.length, sha256: await sha256(body) };
    return { name: FILE + at.slice(0, 10) + ' ' + at.slice(11, 19).replace(/:/g, '') + '.txt', text: JSON.stringify(head) + '\n' + (body ? body + '\n' : '') + 'END\n' };
  }
  const linesOf = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  function isMine(text) { try { return JSON.parse(linesOf(text)[0]).format === FORMAT; } catch (e) { return false; } }
  const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
  const noDays = list => list.every(e => SETUP.has(e.type));
  async function readExport(text) {
    const lines = linesOf(text), head = JSON.parse(lines[0]);
    if (head.v > V) throw new Error('This file came from a newer version of the app. Update the app first.');
    if (lines[lines.length - 1] !== 'END' || lines.length - 2 !== head.count) throw new Error('This file is cut short. Try an earlier export.');
    const body = lines.slice(1, -1); if (await sha256(body.join('\n')) !== head.sha256) throw new Error('This file is damaged. Try an earlier export.');
    const list = body.map(l => JSON.parse(l)), mine = new Map(events.map(e => [e.id, e])), fresh = [], clash = [];
    for (const e of list) { const x = mine.get(e.id); if (!x) fresh.push(e); else if (canon(x) !== canon(e)) clash.push(e.id); }
    return { head, list, fresh, clash, sameLog: head.log === logId, empty: noDays(events) };
  }
  // On a phone without a single food day the file becomes the log, its id included. Foods and meals that exist only on this phone are kept.
  // Anywhere else only missing entries are added.
  async function restore(r) {
    if (!r.empty) return add(r.fresh);
    const key = e => e.type === 'food' ? 'f ' + e.fid : e.type === 'meal' ? 'm ' + e.mid : null, theirs = new Set(r.list.map(key).filter(Boolean)), have = new Set(r.list.map(e => e.id));
    const done = await replaceAll(now => noDays(now) ? r.list.concat(now.filter(e => key(e) && !theirs.has(key(e)) && !have.has(e.id))) : null, r.head.log);
    if (!done) { await refresh(); throw new Error('This phone isn’t empty any more, so nothing was changed. Pick the file again.'); }
    return true;
  }
  // One step on the phone: all of it happens or none of it. fill gets the entries as they are stored now and returns the new ones, or null to leave everything alone.
  async function replaceAll(fill, id) {
    let list = null;
    await safe(['events', 'meta'], 'readwrite', tx => {
      const s = tx.objectStore('events'), q = tx.objectStore('meta'); list = null;
      s.getAll().onsuccess = e => { const x = fill(e.target.result.concat(unsaved)); if (!x) return; list = x; s.clear(); q.clear(); list.forEach(y => s.put(y)); q.put(id, 'logId'); };
    });
    if (!list) return false;
    events = []; ids = new Set(); unsaved = []; meta = { logId: id }; logId = id; failed = false; error = ''; take(list); emit(); return true;
  }
  const erase = () => replaceAll(() => [], 'food-' + rnd(12)); // a new id tells the PC this is a fresh start

  setInterval(() => { if (failed && unsaved.length) retry(); }, 10000);
  return { load, refresh, make, add, retry, setMeta, exportFile, isMine, readExport, restore, erase,
    get events() { return events; }, get count() { return events.length; }, get rev() { return rev; }, get unsaved() { return failed ? unsaved.length : 0; }, get pending() { return unsaved.length; }, get error() { return error; }, get loaded() { return loaded; }, get meta() { return meta; }, get logId() { return logId; },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); } };
})();
