'use strict';
// Store: keeps every entry in this app's own database on the phone. Entries are only ever added; a fix is a new entry.
// This address is shared with the owner's other apps, so nothing here touches any database but 'wellness'.
const Store = (() => {
  const APP = '1.1.0', V = 1, DB = 'wellness-trial', FORMAT = 'wellness', READS = ['wellness', 'headache-log']; // Headache Log exports are the same log, earlier on
  const SETUP = new Set(['product', 'question']); // a phone holding only these counts as empty
  const M = HLModel, listeners = new Set();
  let db = null, events = [], ids = new Set(), unsaved = [], lastMs = 0, logId = '', meta = {}, openError = '', failed = false, loaded = false, retrying = null;

  const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
  const emit = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });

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
      let tx, out; try { tx = d.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); } catch (e) { no(e); return; }
      tx.oncomplete = () => ok(out && out.result !== undefined ? out.result : undefined);
      tx.onerror = () => no(tx.error || new Error('write failed')); tx.onabort = () => no(tx.error || new Error('write stopped'));
      const slow = setTimeout(() => { no(new Error('storage did not answer')); try { tx.abort(); } catch (x) { /* already over */ } }, 6000);
      ['complete', 'error', 'abort'].forEach(k => tx.addEventListener(k, () => clearTimeout(slow)));
      try { out = work(tx); } catch (e) { try { tx.abort(); } catch (x) { /* already over */ } no(e); }
    }));
  }
  // iPhones can drop the database connection in the background, so one failure gets a fresh connection and a second try.
  async function safe(stores, mode, work) {
    try { return await run(stores, mode, work); }
    catch (e) { try { if (db) db.close(); } catch (x) { /* already closed */ } db = null; return run(stores, mode, work); }
  }

  // Entries are frozen: nothing on screen can ever change one by accident.
  function freeze(x) { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; }
  function take(list) { for (const e of list) if (!ids.has(e.id)) { freeze(e); ids.add(e.id); events.push(e); if (e.ms > lastMs) lastMs = e.ms; } }
  async function load() {
    try {
      const got = await stored();
      take(got.events); meta = Object.assign(got.meta, meta); logId = meta.logId || logId;
      if (!logId) { logId = 'log-' + rnd(12); await setMeta('logId', logId); }
      loaded = true; if (!unsaved.length) openError = ''; wording();
    } catch (e) { openError = (e && e.message) || 'storage unavailable'; }
    emit(); return loaded;
  }
  // Another copy of the app may have saved something while this one was in the background.
  async function refresh() {
    if (!loaded) { await load(); return; }
    try {
      let n = 0, id; await safe(['events', 'meta'], 'readonly', tx => { tx.objectStore('events').count().onsuccess = e => { n = e.target.result; }; tx.objectStore('meta').get('logId').onsuccess = e => { id = e.target.result; }; });
      // Another log id: the other copy erased or restored. What is in memory here is the old log, so everything is read again.
      // Fewer entries than there should be means the same.
      if (id && (id !== logId || n < events.length - unsaved.length)) { await reload(); emit(); } else if (n !== events.length - unsaved.length) { take(await safe(['events'], 'readonly', tx => tx.objectStore('events').getAll())); emit(); }
    } catch (e) { /* the next save will report it */ }
    if (unsaved.length) retry();
  }

  // Reads everything as it is stored now. Entries this copy hasn't been able to store yet are kept.
  async function reload() {
    const got = await stored(); events = []; ids = new Set(); take(got.events); take(unsaved); meta = got.meta; logId = meta.logId || logId;
  }
  async function stored() {
    const got = { events: [], meta: {} };
    await safe(['events', 'meta'], 'readonly', tx => {
      got.meta = {}; tx.objectStore('events').getAll().onsuccess = e => { got.events = e.target.result; };
      tx.objectStore('meta').openCursor().onsuccess = e => { const c = e.target.result; if (c) { got.meta[c.key] = c.value; c.continue(); } };
    });
    return got;
  }

  // ---------- writing ----------
  function make(type, fields) {
    lastMs = Math.max(Date.now(), lastMs + 1); // always moves forward, so "newest wins" holds even if the clock is changed
    return Object.assign({ id: Date.now().toString(36) + '-' + rnd(8), type, v: V, app: 'wellness ' + APP, ms: lastMs, logged: M.iso(Date.now()) }, JSON.parse(JSON.stringify(fields)));
  }
  function put(list) { return safe(['events'], 'readwrite', tx => { const s = tx.objectStore('events'); list.forEach(e => s.put(e)); }); }
  // Shows on screen at once; resolves true only when the phone confirms it is stored.
  async function add(list) {
    list = Array.isArray(list) ? list : [list];
    take(list); unsaved = unsaved.concat(list); emit();
    try { await put(list); const done = new Set(list.map(e => e.id)); unsaved = unsaved.filter(e => !done.has(e.id)); if (!unsaved.length) { openError = ''; failed = false; } emit(); return true; }
    catch (e) { openError = (e && e.message) || 'write failed'; failed = true; emit(); return false; }
  }
  function retry() {
    if (retrying) return retrying;
    const list = unsaved.slice(); if (!list.length) return Promise.resolve(true);
    retrying = put(list).then(() => { const done = new Set(list.map(e => e.id)); unsaved = unsaved.filter(e => !done.has(e.id)); if (!unsaved.length) { openError = ''; failed = false; } return true; },
      e => { openError = (e && e.message) || 'write failed'; return false; }).finally(() => { retrying = null; emit(); });
    return retrying;
  }
  function setMeta(k, v) { meta[k] = v; return safe(['meta'], 'readwrite', tx => { v === undefined ? tx.objectStore('meta').delete(k) : tx.objectStore('meta').put(v, k); }).then(() => true, () => false); }

  // The wording of every question is kept in the log itself, with the day it started. Added quietly: if it can't be stored now, the next start tries again.
  async function wording() {
    const list = WellQ.missing(events, M.dayOf(M.iso(Date.now())), M.dayOf).map(q => make('question', q)); if (!list.length) return;
    try { await put(list); take(list); emit(); } catch (e) { /* next start */ }
  }

  // ---------- export and restore ----------
  async function sha256(text) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join(''); }
  // Line 1 describes the file, then one entry per line in saved order, then END.
  async function exportFile() {
    const list = events.slice().sort((a, b) => a.ms - b.ms || (a.id < b.id ? -1 : 1));
    const body = list.map(e => JSON.stringify(e)).join('\n'), now = Date.now(), at = M.iso(now);
    const head = { format: FORMAT, v: V, app: APP, log: logId, exported: at, count: list.length, sha256: await sha256(body) };
    return { name: 'Test Wellness ' + at.slice(0, 10) + ' ' + at.slice(11, 19).replace(/:/g, '') + '.txt', text: JSON.stringify(head) + '\n' + (body ? body + '\n' : '') + 'END\n', count: list.length };
  }
  async function readExport(text) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    let head; try { head = JSON.parse(lines[0]); } catch (e) { throw new Error('This isn’t a Wellness or Headache Log export.'); }
    if (!head || !READS.includes(head.format)) throw new Error('This isn’t a Wellness or Headache Log export.');
    if (head.v > V) throw new Error('This file came from a newer version of the app. Update the app first.');
    if (lines[lines.length - 1] !== 'END' || lines.length - 2 !== head.count) throw new Error('This file is cut short. Try an earlier export.');
    const body = lines.slice(1, -1);
    if (await sha256(body.join('\n')) !== head.sha256) throw new Error('This file is damaged. Try an earlier export.');
    const list = body.map(l => JSON.parse(l)), mine = new Map(events.map(e => [e.id, e]));
    const fresh = [], clash = [];
    for (const e of list) { const x = mine.get(e.id); if (!x) fresh.push(e); else if (canon(x) !== canon(e)) clash.push(e.id); }
    return { head, list, fresh, clash, sameLog: head.log === logId, empty: events.every(e => SETUP.has(e.type)) };
  }
  function canon(x) { return JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v); }
  // On a phone that holds nothing but a medicine list, the file becomes the log: its id, its entries, its medicines.
  // Medicines that exist only on this phone are kept. Anywhere else, only missing entries are added.
  async function restore(r) {
    if (!r.empty) { const ok = await add(r.fresh); await wording(); return ok; }
    const theirs = new Set(r.list.filter(e => e.type === 'product').map(e => e.pid));
    // Another copy of the app may have saved something since the file was picked, so what counts is what is stored at this very moment.
    // Entries this copy hasn't been able to store yet count too.
    const done = await replaceAll(stored => { const now = stored.concat(unsaved); return now.every(e => SETUP.has(e.type)) ? r.list.concat(now.filter(e => e.type === 'product' && !theirs.has(e.pid))) : null; }, r.head.log);
    // The phone can store everything and still report a failure. The second try then finds the file's own entries.
    if (!done) { await refresh(); if (r.list.every(e => ids.has(e.id))) return true; throw new Error('This phone isn’t empty any more, so nothing was changed. Pick the file again.'); }
    return true;
  }
  // One step on the phone: either all of it happens or none of it. Only this app's own two tables. fill gets the entries as they are stored now
  // and returns the new ones, or null to leave everything alone.
  async function replaceAll(fill, id) {
    let list = null, gone;
    await safe(['events', 'meta'], 'readwrite', tx => {
      const s = tx.objectStore('events'), q = tx.objectStore('meta'); list = null;
      q.get('gone').onsuccess = g => { s.getAll().onsuccess = e => {
        const old = e.target.result, x = fill(old); if (!x) return;
        list = x; gone = erased(old.concat(unsaved), g.target.result); s.clear(); q.clear(); list.forEach(y => s.put(y)); q.put(id, 'logId'); if (gone) q.put(gone, 'gone');
      }; };
    });
    if (!list) return false;
    events = []; ids = new Set(); unsaved = []; meta = { logId: id }; if (gone) meta.gone = gone; logId = id; failed = false; openError = ''; take(list); await wording(); emit(); return true;
  }
  // The days and weeks whose answers went to the training tracker before the log was replaced. The tracker keeps old answers for a day that
  // is missing from its copy, so these have to stay in it, empty (see handoff in model.js). Dates only, never an answer.
  function erased(old, was) {
    const x = M.handoff(M.derive(old), M.dayOf(M.iso(Date.now())), was), days = Object.keys(x.days).sort(), weeks = Object.keys(x.weeks).sort();
    return days.length || weeks.length ? { days, weeks } : undefined;
  }
  // A new log id tells the PC this is a fresh start. The medicine list stays.
  const erase = keep => replaceAll(() => keep || [], 'log-' + rnd(12));

  setInterval(() => { if (failed && unsaved.length) retry(); }, 10000);
  return { APP, load, refresh, make, add, retry, setMeta, exportFile, readExport, restore, erase,
    get events() { return events; }, get count() { return events.filter(e => e.type !== 'question').length; }, get unsaved() { return failed ? unsaved.length : 0; }, get pending() { return unsaved.length; }, get error() { return openError; }, get loaded() { return loaded; }, get meta() { return meta; }, get logId() { return logId; },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); } };
})();
