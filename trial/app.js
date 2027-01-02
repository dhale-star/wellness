'use strict';
// Wellness screens. Anything the person typed is put on screen as text, never as HTML.
(() => {
  const M = HLModel, root = document.getElementById('app');
  const HOUR = 36e5, DAY = 864e5;
  const { STAGE, SIDE, REASON, RELIEF, CORE, FULL, AFTER, PLACE, WORK, GAME, GRADE, KIND, WHO, HOW } = WellQ, Q = WellQ.label, HELP = WellQ.help;
  const ANCHOR = { 0: 'Nothing', 3: 'Noticeable', 5: 'Distracting', 7: 'Hard to ignore', 10: 'the worst I’ve had' };
  const ING = [['acetaminophen', 'Acetaminophen'], ['ibuprofen', 'Ibuprofen'], ['naproxen', 'Naproxen'], ['asa', 'ASA (Aspirin)'], ['methocarbamol', 'Methocarbamol'], ['codeine', 'Codeine'], ['caffeine', 'Caffeine']];
  const ingName = k => (ING.find(x => x[0] === k) || [k, k])[1];
  const FOLDER = 'Food test';                            // the one iCloud folder that the phone saves everything in
  const ui = { tab: 'log', days: 14, deleted: false, sheet: null, toastTimer: 0 };
  let d = M.derive([]), ready = false;

  // ---------- small helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(3)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const btn = (text, cls, fn, sub) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, text, sub ? h('small', { text: sub }) : null);
  const now = () => Date.now(), today = () => M.dayOf(M.iso(now()));
  const clock = ms => new Date(ms).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }).replace('a.m.', 'am').replace('p.m.', 'pm');
  const calDay = ms => M.iso(ms).slice(0, 10); // the real calendar date, for showing times
  const dayName = (day, long, base) => { const k = base || today(); if (day === k) return 'Today'; if (day === M.addDays(k, -1)) return 'Yesterday';
    return new Date(day + 'T12:00:00').toLocaleDateString('en-CA', { weekday: long ? 'long' : 'short', month: 'short', day: 'numeric' }); };
  const when = ms => { const day = calDay(ms), k = calDay(now()); return day === k ? clock(ms) : dayName(day, false, k) + ', ' + clock(ms); };
  function span(ms) { const m = Math.max(0, Math.round(ms / 6e4)); if (m < 60) return m + ' min'; const H = Math.floor(m / 60); if (H < 48) return H + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); return Math.round(H / 24) + ' days'; }
  const toLocal = ms => M.iso(ms).slice(0, 16);
  const fromLocal = s => { const x = new Date(s).getTime(); return x > 946684800000 ? x : null; }; // a half-typed year isn't a date yet
  // Pickers only know minutes. In the same minute as the step before, put it just after that step.
  const after = (ms, prev) => ms <= prev && Math.floor(ms / 6e4) === Math.floor(prev / 6e4) ? prev + 1000 : ms;
  const pills = n => n === 0.5 ? '½' : Number.isInteger(n) ? String(n) : Math.floor(n) + '½';
  const label = (list, k) => (list.find(x => x[0] === k) || [k, k])[1];
  const mg = n => Math.round(n).toLocaleString('en-CA') + ' mg';

  function toast(msg, act, fn, top, ms) {
    document.querySelectorAll('.toast').forEach(x => x.remove()); clearTimeout(ui.toastTimer);
    const el = h('div', { class: 'toast' + (top || ui.sheet ? ' top' : ''), role: 'status' }, h('span', { text: msg }), act ? h('button', { type: 'button', text: act, onclick: () => { el.remove(); fn(); } }) : null);
    document.body.append(el); ui.toastTimer = setTimeout(() => el.remove(), ms || (act ? 9000 : 3200));
  }
  // Every save goes through here, so "Saved" is only ever said once the phone has stored it.
  // If storing fails, the entry waits in memory under the red warning, so forms still close: saving twice would log it twice.
  async function save(list, msg, act, fn) { if (await Store.add(list)) { if (msg) toast(msg, act, fn); } else toast('Not stored yet. See the warning at the top.', null, null, true); return true; }
  // The screen changes right after some taps. Ignore a second tap that was meant for the button that was there before.
  let guardUntil = 0; const guard = ms => { guardUntil = now() + (ms || 700); };
  document.addEventListener('click', e => { if (now() < guardUntil && guardUntil - now() <= 700) { e.stopPropagation(); e.preventDefault(); } }, true);
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const fix = (target, set) => Store.make('correction', { target, set });
  const drop = (target, on) => Store.make('correction', { target, deleted: on !== false });

  function opts(list, get, set, cls, multi) {
    const box = h('div', { class: 'opts ' + (cls || ''), role: 'group' });
    const paint = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(multi ? get().includes(list[i][0]) : get() === list[i][0])));
    list.forEach(([k, t, sub]) => box.append(h('button', { type: 'button', class: 'opt', onclick: () => { set(k); paint(); } }, t, sub ? h('small', { text: sub }) : null)));
    paint(); box.paint = paint; return box;
  }
  let gid = 0;
  // A longer remark in brackets at the end of a label is set smaller. The words stay the same.
  const lab = t => { const m = /^(.*\S )(\([^()]{6,}\))$/.exec(t); return m ? [m[1], h('span', { class: 'aside', text: m[2] })] : [t]; };
  const group = (title, ...kids) => { const id = 'g' + (++gid), el = h('div', { class: 'group' }, title ? h('h3', { id }, lab(title)) : null, kids); if (title) el.querySelectorAll('.opts').forEach(o => o.setAttribute('aria-labelledby', id)); return el; };
  const withClass = (el, c) => { el.classList.add(c); return el; };
  // The progress strip over a check: one part per question, green when answered, bright blue for the next one. get: [[element, answered], …] as shown now.
  function strip(get, what) {
    const el = h('div', { class: 'strip', role: 'img' });
    el.paint = () => {
      const all = get(), next = all.findIndex(x => !x[1]), n = all.filter(x => x[1]).length;
      el.setAttribute('aria-label', n + ' of ' + all.length + ' ' + what);
      el.replaceChildren(...all.map((x, i) => h('span', { class: x[1] ? 'ok' : i === next ? 'next' : null })));
      all.forEach((x, i) => { x[0].classList.toggle('done', x[1]); x[0].classList.toggle('next', i === next); });
    };
    el.paint(); return el;
  }
  const toggleIn = (arr, k) => { const i = arr.indexOf(k); if (i < 0) arr.push(k); else arr.splice(i, 1); };

  // Choose a time: quick chips plus an exact picker. st[key] is a time, null (not chosen yet) or 'now', which keeps moving until it's saved.
  // chips: [label, function giving the time]. st.changed says whether it was touched.
  const timeOf = v => v === 'now' ? now() : v;
  function timePick(st, key, chips) {
    const inp = h('input', { type: 'datetime-local', 'aria-label': 'Exact date and time' }), line = h('p', { class: 'small muted' });
    const show = typed => { const v = st[key]; if (!typed) inp.value = v == null ? '' : toLocal(timeOf(v)); line.textContent = v == null ? 'Not picked yet' : v === 'now' ? 'Now, ' + clock(now()) : when(v); };
    const set = (v, typed) => { st[key] = v; st.changed = true; show(typed); if (st.touch) st.touch(); };
    inp.addEventListener('input', () => set(fromLocal(inp.value), true));
    show();
    const tick = setInterval(() => { if (!inp.isConnected) clearInterval(tick); else if (st[key] === 'now' && document.activeElement !== inp) show(); }, 15000);
    return h('div', { class: 'group' }, chips && chips.length ? h('div', { class: 'opts' }, chips.map(([t, f]) => h('button', { type: 'button', class: 'opt', text: t, onclick: () => set(f()) }))) : null, inp, line);
  }
  const ago = [['Now', () => 'now'], ['15 min ago', () => now() - 9e5], ['1 hour ago', () => now() - HOUR], ['2 hours ago', () => now() - 2 * HOUR]];

  // ---------- sheets ----------
  function sheet(title, body, foot, o) {
    closeSheet(true); o = o || {};
    const close = h('button', { type: 'button', class: 'link', text: o.closeText || 'Cancel', onclick: () => { closeSheet(); o.onclose && o.onclose(); } });
    const wrap = h('div', { class: 'wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'shade' }),
      h('div', { class: 'sheet' + (o.full ? ' full' : '') }, h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-top' }, h('h2', { text: title }), close), o.strip), h('div', { class: 'sheet-body' + (o.wide ? ' wide' : '') }, body), foot ? h('div', { class: 'sheet-foot' }, foot) : null));
    root.inert = true; ui.escape = () => close.click();
    document.body.append(wrap); ui.over = o.over || null; ui.touched = now(); document.body.classList.add('noscroll'); document.querySelectorAll('.toast').forEach(x => x.classList.add('top')); ui.sheet = wrap; close.focus({ preventScroll: true });
    return wrap;
  }
  function closeSheet(quiet) { if (!ui.sheet) return; ui.sheet.remove(); ui.sheet = null; ui.over = null; document.body.classList.remove('noscroll'); root.inert = false; if (!quiet) { render(); const h1 = root.querySelector('h1'); if (h1) h1.focus({ preventScroll: true }); } }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) ui.escape(); });
  // A check left open until its day is over would put the new day's answers on the old day. It is closed when the app comes back, or after
  // ten quiet minutes; what was filled in stays a draft for the day it belongs to.
  document.addEventListener('input', () => { ui.touched = now(); }, true); document.addEventListener('click', () => { ui.touched = now(); }, true);
  function closeOld(back) { if (ui.sheet && ui.over && ui.over() && (back || now() - ui.touched > 6e5)) { closeSheet(); toast('A new day has started, so the earlier check was closed. Anything not saved is listed on the Today screen'); } }
  // Folding or unfolding the phone lays the page out again: keep the field being typed in in view.
  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; const f = document.activeElement; if (f && /^(INPUT|TEXTAREA)$/.test(f.tagName)) f.scrollIntoView({ block: 'center' }); });
  // A short pop-up stands at the bottom, where the keyboard comes up: lift it, so its button stays in reach.
  const vv = window.visualViewport, lift = () => document.documentElement.style.setProperty('--keys', (vv.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))) + 'px');
  if (vv) { vv.addEventListener('resize', lift); vv.addEventListener('scroll', lift); }
  const dayOver = day => { const open = today(); return () => open === day && today() !== day; };
  function once(fn) { let busy = false; return async (...a) => { if (busy) return; busy = true; try { await fn(...a); } finally { busy = false; } }; }
  // A half-filled follow-up or bedtime check is kept on the phone, so closing the app loses nothing.
  const draftKey = k => 'draft:' + k;
  // A draft belongs to the entry it was started from, as that entry was then (null = a new one). If the entry was since saved, corrected,
  // deleted or brought back, the draft is out of date and must never stand in for it.
  const basis = e => e ? e.id + ':' + Store.events.filter(x => x.type === 'correction' && x.target === e.id).length : null;
  const loadDraft = (k, e) => { try { const x = JSON.parse(Store.meta[draftKey(k)] || 'null'); if (x && x.st && x.of === basis(e)) return x.st; } catch (err) { /* unreadable: ignore */ } dropDraft(k); return null; };
  const keepDraft = (k, st, e) => Store.setMeta(draftKey(k), JSON.stringify({ of: basis(e), st }));
  const hasDraft = k => { try { const x = JSON.parse(Store.meta[draftKey(k)] || 'null'); return !!x && !!x.st && x.of === null; } catch (err) { return false; } }; // a new one, started and not saved
  const dropDraft = k => { if (!Store.unsaved && Store.meta[draftKey(k)] !== undefined) Store.setMeta(draftKey(k), undefined); };

  // ---------- episodes ----------
  const epNow = id => M.derive(Store.events).episodes.find(x => x.id === id);
  // "Now" for a headache: never before its last step, even if the phone's clock was moved back.
  const stepTime = ep => M.iso(Math.max(now(), M.t(ep.line[ep.line.length - 1].at) + 1000));
  // Starting again within 24 hours of the last one continues it; the message offers to keep them separate.
  const begin = once(async (stage, extra) => {
    d = M.derive(Store.events); if (d.open) { render(); return; }
    guard();
    const at = M.iso(now()), last = d.episodes[d.episodes.length - 1];
    if (last && last.end !== null && now() - last.end < DAY && now() > M.t(last.endIso)) {
      const re = Store.make('episode_reopen', Object.assign({ ep: last.id, at, stage }, extra));
      await save(re, 'Continuing the one from ' + when(last.start), 'Make separate', () => split(last.id, re.id));
    } else await save(Store.make('episode_start', Object.assign({ at, stage }, extra)), extra && extra.woke ? 'Logged. You woke up with it' : 'Started ' + clock(now()));
  });
  // Turns a return into a headache of its own, taking everything after it along.
  const split = once(async (id, reId) => {
    const ep = epNow(id), i = ep ? ep.line.findIndex(e => e.id === reId) : -1; if (i < 0) return;
    const re = ep.line[i], st = Store.make('episode_start', { at: re.at, stage: re.stage, side: re.side || null, woke: !!re.woke });
    const later = new Set(ep.line.slice(i + 1).map(e => e.id));
    const move = M.derive(Store.events).live.filter(e => e.ep === id && e.type !== 'dose' && (later.has(e.id) || (e.type === 'symptoms' && e.ms > re.ms) || (e.type === 'episode_still' && M.t(e.at) >= M.t(re.at))));
    await save([drop(re.id), st].concat(move.map(k => fix(k.id, { ep: st.id }))), 'Now a separate headache'); closeSheet();
  });
  const setStage = once(async (ep, stage) => {
    if (stage === ep.stage) return;
    const last = ep.line[ep.line.length - 1], since = now() - M.t(last.logged);
    // A second tap within two minutes is a slip of the thumb, not a change in the headache. Only for a step logged as it happened.
    if (last.type !== 'episode_end' && since >= 0 && since < 12e4 && Math.abs(M.t(last.at) - M.t(last.logged)) < 12e4) await save(fix(last.id, { stage }), 'Changed to ' + STAGE[stage][0].toLowerCase());
    else await save(Store.make('episode_stage', { ep: ep.id, at: stepTime(ep), stage }), STAGE[stage][0] + ', ' + clock(now()));
  });
  const endNow = once(async ep => {
    guard();
    await save(Store.make('episode_end', { ep: ep.id, at: stepTime(ep), precision: 'exact' }), M.rank(ep.maxSince) ? null : 'Logged as a warning that passed');
    const cur = epNow(ep.id); if (cur && cur.needsForm) formSheet(cur);
  });

  // Checks a set of changes to one headache before they are saved. Returns a sentence, or '' when fine.
  function problem(changes, id) {
    const after = M.derive(Store.events.concat(changes)), ep = after.episodes.find(x => x.id === id);
    if (!ep) return '';
    const limit = Math.max(now(), ...Store.events.map(e => M.t(e.logged))) + 6e4, line = ep.line.map(e => M.t(e.at));
    if (line.some(x => !isFinite(x))) return 'Pick a full date and time.';
    if (line.some(x => x > limit)) return 'That time is in the future.';
    if (ep.line[0].type !== 'episode_start') return 'The start has to come before everything else in this headache.';
    // The order things happened in must match the order of their kinds: nothing but a restart can follow an end.
    let open = true;
    for (const e of ep.line.slice(1)) {
      if (e.type === 'episode_end') { if (!open) return 'It would end twice.'; open = false; }
      else if (e.type === 'episode_stage' && !open) return 'It can’t change after it ended. Move the end later.';
      else if (e.type === 'episode_reopen') { if (open) return 'It came back before it ended. Check the times.'; open = true; }
    }
    const lim = ep.open ? now() : ep.end;
    for (const o of after.episodes) if (o.id !== id) { const oe = o.open ? now() : o.end; if (ep.start < oe && o.start < lim) return 'That overlaps the one from ' + when(o.start) + '.'; }
    return '';
  }

  // entry: the end being fixed; without one, this ends the headache that is open.
  function endSheet(ep, done, entry) {
    if (!ep) return;
    const i = entry ? ep.line.findIndex(e => e.id === entry.id) : ep.line.length, floor = Math.max(...ep.line.slice(0, i).map(e => M.t(e.at))), next = ep.line[i + 1];
    const quiet = now() - ep.lastActivity > 4 * HOUR, known = entry && entry.precision !== 'unknown';
    const st = { at: known ? M.t(entry.at) : entry || quiet ? null : 'now' }, err = h('p', { class: 'need', role: 'alert' });
    const go = once(async unsure => {
      if (!unsure && st.at == null) { err.textContent = 'Pick a time, or “I’m not sure”.'; return; }
      if (known && !unsure && !st.changed) { closeSheet(); if (done) done(); return; }
      // Only "now" is exact. A time remembered later is an estimate.
      const f = unsure ? { at: entry ? entry.at : stepTime(ep), precision: 'unknown' } : { at: st.at === 'now' ? stepTime(ep) : M.iso(after(st.at, floor)), precision: st.at === 'now' ? 'exact' : 'estimate' };
      const c = entry ? fix(entry.id, f) : Store.make('episode_end', Object.assign({ ep: ep.id }, f)), bad = problem([c], ep.id); if (bad) { err.textContent = bad; return; }
      await save(c, 'Saved'); closeSheet(); const cur = epNow(ep.id); if (done) done(); else if (cur && cur.needsForm) formSheet(cur);
    });
    sheet('When did it end?', [group('Last step before that: ' + when(floor), timePick(st, 'at', endChips(floor, next ? M.t(next.at) : now(), !next))), err],
      [btn('Save', 'go', () => go(false)), btn('I’m not sure', '', () => go(true))], { onclose: entry ? done : null });
  }
  // Rough times that fall between the step before and the step after.
  function endChips(floor, limit, nowToo) {
    const out = nowToo ? [['Now', () => 'now']] : [];
    for (const back of [0, 1]) for (const [t, H] of [['Overnight, about 3 am', 3], ['Early morning', 7], ['Late morning', 11], ['Afternoon', 15], ['Evening', 20]]) {
      const x = new Date(now()); x.setDate(x.getDate() - back); x.setHours(H, 0, 0, 0);
      if (x.getTime() > floor && x.getTime() < limit) out.push([(back ? 'Yesterday, ' + t.toLowerCase() : t), () => x.getTime()]);
    }
    return out;
  }

  // Moves the latest start: the first one, or the return if it came back.
  function startSheet(ep) {
    const on = ep.onset, st = { at: M.t(on.at) }, err = h('p', { class: 'need', role: 'alert' });
    sheet(on.type === 'episode_reopen' ? 'When did it come back?' : 'When did it start?', [timePick(st, 'at', [['15 min ago', () => now() - 9e5], ['30 min ago', () => now() - 18e5], ['1 hour ago', () => now() - HOUR], ['2 hours ago', () => now() - 2 * HOUR]]), err], btn('Save', 'go', once(async () => {
      if (st.at == null) { err.textContent = 'Pick a date and time.'; return; }
      const c = fix(on.id, { at: M.iso(st.at) }), bad = problem([c], ep.id); if (bad) { err.textContent = bad; return; }
      await save(c, 'Start time changed'); closeSheet();
    })));
  }

  // ---------- follow-up form ----------
  function formSheet(ep) {
    const full = ep.want === 'full', key = 'form:' + ep.id, old = ep.symptoms;
    const blank = { worst: null, core: null, none: false, groups: {}, note: '', relief: {} };
    const st = loadDraft(key, old) || (old ? { worst: old.worst, core: clone(old.core || []), none: !!old.core && !old.core.length, groups: clone(old.groups || {}), note: old.note || '', relief: {} } : blank);
    if (!st.core) st.core = []; if (!st.relief) st.relief = {};
    const touch = () => keepDraft(key, st, old), err = h('p', { class: 'need', role: 'alert' });
    const core = opts(CORE.concat([['none', 'None of these']]), () => st.none ? ['none'] : st.core, k => {
      if (k === 'none') { st.none = !st.none; st.core = []; } else { st.none = false; toggleIn(st.core, k); } err.textContent = ''; touch(); }, '', true);
    const worst = opts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [n, String(n)]), () => st.worst, k => { st.worst = st.worst === k ? null : k; touch(); }, 'row figs five');
    const doses = ep.doses.map(x => { const cur = () => st.relief[x.id] !== undefined ? st.relief[x.id] : d.relief[x.id];
      return group(doseText(x) + ', ' + clock(M.t(x.at)) + Q('relief.value').replace('{dose}', ''), opts(RELIEF, cur, k => { st.relief[x.id] = k; touch(); }, 'row')); });
    const note = h('textarea', { 'aria-label': 'Anything else', placeholder: 'Anything else you noticed', oninput: e => { st.note = e.target.value; touch(); } }); note.value = st.note;
    const parts = [h('div', { class: 'col' }, h('p', { class: 'small' }, 'Ended ' + (ep.precision === 'unknown' ? 'at an unknown time' : when(ep.end)) + '. ', h('button', { type: 'button', class: 'link', text: 'Change time', onclick: () => { const e = ep.line.find(x => x.id === ep.endId); endSheet(ep, () => { const cur = epNow(ep.id); if (cur && !cur.open) formSheet(cur); }, e); } })), group(Q('symptoms.worst'), worst), group(Q('symptoms.core'), core), doses)];
    const rest = full ? FULL.map(([g, title, list]) => { if (!st.groups[g]) st.groups[g] = [];
      const box = group(title, opts(list, () => st.groups[g], k => { toggleIn(st.groups[g], k); touch(); }, '', true));
      if (g === 'nerve') box.append(h('p', { class: 'note', text: 'If numbness, weakness, trouble speaking, sudden vision loss or a droopy eyelid is new for you, get urgent care first.' })); return box; }) : [];
    parts.push(h('div', { class: 'col' }, rest, group(Q('symptoms.note'), note), full ? h('p', { class: 'small muted', text: 'Leave a group blank if nothing fits.' }) : null));
    const saveIt = once(async () => {
      if (!st.none && !st.core.length) { err.textContent = 'Pick what came with it, or “None of these”.'; core.scrollIntoView({ block: 'center' }); return; }
      const list = [Store.make('symptoms', { ep: ep.id, list: full ? 'full' : 'short', worst: st.worst, core: st.core, groups: full ? Object.fromEntries(Object.entries(st.groups).filter(([, v]) => v.length)) : {}, note: st.note.trim() })];
      for (const [id, v] of Object.entries(st.relief)) if (v !== d.relief[id]) list.push(Store.make('relief', { dose: id, value: v }));
      await save(list, 'Saved'); dropDraft(key); closeSheet();
    });
    sheet((full ? 'About ' : 'Quick follow-up: ') + when(ep.start), parts, [err, btn('Save', 'go', saveIt)], { wide: true, full: true, closeText: ep.needsForm ? 'Later' : 'Cancel', onclose: () => { if (!ep.needsForm) dropDraft(key); } });
  }
  const skipForm = once(async ep => {
    const e = Store.make('symptoms', { ep: ep.id, list: ep.want, skipped: true });
    if (await save(e, 'Skipped. Saved as not answered', 'Undo', () => save(drop(e.id)))) dropDraft('form:' + ep.id);
  });

  // ---------- medicine ----------
  const doseText = x => { const p = d.products.get(x.pid), v = p && M.productAt(p, M.t(x.at)); return (v ? v.name : 'Unknown product') + ' × ' + pills(x.pills); };
  const mainIng = v => [Object.keys(v.ing).length ? Object.entries(v.ing).map(([k, n]) => ingName(k) + ' ' + n).join(' + ') + ' mg' : '', v.other].filter(Boolean).join(' + ');
  // Ingredients typed by name have no mg to add up, so pills are counted instead.
  function otherPills(skip) { const sum = {}; for (const x of d.doses) { const at = M.t(x.at), p = d.products.get(x.pid); if (!p || x.id === skip || at > now() || at <= now() - DAY) continue; const v = M.productAt(p, at); if (v.other) sum[v.other] = (sum[v.other] || 0) + x.pills; } return sum; }
  // Looks 24 hours each way, so a dose logged late is still compared with the ones around it.
  function doseNotice(x) {
    const at = M.t(x.at), p = d.products.get(x.pid); if (!p) return [];
    const v = M.productAt(p, at), out = [], near = d.doses.filter(o => o.id !== x.id && d.products.has(o.pid) && Math.abs(M.t(o.at) - at) < DAY).map(o => M.productAt(d.products.get(o.pid), M.t(o.at)));
    const has = k => near.some(o => o.ing[k]);
    for (const k of Object.keys(v.ing)) if (has(k) && k !== 'caffeine') out.push(ingName(k) + ' was in more than one dose within 24 hours. Check the total below.');
    if (v.other && near.some(o => o.other.toLowerCase() === v.other.toLowerCase())) out.push(v.other + ' was in more than one dose within 24 hours.');
    if ((v.ing.codeine && has('methocarbamol')) || (v.ing.methocarbamol && has('codeine'))) out.push('Codeine and a muscle relaxer were both logged within 24 hours. Both can cause drowsiness and slow breathing. Check with a pharmacist.');
    if (!v.confirmed) out.push(v.name + ': strengths are unconfirmed. Go by the package.');
    return out;
  }
  const epAt = ms => d.episodes.filter(e => ms >= e.start && (e.open || ms <= e.end)).pop();
  function doseSheet(pid, edit) {
    const p = d.products.get(pid); if (!p) return;
    const st = edit ? { n: edit.pills, at: M.t(edit.at), reason: edit.reason } : { n: 1, at: 'now', reason: d.open ? 'headache' : null };
    st.pid = pid;
    const err = h('p', { class: 'need', role: 'alert' }), out = h('output', { 'aria-live': 'polite' }), info = h('div', { class: 'group' });
    const paint = () => {
      const v = M.productAt(d.products.get(st.pid), st.at == null ? now() : timeOf(st.at));
      out.replaceChildren(pills(st.n), h('small', { text: st.n === 1 || st.n === 0.5 ? 'pill' : 'pills' }));
      const sum = M.last24(edit ? Object.assign({}, d, { doses: d.doses.filter(x => x.id !== edit.id) }) : d, now()), more = otherPills(edit && edit.id);
      info.replaceChildren(h('p', { class: 'small muted', text: mainIng(v) + ' per pill' }),
        ...Object.keys(v.ing).filter(k => sum[k]).map(k => h('p', { class: 'small', text: ingName(k) + ' already logged in the past 24 hours: ' + mg(sum[k]) })),
        v.other && more[v.other] ? h('p', { class: 'small', text: v.other + ' already logged in the past 24 hours: ' + pills(more[v.other]) + (more[v.other] > 1 ? ' pills' : ' pill') }) : '',
        v.confirmed ? '' : h('p', { class: 'note', text: 'Strengths unconfirmed. Go by the package.' }));
    };
    const step = x => { st.n = Math.min(20, Math.max(0.5, x > 0 ? (st.n < 1 ? 1 : st.n + 1) : (st.n <= 1 ? 0.5 : st.n - 1))); paint(); };
    st.touch = paint; paint();
    const body = [h('div', { class: 'col' },
      edit ? group('Product', opts([...d.products.values()].filter(q => !q.now.hidden || q.pid === pid).map(q => [q.pid, q.now.name]), () => st.pid, k => { st.pid = k; paint(); })) : null,
      group('How many', h('div', { class: 'step' }, btn('−', '', () => step(-1)), out, btn('+', '', () => step(1)))), info),
    h('div', { class: 'col' }, group(Q('dose.reason'), opts(REASON, () => st.reason, k => { st.reason = k; err.textContent = ''; }, 'row')), group('When', timePick(st, 'at', edit ? null : ago)))];
    const go = once(async () => {
      if (!st.reason) { err.textContent = 'Pick what it was for.'; return; }
      if (st.at == null) { err.textContent = 'Pick a date and time.'; return; }
      const at = timeOf(st.at); if (at > now() + 6e4) { err.textContent = 'That time is in the future.'; return; }
      const ep = epAt(at), f = { pid: st.pid, pills: st.n, at: edit && !st.changed ? edit.at : M.iso(at), reason: st.reason, ep: ep ? ep.id : null };
      await save(edit ? fix(edit.id, f) : Store.make('dose', f), 'Saved: ' + d.products.get(st.pid).now.name + ' × ' + pills(st.n) + ', ' + when(at)); closeSheet();
    });
    sheet(edit ? 'Edit dose' : p.now.name, body, [err, btn('Save', 'go', go), edit ? btn('Delete this dose', 'warn', () => remove(edit.id, 'Dose deleted')) : null], { wide: true });
  }
  const remove = async (id, msg) => { await save(drop(id), msg, 'Undo', () => save(drop(id, false), 'Restored')); closeSheet(); };

  function productSheet(pid) {
    const p = pid && d.products.get(pid), v = p && p.now, st = { name: v ? v.name : '', ing: Object.assign({}, v && v.ing), confirmed: v ? v.confirmed : null, hidden: v ? v.hidden : false, other: v ? v.other : '', mode: null, from: 'now' };
    const err = h('p', { class: 'need', role: 'alert' });
    const name = h('input', { type: 'text', maxlength: '60', value: st.name, oninput: e => { st.name = e.target.value; } });
    const other = h('input', { type: 'text', maxlength: '120', value: st.other, placeholder: 'Any other active ingredient', oninput: e => { st.other = e.target.value; } });
    const ings = ING.map(([k, t]) => h('label', { class: 'ing' }, t, h('input', { type: 'text', inputmode: 'decimal', maxlength: '7', placeholder: 'mg', value: st.ing[k] || '', 'aria-label': t + ' mg per pill', oninput: e => { st.ing[k] = e.target.value; } })));
    const from = h('div', { hidden: true }, group('First used', timePick(st, 'from', ago.slice(0, 1))));
    const used = p && d.doses.some(x => x.pid === pid);
    const go = once(async () => {
      const ing = {}; for (const [k, x] of Object.entries(st.ing)) { const s = String(x == null ? '' : x).trim(); if (!s) continue; const q = /^\d{1,4}([.,]\d{1,2})?$/.test(s) ? Number(s.replace(',', '.')) : NaN; if (!(q >= 0 && q <= 5000)) { err.textContent = 'Check the amount for ' + ingName(k).toLowerCase() + '.'; return; } if (q) ing[k] = q; }
      if (!st.name.trim()) { err.textContent = 'Give it a name.'; return; }
      if (!Object.keys(ing).length && !st.other.trim()) { err.textContent = 'Copy at least one ingredient from the package.'; return; }
      if (st.confirmed === null) { err.textContent = 'Say whether you checked the strengths against the package.'; return; }
      const changed = v && JSON.stringify(Object.entries(ing).sort()) !== JSON.stringify(Object.entries(v.ing).sort());
      if (used && changed && !st.mode) { err.textContent = 'Pick what changed, below.'; return; }
      if (st.mode === 'new' && st.from == null) { err.textContent = 'Pick when you first used it.'; return; }
      if (st.mode === 'new' && timeOf(st.from) > now() + 6e4) { err.textContent = 'That time is in the future.'; return; }
      if (st.mode === 'new' && timeOf(st.from) <= v.from) { err.textContent = 'That’s before your last change to this product.'; return; }
      const e = Store.make('product', { pid: pid || 'p-' + Date.now().toString(36), name: st.name.trim(), ing, other: st.other.trim(), confirmed: st.confirmed, hidden: st.hidden, from: st.mode === 'new' ? M.iso(timeOf(st.from)) : null });
      await save(e, 'Saved ' + e.name); closeSheet(); if (!pid) { d = M.derive(Store.events); if (ui.tab === 'log') doseSheet(e.pid); }
    });
    sheet(p ? 'Edit product' : 'Add a product', [h('div', { class: 'col' }, h('label', { class: 'field' }, 'Name on the button', name),
      group('mg in each pill, from the package', ings, other)),
    h('div', { class: 'col' }, group('Strengths checked against the package?', opts([['y', 'Yes'], ['n', 'Not yet']], () => st.confirmed === null ? null : st.confirmed ? 'y' : 'n', k => { st.confirmed = k === 'y'; }, 'row')),
      p ? group('Show the button', opts([['y', 'Show'], ['n', 'Hide']], () => st.hidden ? 'n' : 'y', k => { st.hidden = k === 'n'; }, 'row')) : null,
      used ? group('If you changed the strengths', opts([['always', 'It was always this', 'Past doses are corrected'], ['new', 'I bought something new', 'Past doses stay as they were']], () => st.mode, k => { st.mode = k; from.hidden = k !== 'new'; err.textContent = ''; }, 'stages'), from) : null)],
    [err, btn('Save', 'go', go)], { wide: true });
  }

  // ---------- bedtime check ----------
  function checkSheet(day) {
    d = M.derive(Store.events);
    const old = d.checks[day], key = 'check:' + day, n = now(), late = day !== today();
    const grades = d.episodes.map(e => M.gradeOnDay(e, day, n)).filter(Boolean), logged = grades.length ? M.STAGES[Math.max(...grades.map(M.rank))] : null;
    const pre = logged && logged !== 'tight' ? logged : null;
    const st = loadDraft(key, old) || (old ? { grade: old.grade, tight: old.tight, side: old.side, place: old.place, work: old.work, game: old.game, mood: old.mood == null ? null : old.mood, note: old.note || '', after: clone(old.after) || null } : { grade: pre, tight: null, side: null, place: null, work: null, game: null, mood: null, note: '', after: null });
    if (st.mood === undefined) st.mood = null;
    if (!old && pre && (!st.grade || M.rank(st.grade) < M.rank(pre))) st.grade = pre;
    let line = null; const touch = () => { err.textContent = ''; keepDraft(key, st, old); if (line) line.paint(); }, err = h('p', { class: 'need', role: 'alert' });
    const open = d.open; let settled = !open || (late && M.dayOf(open.onset.at) > day);
    const ask = !settled ? h('div', { class: 'card live span' }, h('h2', { text: 'You had one ' + (open.onset.type === 'episode_reopen' ? 'come back ' : 'start ') + when(M.t(open.onset.at)) + '. What happened?' }),
      h('div', { class: 'stack' }, btn('Still going', '', once(async () => { await save(Store.make('episode_still', { ep: open.id, at: stepTime(open) }), 'Still going. It stays open overnight'); settled = true; ask.remove(); err.textContent = ''; })),
        btn('It ended', '', () => endSheet(open, () => checkSheet(day))), btn('Not sure', '', once(async () => {
          await save(Store.make('episode_end', { ep: open.id, at: stepTime(open), precision: 'unknown' }), 'Ended, time unknown'); settled = true; ask.remove(); err.textContent = ''; })))) : null;
    const prev = M.addDays(day, -1), rough = d.episodes.find(e => !e.open && M.rank(e.max) >= 2 && M.dayOf(e.endedIso) === prev);
    if (rough && !(old && st.after) && (!st.after || st.after.ep !== rough.id)) st.after = { ep: rough.id, signs: null };
    if (!rough && !old) st.after = null;
    const sideBox = group(Q('bedtime.side'), opts(SIDE, () => st.side, k => { st.side = k; touch(); }, 'row')), workBox = group(Q('bedtime.work'), opts(WORK, () => st.work, k => { st.work = k; touch(); }, 'row figs'));
    const anchor = h('p', { class: 'small muted anchor' });
    const paint = () => { sideBox.hidden = !st.tight; workBox.hidden = st.place === 'off'; const a = st.tight == null ? null : [10, 7, 5, 3, 0].find(x => x <= st.tight); anchor.textContent = a == null ? '0 nothing · 3 noticeable · 5 distracting · 7 hard to ignore · 10 worst ever' : st.tight + ': ' + (a === st.tight ? '' : 'a bit more than ') + ANCHOR[a].toLowerCase(); };
    const note = h('textarea', { 'aria-label': 'Anything unusual', placeholder: HELP('bedtime.note'), oninput: e => { st.note = e.target.value; keepDraft(key, st, old); } }); note.value = st.note;
    paint();
    const go = once(async () => {
      const miss = !settled ? 'First say what happened to the one you started.' : !st.grade ? 'Pick your worst headache.' : st.tight == null ? 'Pick your worst tightness.' : st.tight > 0 && !st.side ? 'Pick which side was tight.' : !st.place ? 'Pick where you worked.' : st.place !== 'off' && !st.work ? 'Pick your work sitting.' : !st.game ? 'Pick your evening sitting.' : rough && st.after && st.after.signs === null ? 'Pick how you felt the day after.' : '';
      if (miss) { err.textContent = miss; return; }
      const f = { day, grade: st.grade, tight: st.tight, side: st.tight ? st.side : null, place: st.place, work: st.place === 'off' ? null : st.work, game: st.game, note: st.note.trim(), after: st.after || null };
      if (!old || old.mood !== undefined || st.mood !== null) f.mood = st.mood;       // an older check that never had the question stays that way
      await save(old ? fix(old.id, f) : Store.make('bedtime', Object.assign({ late }, f)), 'Check saved', old ? null : 'Export now', () => exportSheet()); dropDraft(key); closeSheet();
    });
    const grade = group(Q('bedtime.grade'), opts(GRADE, () => st.grade, k => { st.grade = k; touch(); }, 'row'), logged && logged !== 'tight' ? h('p', { class: 'small muted', text: 'You logged a ' + logged + ' one.' }) : null);
    const tight = group(Q('bedtime.tight'), opts([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(x => [x, String(x)]), () => st.tight, k => { st.tight = k; paint(); touch(); }, 'row figs six'), anchor);
    const next = rough ? group(Q('bedtime.after').replace('{worst}', rough.max), opts(AFTER.concat([['none', 'Normal']]), () => st.after.signs === null ? [] : st.after.signs.length ? st.after.signs : ['none'], k => { if (k === 'none') st.after.signs = []; else { if (!st.after.signs) st.after.signs = []; toggleIn(st.after.signs, k); if (!st.after.signs.length) st.after.signs = null; } touch(); }, '', true)) : null;
    const place = group(Q('bedtime.place'), opts(PLACE, () => st.place, k => { st.place = k; paint(); touch(); }, 'row')), game = group(Q('bedtime.game'), opts(GAME, () => st.game, k => { st.game = k; touch(); }, 'row figs')), mood = group(Q('bedtime.mood'), scoreRow(st, 'mood', touch), h('p', { class: 'small muted', text: HELP('bedtime.mood') }));
    line = strip(() => [[grade, !!st.grade], [tight, st.tight != null], sideBox.hidden ? null : [sideBox, !!st.side], next && st.after ? [next, st.after.signs !== null] : null, [place, !!st.place], workBox.hidden ? null : [workBox, !!st.work], [game, !!st.game], [mood, st.mood != null]].filter(Boolean), 'questions answered');
    sheet('Check for ' + new Date(day + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' }), [ask, h('div', { class: 'col' }, grade, tight, sideBox, next),
      h('div', { class: 'col' }, place, workBox, game, mood, group(Q('bedtime.note'), note))],
    [err, btn(old ? 'Save changes' : 'Save', 'go', go), old ? btn('Delete this check', 'warn', () => { dropDraft(key); remove(old.id, 'Check deleted'); }) : late && hasDraft(key) ? btn('Discard what I started', 'warn', () => { dropDraft(key); closeSheet(); }) : null], { wide: true, full: true, strip: line, closeText: old ? 'Cancel' : 'Close', over: dayOver(day), onclose: () => { if (old) dropDraft(key); } });
  }

  // ---------- morning check, weekly check-in and WHO-5 ----------
  const SCORES = [1, 2, 3, 4, 5].map(n => [n, String(n)]);
  const scoreRow = (st, f, touch) => opts(SCORES, () => st[f], k => { st[f] = st[f] === k ? null : k; touch(); }, 'row figs five'); // a second tap takes the answer back
  const niceDay = day => new Date(day + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' });
  const RATED = ['sleep_q', 'wakeups', 'rested', 'sore', 'stress', 'mot'], MNUM = ['bw_kg', 'act_min', 'sleep_h', 'z2_min'], WNUM = ['bw_kg', 'arm_l_cm', 'chest_cm', 'waist_cm', 'thigh_l_cm'];
  // Times woken up: 0 to 5, where 0 means slept through and 5 means 5 or more. Only null (or no field, in older checks) means not answered.
  const WAKES = [0, 1, 2, 3, 4, 5].map(n => [n, n === 5 ? '5+' : String(n), n === 0 ? 'Slept through' : null]);
  const wokeText = n => n == null ? 'wake-ups not answered' : n === 0 ? 'slept through' : n === 1 ? 'woken up once' : 'woken up ' + (n === 5 ? '5+' : n) + ' times';
  function wakeRow(st, touch, old) {
    const now_ = h('p', { class: 'small', role: 'status' }), paint = () => { now_.textContent = !old ? '' : st.wakeups == null ? 'Not answered' : 'Answer: ' + wokeText(st.wakeups); now_.hidden = !old; };
    paint(); return [h('p', { class: 'small muted', text: HELP('morning.wakeups') }), opts(WAKES, () => st.wakeups, k => { st.wakeups = st.wakeups === k ? null : k; paint(); touch(); }, 'row figs wakes'), now_];
  }
  // A number box keeps what was typed until Save, so a slip can be pointed out instead of dropped.
  const numBox = (st, type, f, touch) => { const inp = h('input', { type: 'text', inputmode: WellQ.by[type + '.' + f].scale.unit === 'min' ? 'numeric' : 'decimal', maxlength: '7', value: st[f] == null ? '' : String(st[f]), oninput: e => { st[f] = e.target.value; touch(); } }); return h('label', { class: 'field' }, h('span', null, lab(Q(type + '.' + f))), inp); };
  const textBox = (st, type, touch) => h('label', { class: 'field' }, Q(type + '.note'), h('input', { type: 'text', maxlength: '500', value: st.note || '', placeholder: HELP(type + '.note'), oninput: e => { st.note = e.target.value; touch(); } }));
  function readNums(st, type, list, out) {
    for (const f of list) {
      const t = String(st[f] == null ? '' : st[f]).trim().replace(',', '.'); if (!t) { out[f] = null; continue; }
      const { min, max, unit } = WellQ.by[type + '.' + f].scale, v = /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
      if (!(v >= min && v <= max)) return 'Check “' + Q(type + '.' + f) + '”: a number from ' + min + ' to ' + max + ' ' + unit + '.';
      out[f] = v;
    }
    return '';
  }
  // Shared by the morning check and the weekly check-in: any part may stay empty, and it can be reopened and added to.
  function formFor(o) {
    const st = loadDraft(o.key, o.old) || Object.fromEntries(o.fields.map(f => [f, o.old && o.old[f] != null ? o.old[f] : null])), err = h('p', { class: 'need', role: 'alert' });
    let line = null; const marks = [], touch = () => { err.textContent = ''; keepDraft(o.key, st, o.old); if (line) line.paint(); };
    const go = once(async () => {
      const out = Object.assign({}, o.base); for (const f of o.scores) out[f] = st[f] == null ? null : st[f];
      const bad = readNums(st, o.type, o.nums, out); if (bad) { err.textContent = bad; return; }
      out.note = (st.note || '').trim() || null;
      if (!o.old && !o.filled && o.fields.every(f => out[f] === null)) { err.textContent = 'Nothing is filled in yet.'; return; }
      await save(o.old ? fix(o.old.id, out) : Store.make(o.type, Object.assign({ late: o.late }, out)), 'Saved'); dropDraft(o.key); closeSheet();
    });
    const body = o.body(st, touch, marks); line = strip(() => marks.map(([el, ok]) => [el, ok()]), o.count);
    sheet(o.title, body, [err, btn(o.old ? 'Save changes' : 'Save', 'go', go), o.old ? btn('Delete this ' + o.noun, 'warn', () => { dropDraft(o.key); remove(o.old.id, 'Deleted'); }) : o.late && hasDraft(o.key) ? btn('Discard what I started', 'warn', () => { dropDraft(o.key); closeSheet(); }) : null], { wide: true, full: true, strip: line, closeText: o.old ? 'Cancel' : 'Close', over: o.over, onclose: () => { if (o.old) dropDraft(o.key); } });
  }
  function morningSheet(day) {
    d = M.derive(Store.events);
    formFor({ type: 'morning', noun: 'check', key: 'morning:' + day, old: d.mornings[day], base: { day }, late: day !== today(), over: dayOver(day), title: 'Morning check, ' + niceDay(day), fields: ['wakeups', 'bw_kg'].concat(M.DAILY), scores: RATED, nums: MNUM, count: 'questions answered',
      body: (st, touch, marks) => [h('div', { class: 'col' }, h('p', { class: 'small muted', text: WellQ.by['morning.sleep_q'].heading }), RATED.map(f => { const el = f === 'wakeups' ? group(Q('morning.' + f), wakeRow(st, touch, !!d.mornings[day])) : withClass(group(Q('morning.' + f), scoreRow(st, f, touch)), 'beside'); marks.push([el, () => st[f] != null]); return el; })),
        h('div', { class: 'col later' }, h('p', { class: 'small muted', text: 'These can wait. Come back any time today.' }), MNUM.map(f => numBox(st, 'morning', f, touch)), textBox(st, 'morning', touch))] });
  }
  function weeklySheet(week) {
    d = M.derive(Store.events); const old = d.weeks[week], sunday = M.addDays(week, 6), n = M.weighIns(d, week).length, mean = n && !(old && old.bw_kg != null) ? M.weekWeight(d, week) : null;
    formFor({ type: 'weekly', noun: 'check-in', key: 'weekly:' + week, old, base: { week, day: old ? old.day : today() < sunday ? today() : sunday }, late: today() > sunday, over: (open => () => open && M.monday(today()) !== week)(M.monday(today()) === week), title: 'Weekly check-in, week of ' + new Date(week + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }), fields: M.WEEKLY, scores: [], nums: WNUM, filled: mean != null, count: 'measurements filled in',
      body: (st, touch, marks) => [h('div', { class: 'col' }, h('p', { class: 'small muted', text: WellQ.by['weekly.bw_kg'].heading }), WNUM.map(f => { if (f === 'bw_kg' && mean != null) st.bw_kg = null;      // what is shown is what counts, not a number typed before the mornings had one
        if (f === 'bw_kg' && mean != null) { const t = h('p', null, 'Bodyweight: ', h('b', { class: 'fig', text: mean.toFixed(1) + ' kg' }), h('span', { class: 'small muted', text: n === 1 ? ', from one morning this week' : ', the average of ' + n + ' mornings this week' })); marks.push([t, () => true]); return t; } const el = numBox(st, 'weekly', f, touch); marks.push([el, () => st[f] != null && String(st[f]).trim() !== '']); return el; })),
        h('div', { class: 'col' }, textBox(st, 'weekly', touch), h('details', { class: 'how' }, h('summary', { text: 'How to measure' }), HOW.map(x => { const i = x.indexOf(': '); return h('p', { class: 'small' }, i > 0 && i < 8 ? h('b', { text: x.slice(0, i + 1) }) : null, i > 0 && i < 8 ? x.slice(i + 1) : x); })))] });
  }
  const monthName = m => new Date(m + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  function whoSheet(month) {
    d = M.derive(Store.events);
    const old = d.who5[month], key = 'who5:' + month, st = loadDraft(key, old) || { a: old && !old.skipped ? clone(old.a) : [null, null, null, null, null] }, err = h('p', { class: 'need', role: 'alert' }), foot = h('div', { class: 'stack' });
    let line = null; const touch = () => { err.textContent = ''; short.hidden = true; keepDraft(key, st, old); if (line) line.paint(); };
    const store = async () => { const f = { month, day: old && !old.skipped ? old.day : today(), a: st.a, skipped: false }; await save(old ? fix(old.id, f) : Store.make('who5', f)); dropDraft(key); whoResult(M.whoScore(f)); };
    const go = once(async () => { const n = st.a.filter(x => x === null).length; if (n === 5) { err.textContent = 'Nothing is filled in yet.'; return; } if (n) { err.textContent = (n === 1 ? '1 statement isn’t' : n + ' statements aren’t') + ' answered. There’s no score without all five.'; short.hidden = false; return; } await store(); });
    const short = btn('Save without a score', '', once(store)); short.hidden = true;
    foot.append(err, btn(old ? 'Save changes' : 'Save', 'go', go), short); if (old) foot.append(btn('Delete these answers', 'warn', () => { dropDraft(key); remove(old.id, 'Deleted'); }));
    const parts = [0, 1, 2, 3, 4].map(i => group(Q('who5.' + (i + 1)), opts(WHO.map(([v, t]) => [v, t, String(v)]), () => st.a[i], k => { st.a[i] = st.a[i] === k ? null : k; touch(); }, 'who')));
    line = strip(() => parts.map((el, i) => [el, st.a[i] !== null]), 'statements answered');
    sheet('WHO-5, ' + monthName(month), [h('div', { class: 'col' }, h('p', { text: WellQ.by['who5.1'].heading }), parts,
      h('p', { class: 'small muted', text: 'World Health Organization. The World Health Organization-Five Well-Being Index (WHO-5). Geneva: World Health Organization; 2024. License: CC BY-NC-SA 3.0 IGO. WHO doesn’t endorse this app.' }))], foot, { full: true, strip: line, closeText: old ? 'Cancel' : 'Later', onclose: () => { if (old) dropDraft(key); } });
  }
  function whoResult(n) {
    if (n === null) { closeSheet(); return; }
    guard();                                              // Done sits where Save was: a double tap must not close the score unread
    sheet('Your score: ' + n + ' of 100', [h('div', { class: 'col' }, h('p', { text: 'Higher means better well-being.' }), n < 50 ? h('p', { text: 'A score below 50 suggests the past two weeks have been hard on you. It’s worth talking to a doctor or another professional you trust. It isn’t a diagnosis.' }) : null)], btn('Done', 'go', () => closeSheet()), { closeText: 'Close' });
  }
  const skipWho = once(async month => { const e = Store.make('who5', { month, day: today(), a: null, skipped: true }); await save(e, 'Skipped until next month', 'Undo', () => save(drop(e.id))); });

  // ---------- home ----------
  function homeEpisode() {
    const ep = d.open;
    if (!ep) return h('div', { class: 'card' }, btn('Something’s starting', 'go big', () => begin('tight')),
      h('div', { class: 'two' }, btn('Already bad', '', () => begin('moderate')), btn('Woke up with it', '', () => begin('mild', { woke: true }))));
    const quiet = now() - ep.lastActivity > 18 * HOUR, on = ep.onset, from = M.t(on.at), back = on.type === 'episode_reopen';
    return h('div', { class: 'card live' }, h('div', { class: 'since' }, h('h2', { text: (on.woke ? 'Woke up with it, noted ' : back ? 'Came back ' : 'Started ') + when(from) }), h('p', { class: 'muted small' }, h('span', { class: 'fig', text: span(now() - from) }), ' so far' + (back ? '. First started ' + when(ep.start) : ''))),
      M.t(ep.line[ep.line.length - 1].at) > now() + 3e5 ? h('p', { class: 'note', text: 'Its last step is in the future, so the phone’s clock was probably wrong. Fix the time below or in History.' }) : null,
      quiet ? h('div', { class: 'note' }, h('p', { text: 'Nothing logged for ' + span(now() - ep.lastActivity) + '. Is it still going?' }), h('div', { class: 'opts' }, h('button', { type: 'button', class: 'link', text: 'Still going', onclick: () => save(Store.make('episode_still', { ep: ep.id, at: stepTime(ep) }), 'Noted') }), h('button', { type: 'button', class: 'link', text: 'It ended', onclick: () => endSheet(ep) }))) : null,
      group(Q('episode.stage'), opts(M.STAGES.map(s => [s, STAGE[s][0], STAGE[s][1]]), () => ep.stage, k => setStage(ep, k), 'stages')),
      ep.stage === 'severe' ? h('p', { class: 'note', text: 'Get urgent care for a sudden worst-ever headache, or one with fever and a stiff neck, weakness, confusion, trouble speaking or vision loss.' }) : null,
      group('Side', opts(SIDE, () => on.side || null, k => save(fix(on.id, { side: k })), 'row')),
      h('div', { class: 'opts' }, h('button', { type: 'button', class: 'link', text: back ? 'Came back earlier?' : 'Started earlier?', onclick: () => startSheet(ep) }), h('button', { type: 'button', class: 'link', text: on.woke ? 'I didn’t wake up with it' : 'I woke up with it', onclick: () => save(fix(on.id, { woke: !on.woke })) })),
      btn(M.rank(ep.maxSince) ? 'It’s over' : 'It went away', 'go', () => endNow(ep), M.rank(ep.maxSince) ? null : back ? 'Didn’t become a headache again' : 'Never became a headache'));
  }
  function homeForms() {
    return d.episodes.filter(e => e.needsForm).reverse().slice(0, 3).map(ep => h('div', { class: 'card' }, h('div', null, h('h2', { text: 'Follow up on ' + when(ep.start) }), h('p', { class: 'muted small', text: STAGE[ep.max][0] + ', ' + (ep.want === 'full' ? 'about 45 seconds' : 'about 10 seconds') })),
      h('div', { class: 'two' }, btn('Fill in', 'go', () => formSheet(ep)), btn('Skip', '', () => skipForm(ep)))));
  }
  function homeMeds() {
    const last28 = M.doseDays(d, today(), 28);
    const list = [...d.products.values()].filter(p => !p.now.hidden), last = d.doses.filter(x => M.t(x.at) <= now()).pop(), sum = Object.entries(M.last24(d, now())), more = Object.entries(otherPills());
    const recent = d.doses.filter(x => Math.abs(now() - M.t(x.logged)) < 2 * HOUR), notice = [...new Set(recent.flatMap(doseNotice))];
    const row = (name, amount) => h('p', { class: 'sum' }, h('span', { text: name }), ' ', h('span', { class: 'fig', text: amount }));
    return [h('div', { class: 'card' }, h('h2', { text: 'Took something' }), list.length ? h('div', { class: 'two' }, list.map(p => btn(p.now.name, 'go med', () => doseSheet(p.pid)))) : null, btn('Other', '', () => productSheet()),
      last ? h('p', { class: 'small', text: 'Last: ' + doseText(last) + ', ' + when(M.t(last.at)) }) : null,
      notice.map(x => h('p', { class: 'note', text: x }))),
      h('div', { class: 'card' }, h('h2', { text: 'Logged in the past 24 hours' }), sum.length || more.length ? sum.map(([k, v]) => row(ingName(k), mg(v))).concat(more.map(([k, n]) => row(k, pills(n) + (n > 1 ? ' pills' : ' pill')))) : h('p', { class: 'muted', text: 'Nothing' })),
      h('div', { class: 'card' }, h('h2', { text: 'Painkiller days in the last 28' }), h('p', null, h('span', { class: 'fig', text: String(last28.days) }), (last28.days === 1 ? ' day' : ' days') + (last28.from ? ', counted since ' + niceDay(last28.from) : '')), h('p', { class: 'small muted', text: 'Days with any medicine logged here, relaxers included. Counted like the PC report, which looks at 30 days.' }))];
  }
  // Nothing is asked about days before the app was there.
  const since = key => Store.events.reduce((a, e) => e.type === 'question' && e.key === key && e.from < a ? e.from : a, '9999');
  const link = (text, fn) => h('button', { type: 'button', class: 'link', text, onclick: fn });
  const open = page => { guard(350); go(page); const t = root.querySelector('h1'); if (t) t.focus({ preventScroll: true }); };             // a double tap must not reach what appears underneath, such as “It’s over”
  const go = page => { if (page !== 'food') food.enter(); ui.page = page; render(); window.scrollTo(0, 0); };
  // The large buttons of the Today screen. state: 'due' (highlighted), 'done' (ticked), 'live' (something is running) or ''.
  const tile = (title, state, lines, go, small) => { const fn = title === 'Food' ? go : () => toast('This is the test version. Use your normal Wellness for that'); return h('button', { type: 'button', class: ['tile', state, small ? 'small-tile' : ''].filter(Boolean).join(' '), onclick: fn },
    h('span', { class: 'tile-title' }, state === 'done' ? h('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' }) : null, title), lines.filter(Boolean).map(x => h('span', { class: 'tile-line', text: x }))); };

  // The training tracker's own note about the week that is open there. Only the tracker writes it. Anything unexpected in it only hides the details.
  function trainingNote() {
    try {
      const x = JSON.parse(localStorage.getItem('trk_home_v1')); if (!x || x.v !== 1) return null;
      if (x.week === null) return { lines: ['No plan is loaded'] };
      const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && M.addDays(v, 0) === v, short = v => new Date(v + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
      if (!Number.isInteger(x.week) || !isDay(x.start)) return null;
      const k = today(), end = M.addDays(x.start, 6), made = typeof x.made === 'string' && isDay(x.made.slice(0, 10)) ? 'Plan made ' + short(x.made.slice(0, 10)) : '', span7 = short(x.start) + ' to ' + short(end);
      if (k < x.start) return { lines: ['Week ' + x.week + ' hasn’t started: ' + span7, made] };
      if (k > end) return { lines: ['Week ' + x.week + ' is over (' + span7 + ')', 'Load the new plan in Training'] };
      const s = x.days && typeof x.days === 'object' ? x.days[k] : null, day = s && typeof s === 'object' && typeof s.title === 'string' ? s : null;
      const state = !day ? '' : day.running === true ? 'running now' : ['Done', 'Partial', 'Skipped'].includes(day.status) ? day.status.toLowerCase() : day.logged === true ? 'started' : '';
      return { done: !!day && day.status === 'Done' && day.running !== true, unsaved: Object.keys(x.days || {}).filter(q => isDay(q) && q <= k && x.days[q] && x.days[q].logged === true && x.days[q].saved === false).sort(),
        lines: ['Week ' + x.week + ', ' + span7, day ? 'Today: ' + day.title.slice(0, 80) + (state && state !== 'done' ? ', ' + state : '') : x.days && typeof x.days === 'object' ? 'No session today' : '', made] };
    } catch (e) { return null; }
  }

  function homeChecks(note) {
    const k = today(), y = M.addDays(k, -1), first = Store.events.filter(e => e.type !== 'product' && e.type !== 'question').reduce((a, e) => Math.min(a, e.ms), Infinity), hour = new Date().getHours(), evening = hour >= 18 || hour < 4, draft = hasDraft;
    // Morning
    const m = d.mornings[k], gaps = m ? RATED.filter(f => m[f] == null).map(f => Q('morning.' + f).replace(/ \(.*/, '').toLowerCase()) : [], begun = draft('morning:' + k), asks = k >= WellQ.START;
    // In the morning the bedtime button is for last night's check if that was missed; tonight's can wait.
    const missed = !d.checks[y] && isFinite(first) && M.dayOf(M.iso(first)) <= y, lastNight = missed && !d.checks[k] && hour >= 4 && hour < 12, c = d.checks[k], started = draft('check:' + (lastNight ? y : k));
    const due = evening ? (!c ? 'bed' : asks && !m ? 'morning' : '') : asks && !m ? 'morning' : lastNight ? 'bed' : '';
    const tiles = {
      morning: !asks ? h('p', { class: 'small muted', text: 'Morning checks start here on ' + niceDay(WellQ.START) + '. Until then, answer them in your old Training icon.' })
        : tile('Morning check', m ? 'done' : due === 'morning' ? 'due' : '', m ? ['Done, tap to change', gaps.length ? 'Not answered: ' + gaps.join(', ') : ''] : [begun ? 'Started, not saved yet' : 'About 20 seconds'], () => morningSheet(k)),
      bed: lastNight ? tile('Last night’s bedtime check', due === 'bed' ? 'due' : '', [started ? 'Started, not saved yet' : 'Missed. Tap to fill it in'], () => checkSheet(y))
        : tile('Bedtime check', c ? 'done' : due === 'bed' ? 'due' : '', [c ? 'Done, tap to change' : started ? 'Started, not saved yet' : evening ? 'About 15 seconds' : 'Best done around 10 pm'], () => checkSheet(k)),
      training: one ? tile('Training', note && note.done ? 'done' : '', note ? (note.done ? ['Done, tap to change'] : []).concat(note.lines) : ['Open your training log'], byHand) : null
    };
    const order = due === 'bed' ? ['bed', 'morning', 'training'] : ['morning', 'bed', 'training'];
    // Saturday and Sunday, and Monday for a week that was missed. Gone once it is done; History can still change it.
    const w = M.monday(k), dow = new Date(k + 'T12:00:00Z').getUTCDay(), was = M.addDays(w, -7), week = dow === 6 || dow === 0 ? w : dow === 1 && !d.weeks[was] && since('weekly.bw_kg') <= M.addDays(was, 6) ? was : null;
    const weekly = !week || week < WellQ.WEEK_START || d.weeks[week] ? null : btn(draft('weekly:' + week) ? 'Finish the weekly check-in' : week === w ? 'Weekly check-in' : 'Last week’s check-in', 'panelbtn', () => weeklySheet(week), draft('weekly:' + week) ? 'Started, not saved yet' : 'Weight and tape');
    const month = M.whoMonth(k), who = !d.who5[month] && since('who5.1').slice(0, 7) <= month ? h('div', { class: 'month' }, btn('Monthly WHO-5', 'listbtn', () => whoSheet(month), 'Five statements about the last two weeks'), link('Skip this month', () => skipWho(month))) : null;
    // Missed yesterday, and anything filled in but never saved, for whatever day.
    const left = Object.keys(Store.meta).map(x => /^draft:(morning|check|weekly):(\d{4}-\d\d-\d\d)$/.exec(x)).filter(Boolean).map(([, t, x]) => {
      const e = { morning: d.mornings, check: d.checks, weekly: d.weeks }[t][x]; let of; try { of = JSON.parse(Store.meta[draftKey(t + ':' + x)]).of; } catch (err) { return null; }
      if (of !== basis(e) || (!e && (x === k && (t !== 'check' || !lastNight) || (t === 'check' && x === y && lastNight) || (t === 'weekly' && x === week)))) return null; // out of date, or its own button already says so
      return link('Not saved yet: ' + { morning: 'morning check, ', check: 'bedtime check, ', weekly: 'check-in, week of ' }[t] + dayName(x), () => ({ morning: morningSheet, check: checkSheet, weekly: weeklySheet })[t](x)); }).filter(Boolean);
    if (missed && !lastNight && !draft('check:' + y)) left.unshift(link('Missed: yesterday’s bedtime check', () => checkSheet(y)));
    if (!d.mornings[y] && y >= WellQ.START && since('morning.sleep_q') <= y && !draft('morning:' + y)) left.unshift(link('Missed: yesterday’s morning check', () => morningSheet(y)));
    return { main: order.map(x => tiles[x]).flatMap((t, i) => i ? [t] : [t, food.tile()]), left: left.length ? h('div', { class: 'left' }, left) : null, extra: [weekly, who] };
  }
  function homeTiles() {
    const ep = d.open, wait = d.episodes.filter(e => e.needsForm).length, recent = d.doses.filter(x => Math.abs(now() - M.t(x.logged)) < 2 * HOUR), last = d.doses.filter(x => M.t(x.at) <= now()).pop();
    const quiet = ep && now() - ep.lastActivity > 18 * HOUR, warn = recent.flatMap(doseNotice).length;
    return h('div', { class: 'two' },
      tile('Headache', ep || wait ? 'live' : '', [ep ? STAGE[ep.stage][0] + ', since ' + when(M.t(ep.onset.at)) : wait ? '' : 'None running', quiet ? 'Is it still going?' : '', ep && ep.stage === 'severe' ? 'Tap for when to get urgent care' : '', wait ? (wait === 1 ? 'Follow-up waiting' : wait + ' follow-ups waiting') : ''], () => open('headache'), true),
      tile('Medicine', warn ? 'live' : '', [last && now() - M.t(last.at) < DAY ? 'Last: ' + doseText(last) + ', ' + when(M.t(last.at)) : 'None in the past 24 hours', warn ? 'There’s a note to read' : ''], () => open('medicine'), true));
  }
  function backupLine(note) {
    const dayOf_ = x => x === today() ? 'today' : new Date(x + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long' });
    const due = (S, at) => S.count > 20 && (!at || now() - at > 8 * DAY), eaten = FoodStore.loaded && FoodStore.count > 0, wl = Store.meta.lastExport, fl = FoodStore.meta.lastExport, all = several();
    const last = eaten ? (wl && fl ? Math.min(wl, fl) : null) : wl, old = due(Store, wl) || (eaten && due(FoodStore, fl)), work = note && note.unsaved || [], never = eaten && (wl || fl) ? (wl ? 'Food' : 'Wellness') + ' isn’t saved yet' : all ? 'Nothing saved yet' : 'Wellness: nothing exported yet';
    return h('div', { class: old || work.length ? 'backup note' : 'backup', 'data-old': old ? '1' : null }, h('p', { class: 'small', text: (last ? (all ? 'Last save: ' : 'Last Wellness export: ') + when(last) + (old ? ', ' + span(now() - last) + ' ago' : '') : never) + (old ? '. ' + (all ? 'Save' : 'Export') + ' it so your PC has a copy' : '') + (work.length > 1 ? '. The workouts of ' + work.map(dayOf_).join(' and ') + ' aren’t saved' : work.length ? '. ' + (work[0] === today() ? 'Today' : dayOf_(work[0])) + '’s workout isn’t saved' : '') }), link(all ? 'Save all' : 'Export Wellness', () => exportSheet()));
  }
  // New food targets that came with the plan file (the tracker puts them here). They only count once they are looked at and saved.
  const SENT = 'food_in_v1';
  function offered() {
    let raw = null; try { raw = localStorage.getItem(SENT); } catch (e) { /* storage is off */ } if (!raw || !one || !FoodStore.loaded) return null;
    const gone = () => { try { localStorage.removeItem(SENT); } catch (e) { /* asked again next time */ } render(); };
    return food.offer(raw, gone);
  }
  function home() {
    if (ui.page === 'food') return food.page();
    if (ui.page === 'headache') return h('div', { class: 'cols' }, h('div', { class: 'col' }, homeEpisode(), homeForms()), h('div', { class: 'col' }, btn('Medicine ›', 'listbtn', () => open('medicine'))));
    if (ui.page === 'medicine') { const [first, ...rest] = homeMeds(); return h('div', { class: 'cols' }, h('div', { class: 'col' }, first), h('div', { class: 'col' }, rest)); }
    const note = one ? trainingNote() : null, x = homeChecks(note);
    const line = backupLine(note), late = line.dataset.old === '1'; // an overdue export goes to the top, where it can't be missed
    return h('div', { class: 'cols' }, h('div', { class: 'col' }, late ? line : null, offered(), food.ask(), x.main, x.left), h('div', { class: 'col' }, homeTiles(), x.extra, late ? null : line));
  }

  // ---------- food ----------
  const food = window.FoodUI({ h, btn, link, sheet, closeSheet, toast, opts, group, once, tile, today, clock, ui, open: p => open(p), go: p => go(p), render: () => render() });

  // ---------- history ----------
  const epLine = ep => (ep.woke ? 'Woke up with it, ' : '') + clock(ep.start) + ' to ' + (ep.open ? 'now' : ep.precision === 'unknown' ? 'end unknown' : (ep.precision === 'estimate' ? 'about ' : '') + (calDay(ep.start) === calDay(ep.end) ? clock(ep.end) : when(ep.end)));
  function history() {
    const days = {}, put = (day, at, el) => { (days[day] = days[day] || []).push([at, el]); };
    for (const ep of d.episodes) put(M.dayOf(ep.startIso), ep.start, h('button', { type: 'button', class: 'rowbtn', onclick: () => episodeSheet(ep.id) }, h('span', null, h('span', { class: 'tag ' + ep.max, text: STAGE[ep.max][0] }), ep.side ? ' · ' + label(SIDE, ep.side) : ''), h('span', { class: 'small muted', text: epLine(ep) })));
    for (const x of d.doses) put(M.dayOf(x.at), M.t(x.at), h('button', { type: 'button', class: 'rowbtn', onclick: () => doseSheet(x.pid, x) }, doseText(x), h('span', { class: 'small muted', text: clock(M.t(x.at)) + ' · ' + label(REASON, x.reason) + (d.relief[x.id] ? ' · relief: ' + label(RELIEF, d.relief[x.id]).toLowerCase() : '') })));
    for (const c of Object.values(d.checks)) put(c.day, Infinity, h('button', { type: 'button', class: 'rowbtn', onclick: () => checkSheet(c.day) }, 'Bedtime check' + (c.late ? ' (late)' : ''), h('span', { class: 'small muted', text: 'Headache ' + c.grade + ' · tightness ' + c.tight + (c.side ? ' ' + c.side : '') + (c.work ? ' · work ' + c.work + ' h' : ' · not working') + ' · evening ' + c.game + ' h' + (c.mood ? ' · mood ' + c.mood : '') + (c.note ? ' · ' + c.note : '') })));
    const short = (e, list) => list.filter(([f]) => e[f] != null).map(([f, t]) => t + ' ' + e[f]).join(' · ');
    for (const m of Object.values(d.mornings)) put(m.day, -Infinity, h('button', { type: 'button', class: 'rowbtn', onclick: () => morningSheet(m.day) }, 'Morning check' + (m.late ? ' (late)' : ''), h('span', { class: 'small muted', text: [short(m, [['sleep_q', 'sleep']]), wokeText(m.wakeups), short(m, [['rested', 'rested'], ['sore', 'soreness'], ['stress', 'stress'], ['mot', 'motivation'], ['bw_kg', 'weight'], ['act_min', 'walk'], ['sleep_h', 'hours slept'], ['z2_min', 'Zone 2'], ['note', '']])].filter(Boolean).join(' · ') })));
    for (const w of Object.values(d.weeks)) put(w.day, 1e15, h('button', { type: 'button', class: 'rowbtn', onclick: () => weeklySheet(w.week) }, 'Weekly check-in' + (w.late ? ' (late)' : ''), h('span', { class: 'small muted', text: short(w, [['bw_kg', 'kg'], ['arm_l_cm', 'arm'], ['chest_cm', 'chest'], ['waist_cm', 'waist'], ['thigh_l_cm', 'thigh'], ['note', '']]) || 'Nothing filled in' })));
    for (const w of Object.values(d.who5)) { const n = M.whoScore(w); put(w.day, 2e15, h('button', { type: 'button', class: 'rowbtn', onclick: () => whoSheet(w.month) }, 'WHO-5, ' + monthName(w.month), h('span', { class: 'small muted', text: w.skipped ? 'Skipped' : n === null ? 'No score, an answer is missing' : 'Score ' + n + ' of 100' }))); }
    for (const m of d.markers) put(m.day, -1, h('button', { type: 'button', class: 'rowbtn', onclick: () => markerSheet(m) }, 'Change: ' + m.text, h('span', { class: 'small muted', text: m.kind === 'treatment' ? 'Treatment' : 'Setup or habit' })));
    if (ui.deleted) for (const e of d.all.filter(x => x._deleted && ['episode_start', 'episode_stage', 'episode_reopen', 'episode_end', 'dose', 'bedtime', 'marker', 'morning', 'weekly', 'who5'].includes(x.type))) put(e.day || M.dayOf(e.at), e.at ? M.t(e.at) : 0, h('button', { type: 'button', class: 'rowbtn gone', onclick: () => bringBack(e) }, e.type === 'episode_start' ? 'Headache, ' + clock(M.t(e.at)) : e.type === 'dose' ? doseText(e) + ', ' + clock(M.t(e.at)) : e.type === 'bedtime' ? 'Bedtime check, headache ' + e.grade : e.type === 'marker' ? 'Change: ' + e.text : e.type === 'morning' ? 'Morning check' : e.type === 'weekly' ? 'Weekly check-in' : e.type === 'who5' ? 'WHO-5, ' + monthName(e.month) : 'Step in a headache: ' + (e.type === 'episode_end' ? 'ended' : STAGE[e.stage][0].toLowerCase()) + ', ' + clock(M.t(e.at)), h('span', { class: 'small', text: 'Deleted. Tap to restore' })));
    const keys = Object.keys(days).sort().reverse(), shown = keys.slice(0, ui.days);
    return h('div', { class: 'stack' }, h('div', { class: 'two' }, btn('Add a past headache', '', () => pastSheet()), btn(ui.deleted ? 'Hide deleted' : 'Show deleted', '', () => { ui.deleted = !ui.deleted; render(); })),
      shown.length ? shown.map(k => h('div', { class: 'day' }, h('div', { class: 'dayhead' }, h('h2', { text: dayName(k, true) }), h('span', { class: 'small muted', text: d.checks[k] ? '' : 'No check' })), days[k].sort((a, b) => a[0] - b[0]).map(x => x[1]))) : h('p', { class: 'muted', text: 'Nothing logged yet.' }),
      keys.length > shown.length ? btn('Show older', '', () => { ui.days += 30; render(); }) : null);
  }

  function bringBack(e) {
    if (e.type === 'bedtime' && d.checks[e.day]) { toast('That day has a newer check. Delete it first.'); return; }
    if ((e.type === 'morning' && d.mornings[e.day]) || (e.type === 'weekly' && d.weeks[e.week]) || (e.type === 'who5' && d.who5[e.month])) { toast('There’s a newer one. Delete it first.'); return; }
    const c = drop(e.id, false), bad = e.type.startsWith('episode') ? (e.ep && !d.episodes.some(x => x.id === e.ep) ? 'Restore the headache it belongs to first.' : problem([c], e.ep || e.id)) : ''; if (bad) { toast(bad); return; }
    save(c, 'Restored');
  }
  function episodeSheet(id) {
    d = M.derive(Store.events); const ep = d.episodes.find(x => x.id === id); if (!ep) return;
    const kind = e => e.type === 'episode_start' ? 'Started, ' + STAGE[e.stage][0].toLowerCase() : e.type === 'episode_reopen' ? 'Came back, ' + STAGE[e.stage][0].toLowerCase() : e.type === 'episode_end' ? 'Ended' + (e.precision === 'unknown' ? ', time unknown' : '') : 'Changed to ' + STAGE[e.stage][0].toLowerCase();
    const s = ep.symptoms, words = s ? [s.worst ? 'Worst pain ' + s.worst : null, (s.core.length ? s.core.map(k => label(CORE, k)) : ['None of the main four']).join(', ')].concat(FULL.map(([g, , l]) => s.groups && s.groups[g] && s.groups[g].length ? s.groups[g].map(k => label(l, k)).join(', ') : null), s.note || null).filter(Boolean) : null;
    sheet('Headache, ' + when(ep.start), [h('div', { class: 'col' }, group('What happened (tap to fix)', h('div', { class: 'day' }, ep.line.map(e => h('button', { type: 'button', class: 'rowbtn', onclick: () => lineSheet(ep, e) }, kind(e), h('span', { class: 'small muted', text: when(M.t(e.at)) + (e.woke ? ' · woke up with it' : '') + (e.side ? ' · ' + label(SIDE, e.side) : '') }))))), h('p', { class: 'small muted', text: 'Side, waking and splitting are inside each start.' })),
    h('div', { class: 'col' }, group('Medicine', ep.doses.length ? ep.doses.map(x => h('p', { class: 'small', text: doseText(x) + ', ' + when(M.t(x.at)) + (d.relief[x.id] ? ', relief: ' + label(RELIEF, d.relief[x.id]).toLowerCase() : '') })) : h('p', { class: 'small muted', text: 'None logged during it' })),
      M.rank(ep.max) ? group('Follow-up', words ? words.map(w => h('p', { class: 'small', text: w })) : h('p', { class: 'small muted', text: ep.skipped ? 'Skipped' : 'Not filled in' }), ep.open ? null : btn(words ? 'Edit follow-up' : 'Fill in follow-up', '', () => formSheet(ep))) : null)],
    [ep.open || d.open ? null : btn('It isn’t over yet', '', once(async () => { const c = drop(ep.endId), bad = problem([c], ep.id); if (bad) { toast(bad); return; } await save(c, 'Open again'); ui.tab = 'log'; ui.page = 'headache'; closeSheet(); })), btn('Delete this headache', 'warn', () => remove(ep.id, 'Headache deleted'))], { wide: true, closeText: 'Close' });
  }
  function lineSheet(ep, e) {
    const back = () => episodeSheet(ep.id), onset = e.type !== 'episode_stage';
    if (e.type === 'episode_end') { endSheet(ep, back, e); return; }
    const st = { at: M.t(e.at), stage: e.stage, side: e.side || null, woke: !!e.woke }, prev = ep.line[ep.line.findIndex(x => x.id === e.id) - 1], err = h('p', { class: 'need', role: 'alert' });
    const apply = async (c, msg, undo) => { const bad = problem([c], ep.id); if (bad) { err.textContent = bad; return; } await save(c, msg, undo ? 'Undo' : null, undo); closeSheet(true); back(); };
    sheet('Fix this step', [timePick(st, 'at'), group('How bad', opts(M.STAGES.map(s => [s, STAGE[s][0], STAGE[s][1]]), () => st.stage, k => { st.stage = k; }, 'stages')),
      onset ? group('Side', opts(SIDE, () => st.side, k => { st.side = k; }, 'row')) : null, onset ? group('Woke up with it', opts([['y', 'Yes'], ['n', 'No']], () => st.woke ? 'y' : 'n', k => { st.woke = k === 'y'; }, 'row')) : null, err],
    [btn('Save', 'go', once(async () => { if (st.at == null) { err.textContent = 'Pick a date and time.'; return; } await apply(fix(e.id, Object.assign({ at: st.changed ? M.iso(prev ? after(st.at, M.t(prev.at)) : st.at) : e.at, stage: st.stage }, onset ? { side: st.side, woke: st.woke } : {})), 'Changed'); })),
      e.type === 'episode_reopen' ? btn('Make this a separate headache', '', () => split(ep.id, e.id)) : null,
      e.type === 'episode_start' ? null : btn('Remove this step', 'warn', once(() => apply(drop(e.id), 'Removed', () => { const c = drop(e.id, false), bad = problem([c], ep.id); if (bad) toast(bad); else { closeSheet(); save(c, 'Put back'); } })))], { onclose: back });
  }
  function pastSheet() {
    const st = { from: null, stage: 'mild', side: null }, en = { to: null, unsure: false }, err = h('p', { class: 'need', role: 'alert' });
    const endBox = group('Ended', timePick(en, 'to')), go = once(async () => {
      if (st.from == null || (!en.unsure && en.to == null)) { err.textContent = 'Pick both times.'; return; }
      const s = Store.make('episode_start', { at: M.iso(st.from), stage: st.stage, side: st.side, added: true });
      const e = Store.make('episode_end', { ep: s.id, at: M.iso(en.unsure ? st.from : en.to), precision: en.unsure ? 'unknown' : 'estimate'});
      if (st.from < now() - 366 * DAY) { err.textContent = 'That’s more than a year ago. Check the year.'; return; }
      if (!en.unsure && en.to <= st.from) { err.textContent = 'It has to end after it started.'; return; }
      const bad = problem([s, e], s.id); if (bad) { err.textContent = bad; return; }
      await save([s, e], 'Added'); closeSheet(); const cur = epNow(s.id); if (cur && cur.needsForm) formSheet(cur);
    });
    sheet('Add a past headache', [h('div', { class: 'col' }, group('Started', timePick(st, 'from')), group('Worst it got', opts(M.STAGES.map(s => [s, STAGE[s][0], STAGE[s][1]]), () => st.stage, k => { st.stage = k; }, 'stages'))),
      h('div', { class: 'col' }, endBox, group('Know when it ended?', opts([['y', 'Yes, roughly'], ['n', 'Not sure']], () => en.unsure ? 'n' : 'y', k => { en.unsure = k === 'n'; endBox.hidden = en.unsure; }, 'row')), group('Side', opts(SIDE, () => st.side, k => { st.side = k; }, 'row')))], [err, btn('Add', 'go', go)], { wide: true });
  }

  // ---------- settings ----------
  function markerSheet(m) {
    const st = { text: m ? m.text : '', kind: m ? m.kind : null, day: m ? m.day : today() }, err = h('p', { class: 'need', role: 'alert' });
    sheet(m ? 'Edit change' : 'Mark a change', [h('label', { class: 'field' }, 'What changed', h('input', { type: 'text', maxlength: '120', value: st.text, placeholder: 'New chair, new prescription…', oninput: e => { st.text = e.target.value; } })),
      group(Q('marker.kind'), opts(KIND, () => st.kind, k => { st.kind = k; }, 'row')), h('label', { class: 'field' }, 'First day', h('input', { type: 'date', value: st.day, max: today(), oninput: e => { st.day = e.target.value; } })), err],
    [btn('Save', 'go', once(async () => { if (!st.text.trim() || !st.kind || !st.day) { err.textContent = 'Fill in all three.'; return; } if (st.day > today()) { err.textContent = 'That day is in the future.'; return; } const f = { text: st.text.trim(), kind: st.kind, day: st.day }; await save(m ? fix(m.id, f) : Store.make('marker', f), 'Saved'); closeSheet(); })), m ? btn('Delete', 'warn', () => remove(m.id, 'Deleted')) : null]);
  }
  // One Save for everything there is: this week's training (made by the tracker itself, see give in room.js), Wellness and food. Each one notes that it
  // was saved only when its own file was handed over.
  const training = () => true, several = () => training() || (FoodStore.loaded && FoodStore.count > 0);
  async function exportSheet(onlyFood) {
    const msg = h('p', { class: 'small muted', role: 'status', text: 'Getting it ready…' }), foot = h('div', { class: 'stack' }), list = h('div', { class: 'col' }), all = !onlyFood && several();
    const weeks = [], end = wait => weeks.forEach(w => setTimeout(w.close, wait)); let open_ = true; const wrap = sheet(all ? 'Save everything' : 'Export', [h('div', { class: 'col' }, msg, list)], [foot], { closeText: 'Done', onclose: () => { open_ = false; end(2500); } });
    const parts = [], lost = [], file = (name, text) => new File([text], name, { type: 'text/plain' }), note = S => () => S.setMeta('lastExport', now());
    if (!onlyFood && training()) {
      if (!writeCopy()) lost.push('The phone is full, so Training’s file may hold older readiness answers.');
      // Normally one week. When Training is open on another week, this week comes along.
      for (let w = null, n = 0; n < 2; n++) try {
        const x = await window.Room.give(w); weeks.push(x); if (x.any) parts.push({ name: 'Training' + (n ? ', week ' + x.week : ''), words: 'A dummy for the Training file', file: file(x.name, x.text), saved: x.saved }); w = x.also; if (!w) break;
      } catch (e) { lost.push((n ? 'Training, week ' + w + ', isn’t in it: ' : 'Training isn’t in it: ') + e.message + '. Open Training' + (n ? ', pick week ' + w + ' under “Viewing week”' : '') + ' and press Save to Files there.'); break; }
    }
    for (const [S, name] of onlyFood ? [[FoodStore, 'Food']] : [[Store, 'Wellness'], [FoodStore, 'Food']]) {
      if (S === FoodStore && S.loaded && !S.count) continue;
      try { if (!S.loaded) throw new Error('it can’t be read right now'); const f = await S.exportFile(); parts.push({ name, words: S === FoodStore ? food.entries(S.count) : S.count + (S.count === 1 ? ' Wellness entry' : ' Wellness entries'), file: file(f.name, f.text), saved: note(S) }); } catch (e) { lost.push(name + ' isn’t in it: ' + e.message + '.'); }
    }
    if (!open_ || ui.sheet !== wrap) { end(0); return; }
    list.replaceChildren(...(parts.length > 1 ? parts.map(x => h('p', { class: 'small' }, h('span', { class: 'tick', 'aria-hidden': 'true', text: '•' }), x.words)) : []), ...lost.map(x => h('p', { class: 'note', text: x })));
    if (!parts.length) { msg.textContent = 'There is nothing to save.'; return; }
    const many = parts.length > 1, where = ' to the ' + FOLDER + ' folder in iCloud Drive.', can = l => !!(navigator.canShare && navigator.canShare({ files: l.map(x => x.file) }));
    msg.textContent = many ? 'Save these ' + parts.length + ' files together' + where : parts[0].words + ', everything so far. Save it' + where;
    const mark = async l => { for (const x of l) { await x.saved(); x.done = true; } render(); if (foot.querySelector('[data-one]')) apart(); };
    const download = x => { const u = URL.createObjectURL(x.file), a = h('a', { href: u, download: x.file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); msg.textContent = 'Downloaded as ' + x.file.name + '. Move it' + where; mark([x]); };
    const share = (l, failed) => once(async () => {
      try { await navigator.share({ files: l.map(x => x.file) }); msg.textContent = 'Handed over. Now look in the Files app: are all the files there?'; mark(l); }
      catch (e) { const stop = e && e.name === 'AbortError'; if (e && e.name === 'InvalidStateError') return; msg.textContent = stop ? 'Cancelled. Nothing was saved.' : 'Sharing failed. Try “Download”.'; if (!stop) failed(); }
    });
    // One at a time, for a phone that won't take several files in one go, and for downloads: a tap for each, ticked when it is done.
    let plain = false; const one_ = (x, t) => { const b = btn((x.done ? '✓ ' : '') + t + (many ? ' ' + x.name : ''), x.done ? '' : 'go', plain || !can([x]) ? () => download(x) : share([x], () => { plain = true; apart(); })); b.dataset.one = '1'; return b; };
    const apart = () => foot.replaceChildren(...parts.map(x => one_(x, plain || !can([x]) ? 'Download' : many ? 'Save' : 'Export')));
    if (many && can(parts)) foot.append(btn('Save all', 'go', share(parts, () => { msg.textContent = 'The phone didn’t take the files together. Save them one after the other' + where; apart(); }))); else apart();
  }
  function restoreSheet() {
    const box = h('div', { class: 'col' }), foot = h('div', { class: 'stack' });
    const inp = h('input', { type: 'file', accept: '.txt,text/plain', 'aria-label': 'Export file', onchange: async () => {
      foot.replaceChildren(); const file = inp.files[0]; if (!file) return;
      try {
        const text = await file.text(), mine = FoodStore.isMine(text), S = mine ? FoodStore : Store; if (mine && !S.loaded) throw new Error('Your food can’t be read right now. Try again in a moment.');
        const r = await S.readExport(text), ms = r.list.map(e => e.ms);
        box.replaceChildren(h('p', { text: (mine ? food.entries(r.list.length) : r.list.length + ' entries') + (ms.length ? ', logged ' + dayName(M.dayOf(M.iso(Math.min(...ms)))) + ' to ' + dayName(M.dayOf(M.iso(Math.max(...ms)))) : '') + '.' }), h('p', { text: r.empty ? 'This phone will carry on from there.' + (mine && S.count ? ' There are no food days here yet, so the file’s targets and its versions of foods replace the ones on this phone.' : '') : r.fresh.length ? r.fresh.length + ' aren’t on this phone yet.' : 'All of them are already on this phone.' }),
          r.clash.length ? h('p', { class: 'note', text: r.clash.length + ' differ from what’s on this phone. The phone’s own copy is kept.' }) : '', !r.sameLog && !r.empty ? h('p', { class: 'note', text: 'This file is from a different log. Adding it will mix the two.' }) : '');
        if (r.fresh.length) foot.replaceChildren(btn(r.sameLog || r.empty ? 'Restore ' + r.fresh.length + ' entries' : 'Mix them anyway', 'go', once(async () => { let ok = false; try { ok = await S.restore(r); } catch (e) { box.replaceChildren(h('p', { class: 'need', role: 'alert', text: 'It couldn’t be stored: ' + e.message })); return; } closeSheet(); toast(ok ? 'Restored' : 'Not stored yet. See the warning at the top.', null, null, !ok); })));
      } catch (e) { box.replaceChildren(h('p', { class: 'need', role: 'alert', text: e.message })); }
    } });
    sheet('Restore from an export', [h('p', { class: 'small muted', text: Store.events.every(e => e.type === 'product' || e.type === 'question') ? 'This phone will carry on from the file. Medicines in the file replace the same ones here.' : 'Adds anything missing to what’s here.' }), inp, box], foot);
  }
  function setupSheet() {
    const err = h('p', { class: 'need', role: 'alert' }), area = h('textarea', { 'aria-label': 'Medicine list', placeholder: 'Paste the medicine list here', rows: '5' });
    const load = once(async text => {
      let list; try { const o = JSON.parse(text.trim().replace(/[\u201C\u201D]/g, '"')); list = o.products; if (!Array.isArray(list) || !list.length) throw 0; }
      catch (e) { err.textContent = 'That isn’t a medicine list. Copy the whole block, from { to }.'; return; }
      const ok = list.every(p => p && typeof p.pid === 'string' && /^[\w-]{1,40}$/.test(p.pid) && typeof p.name === 'string' && p.name.trim() && p.ing && typeof p.ing === 'object' && Object.values(p.ing).every(n => typeof n === 'number' && n > 0 && n <= 5000));
      if (!ok) { err.textContent = 'Part of that list can’t be read. Nothing was added.'; return; }
      const fresh = list.filter(p => !d.products.has(p.pid));
      if (!fresh.length) { err.textContent = 'These are already set up.'; return; }
      await save(fresh.map(p => Store.make('product', { pid: p.pid, name: p.name.trim().slice(0, 60), ing: p.ing, other: '', confirmed: p.confirmed !== false, hidden: false, from: null })), fresh.length + ' products added'); closeSheet();
    });
    sheet('Load my medicines', [h('p', { class: 'small muted', text: 'One time only. The list stays on this phone.' }), area, h('label', { class: 'field' }, 'Or pick the file', h('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', onchange: async e => { const f = e.target.files[0]; if (f) { area.value = await f.text(); err.textContent = ''; } } })), err], btn('Add them', 'go', () => load(area.value)));
  }
  function eraseSheet(title, text, label, erase, done) {
    const err = h('p', { class: 'need', role: 'alert' }), inp = h('input', { type: 'text', autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Type ERASE' });
    sheet(title, [h('p', { text: text + ' Export first if you might want them.' }), h('p', { class: 'small muted', text: 'Your PC will see this as a new log and ask before it changes anything.' }), h('label', { class: 'field' }, 'Type ERASE to confirm', inp), err],
      btn(label, 'warn', once(async () => {
        if (inp.value.trim().toUpperCase() !== 'ERASE') { err.textContent = 'Type ERASE first.'; return; }
        try { await erase(); } catch (e) { err.textContent = 'It couldn’t be erased: ' + e.message + '. Nothing was removed.'; return; }
        done(); closeSheet(); toast(title === 'Start fresh' ? 'Fresh start' : 'Food erased');
      })));
  }
  const eraseWellness = () => { const keep = [...d.products.values()]; eraseSheet('Start fresh', 'This removes all ' + Store.count + ' entries from this phone. Your medicine list and your food are kept.', 'Erase Wellness entries',
    () => Store.erase(keep.map(p => Store.make('product', { pid: p.pid, name: p.now.name, ing: p.now.ing, other: p.now.other, confirmed: p.now.confirmed, hidden: p.now.hidden, from: null }))), () => { ui.tab = 'log'; ui.page = null; }); };
  const eraseFood = () => eraseSheet('Erase food entries', 'This removes all ' + food.entries(FoodStore.count) + ' from this phone: days, foods, meals and targets. Headaches, medicines and checks are left alone.', 'Erase food entries', () => FoodStore.erase(), () => {});
  function settings() {
    const last = Store.meta.lastExport;
    return h('div', { class: 'cols' }, h('div', { class: 'col' }, h('div', { class: 'card' }, h('h2', { text: 'Your data' }), h('p', { class: 'small muted', text: Store.count + ' entries on this phone. ' + (last ? 'Last export ' + when(last) + '.' : 'Not exported yet.') }), btn('Export', 'go', () => exportSheet()), btn('Restore from an export', '', restoreSheet)),
      h('div', { class: 'card' }, h('h2', { text: 'Mark a change' }), h('p', { class: 'small muted', text: 'A new treatment, chair or habit. The report compares before and after.' }), btn('Mark a change', '', () => markerSheet()))),
    h('div', { class: 'col' }, food.settings(), h('div', { class: 'card' }, h('h2', { text: 'Medicines' }), [...d.products.values()].map(p => btn(p.now.name, 'listbtn', () => productSheet(p.pid), mainIng(p.now) + (p.now.confirmed ? '' : ' · unconfirmed') + (p.now.hidden ? ' · hidden' : ''))), btn('Add a product', '', () => productSheet()), btn('Load a medicine list', '', setupSheet)),
      h('div', { class: 'card' }, h('h2', { text: 'Start fresh' }), h('p', { class: 'small muted', text: 'For clearing practice entries.' }), btn('Erase Wellness entries', 'warn', eraseWellness), FoodStore.loaded && FoodStore.count ? btn('Erase food entries', 'warn', eraseFood) : null), h('p', { class: 'small muted', text: 'Food test, build 5. Wellness ' + Store.APP + '. A record, not medical advice.' })));
  }

  // ---------- the copy for Training ----------
  // Training can't read this app's database, so the answers it needs are kept in one localStorage value (see handoff in model.js).
  // It is worked out again from the entries every time, never edited, so it can't drift away from them.
  const one = !!(window.Room && window.Room.one);         // inside the icon shared with Training (room.js)
  const COPY = 'well_daily_v1'; let warned = false, foodWarned = false;
  function writeCopy() {
    if (!Store.loaded || !one) return true;             // only the shared icon has a Training that reads it
    try {
      const x = M.handoff(M.derive(Store.events), today(), Store.meta.gone), read = () => { try { return JSON.parse(localStorage.getItem(COPY)); } catch (e) { return null; } };
      const same = c => !!c && c.v === 1 && JSON.stringify([c.days, c.weeks]) === JSON.stringify([x.days, x.weeks]);
      if (same(read())) return true;
      localStorage.setItem(COPY, JSON.stringify(Object.assign({ v: 1, updated: now() }, x))); return same(read());
    } catch (e) { return false; }
  }
  Store.subscribe(writeCopy);

  // ---------- frame ----------
  async function toTraining(hand) {
    for (let i = 0; i < 20 && (Store.pending || FoodStore.pending); i++) await new Promise(r => setTimeout(r, 100));   // let a save in progress finish
    if (Store.pending) { toast('Not switched: an entry isn’t saved yet. Try again, or export first'); return; }
    if (!FoodStore.pending) foodWarned = false;
    else if (!hand || !foodWarned) { foodWarned = !!hand; toast('A food entry isn’t stored yet, and would be lost. Export your food first, or tap Training again to go anyway'); return; }
    if (!writeCopy() && !warned) { warned = true; toast('Training may show older answers: the phone won’t store the new ones. Tap again to go anyway'); return; }
    document.querySelectorAll('.toast:has(button)').forEach(x => x.remove());      // an Undo tapped while the page closes would never be stored
    if (await window.Room.training()) return true;
    toast('Open Training once with a connection first');
  }
  // Opening Training can take a few seconds on a weak signal, so taps wait until then: otherwise a form opened in the meantime would vanish.
  // If Training doesn't open, this page carries on.
  let leaving = false, going = false;                                     // not root.inert: an open form sets that too
  // By hand there's more time: the first load of Training on a slow connection can take far longer than opening its saved copy.
  const byHand = () => leave(true);
  async function leave(hand) {
    if (leaving) return;
    leaving = root.inert = true; going = !!hand; markTab();        // a tap shows at once; words only if it takes a while
    const say = setTimeout(() => toast('Opening Training…', null, null, false, 20000), 500);
    try {
      if (await toTraining(hand)) {
        await new Promise(r => setTimeout(r, hand ? 20000 : 5000)); window.stop(); clearTimeout(say); document.querySelectorAll('.toast').forEach(x => x.remove());
        if (hand) toast('Training didn’t open. Check the connection and try again');
      }
    } finally { clearTimeout(say); leaving = going = false; root.inert = !!ui.sheet; markTab(); }
  }
  const markTab = () => document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.tab === (going ? 'training' : ui.tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  // The bar is the same as Training's, in the same place: changing its size, spacing or colours means changing both.
  const bar = () => h('nav', { class: one ? 'tabs one' : 'tabs', 'aria-label': 'Sections' }, [['log', 'Today'], one ? ['training', 'Training'] : null, ['history', 'History'], ['settings', 'Settings']].filter(Boolean).map(([k, t]) =>
    h('button', { type: 'button', text: t, 'data-tab': k, 'aria-current': (going ? 'training' : ui.tab) === k ? 'page' : null, onclick: k === 'training' ? byHand : () => { ui.tab = k; go(null); } })));
  // Stays at the top with a solid background from the very edge: the iPhone blurs what it finds under its status bar.
  const header = (title, back, date) => h('header', { class: 'top' }, back || null, h('div', { class: 'head' }, h('h1', { text: title, tabindex: '-1' }), h('span', { class: 'small muted', text: date || new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }) })));
  const unsaved = (S, words, how, go) => S.unsaved ? h('div', { class: 'banner', role: 'alert' }, h('h2', { text: words(S.unsaved) + (S.unsaved === 1 ? ' isn’t' : ' aren’t') + ' saved' }), h('p', { class: 'small', text: 'Keep the app open. Try again, or ' + how + ' so nothing is lost. Don’t log it twice.' }), h('div', { class: 'two' }, btn('Try again', '', async () => { await S.retry(); toast(S.unsaved ? 'Still not saving' : 'All saved', null, null, true); }), btn(S === Store ? 'Export now' : 'Export food', '', go))) : null;
  function render() {
    d = M.derive(Store.events);
    const fh = ui.tab === 'log' && ui.page === 'food' ? food.head() : null, lead = fh ? h('button', { type: 'button', class: 'link', text: fh.back, onclick: fh.go || (() => open(null)) }) : null;
    if (!Store.loaded) {
      if (ready && fh) { const y = window.scrollY; root.replaceChildren(h('main', { class: 'main' }, header(fh.title, lead, fh.date), unsaved(FoodStore, food.entries, 'export your food now', () => exportSheet(true)), h('div', { class: 'stack' }, food.page()))); window.scrollTo(0, y); return; }
      if (ready) root.replaceChildren(h('main', { class: 'main' }, header('Wellness'), h('div', { class: 'banner', role: 'alert' }, h('h2', { text: 'Your entries can’t be read right now' }), h('p', { class: 'small', text: 'They’re most likely still there. Trying again every few seconds. If this stays, close the app fully and reopen it.' }), btn('Try again', '', () => Store.load()), FoodStore.loaded ? btn('Food ›', '', () => { ui.tab = 'log'; open('food'); }) : null, one ? btn('Training ›', '', byHand) : null)));
      return;
    }
    const y = window.scrollY, sub = ui.tab === 'log' && ui.page;
    const bad = unsaved(Store, n => n + (n === 1 ? ' entry' : ' entries'), 'export now', () => exportSheet());
    const title = fh ? fh.title : sub ? { headache: 'Headache', medicine: 'Medicine' }[sub] : { log: 'Wellness', history: 'History', settings: 'Settings' }[ui.tab];
    const browser = ui.tab === 'log' && !sub && !one ? h('div', { class: 'col' }, h('p', { class: 'note', text: navigator.standalone === true || matchMedia('(display-mode: standalone)').matches ? 'Food test, build 5. Only Food works here. Keep using your normal Wellness for checks, headaches and workouts.' : 'Food test: tap Share, then Add to Home Screen, and use the new icon. What you enter on this page stays on this page.' }), h('a', { class: 'btn', href: 'shortcuts://x-callback-url/run-shortcut?name=Log%20Daily%20Health%20Metrics&x-success=webapp%3A%2F%2Fhttps%3A%2F%2Fdhale-star.github.io%2Fwellness%2Ftrial%2F', text: 'Try: run the Watch shortcut' })) : null;
    const welcome = false ? h('div', { class: 'card panel' }, h('h2', { text: 'Set up your medicines' }), h('p', { class: 'small muted', text: 'Coming from Headache Log or another phone? Restore that export first, before you enter anything. It brings your medicines along.' }), btn('Restore from an export', '', restoreSheet), btn('Load my medicines', 'go', setupSheet)) : null;
    root.replaceChildren(h('main', { class: 'main' + (sub === 'headache' ? ' still' : '') }, header(title, lead || (sub ? h('button', { type: 'button', class: 'link', text: '‹ Today', onclick: () => open(null) }) : null), fh && fh.date), bad, unsaved(FoodStore, food.entries, 'export your food now', () => exportSheet(true)), h('div', { class: 'stack' }, browser, welcome, ui.tab === 'log' ? home() : ui.tab === 'history' ? history() : settings())),
      bar());
    window.scrollTo(0, y);
  }

  // Training opens a page here by its address: ../wellness/#history or #settings. Read once, then taken out of the address again.
  if (location.href.includes('#')) { ui.tab = { '#history': 'history', '#settings': 'settings' }[location.hash] || 'log'; window.history.replaceState(null, '', location.pathname + location.search); }
  ui.seen = today();                                       // on a new day the app comes back on the Today screen
  Store.subscribe(render); FoodStore.subscribe(render);
  const slow = setTimeout(() => { if (!Store.loaded) root.replaceChildren(h('main', { class: 'main' }, header('Wellness'), h('p', { class: 'muted', text: 'Opening…' }), one ? btn('Training ›', '', byHand) : null)); }, 800);
  (async function start() {
    const ok = await Store.load(); clearTimeout(slow); ready = true; render();
    if (!ok) { setTimeout(start, 3000); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();
  // Food opens by itself: if its storage can't be read, everything else carries on.
  (async function openFood() { if (!await FoodStore.load()) setTimeout(openFood, 3000); })();
  let worker = null;
  const checkCopy = () => { if (worker && worker.active) { worker.active.postMessage('check-offline-copy'); worker.update().catch(() => {}); } };
  const back = () => { Store.refresh(); FoodStore.refresh(); if (ui.seen !== today()) { ui.seen = today(); ui.page = null; ui.tab = 'log'; } closeOld(true); if (!ui.sheet) render(); checkCopy(); };
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || leaving) return;
    if (!(one && window.Room.live() && ui.tab === 'log' && !ui.page && !ui.sheet && Store.loaded && !Store.unsaved && !FoodStore.pending)) { back(); return; }
    await leave(); back();                                 // during a workout, coming back to the Today screen opens Training
  });
  setInterval(() => { if (document.visibilityState !== 'visible') return; closeOld(false); if (!ui.sheet && document.activeElement.type !== 'search') render(); }, 60000);      // a redraw would close the keyboard in the middle of a search
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => { worker = r; checkCopy(); }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Update ready. It applies next time you open the app.'); });
  }
})();
