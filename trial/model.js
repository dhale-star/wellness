'use strict';
// Model: turns the raw event list into episodes, doses and checks. No storage and no screen code here,
// so the same rules can be tested on their own (and compared with the desktop tool's copy).
(function (root) {
  const STAGES = ['tight', 'mild', 'moderate', 'severe'];
  const rank = s => STAGES.indexOf(s);
  const FIXED = new Set(['id', 'type', 'ms', 'v', 'logged', 'app']); // a correction can never change these
  const DAY_START_H = 4; // a day runs from 4 am to 4 am
  const p2 = n => String(n).padStart(2, '0');

  // ---------- time ----------
  function iso(ms) {
    const d = new Date(ms), o = -d.getTimezoneOffset(), a = Math.abs(o);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' +
      p2(d.getSeconds()) + (o < 0 ? '-' : '+') + p2(Math.floor(a / 60)) + ':' + p2(a % 60);
  }
  const t = s => Date.parse(s);
  // The day an entry belongs to, from the wall-clock time where it happened.
  function dayOf(isoStr) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(isoStr); if (!m) return '1970-01-01'; // unreadable: shown at the very bottom, so it can be deleted
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - DAY_START_H, +m[5]));
    return d.toISOString().slice(0, 10);
  }
  function addDays(day, n) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  const byMs = (a, b) => a.ms - b.ms || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  // ---------- corrections ----------
  // Returns every non-correction entry as it reads now. Deleted ones are kept, marked _deleted.
  function effective(events) {
    const out = [], map = new Map(), sorted = events.slice().sort(byMs);
    for (const e of sorted) if (e.type !== 'correction') { const c = Object.assign({}, e); out.push(c); map.set(c.id, c); }
    for (const e of sorted) if (e.type === 'correction') {
      const x = map.get(e.target); if (!x) continue;
      if (e.set) for (const k of Object.keys(e.set)) if (!FIXED.has(k)) x[k] = e.set[k];
      if (typeof e.deleted === 'boolean') x._deleted = e.deleted;
      x._edited = true;
    }
    return out;
  }

  // ---------- products ----------
  // from: null means "this is how it always was" (replaces the current version); a time means a new package from then on.
  function products(live) {
    const map = new Map();
    for (const e of live) if (e.type === 'product') {
      const ver = { name: e.name, ing: e.ing || {}, other: e.other || '', confirmed: e.confirmed !== false, hidden: !!e.hidden, from: -Infinity };
      let p = map.get(e.pid);
      if (!p) { p = { pid: e.pid, versions: [ver] }; map.set(e.pid, p); }
      else if (e.from) { ver.from = t(e.from); p.versions.push(ver); p.versions.sort((a, b) => a.from - b.from); }
      else { const last = p.versions[p.versions.length - 1]; ver.from = last.from; p.versions[p.versions.length - 1] = ver; }
    }
    for (const p of map.values()) p.now = p.versions[p.versions.length - 1];
    return map;
  }
  function productAt(p, ms) { let v = p.versions[0]; for (const x of p.versions) if (x.from <= ms) v = x; return v; }

  // ---------- episodes ----------
  const LINE = new Set(['episode_stage', 'episode_end', 'episode_reopen']);
  const byAt = (a, b) => t(a.at) - t(b.at) || byMs(a, b);
  const minute = ms => Math.floor(ms / 6e4) * 6e4;
  function buildEpisode(start, kids, doses) {
    const line = [start].concat(kids.filter(k => LINE.has(k.type))).sort(byAt);
    const actIso = [start.at].concat(kids.filter(k => k.type === 'episode_stage' || k.type === 'episode_reopen' || k.type === 'episode_still').map(k => k.at), doses.filter(k => k.reason === 'headache').map(k => k.at)), acts = actIso.map(t);
    const ep = { id: start.id, start: t(start.at), startIso: start.at, side: null, woke: !!start.woke, open: true,
      stage: start.stage, max: start.stage, end: null, endIso: null, precision: null, endedIso: null, segments: [], line, onset: start, maxSince: start.stage };
    let cur = null, painBack = 0;
    // toIso keeps the clock time where it happened, so a headache's days stay the same after travelling.
    const close = (to, at) => { if (cur) { cur.to = Math.max(cur.from, to); cur.toIso = to < cur.from ? cur.iso : at; ep.segments.push(cur); cur = null; } };
    for (const e of line) {
      if (e.type === 'episode_start' || e.type === 'episode_reopen') { ep.onset = e; ep.maxSince = e.stage; if (e.side) ep.side = e.side; } // side belongs to each start or return; the newest known one is shown
      if (e.type === 'episode_end') {
        if (!ep.open) continue;
        // An unknown end counts only up to the last thing that was logged about it.
        const at = t(e.at), past = acts.filter(x => x <= at), to = e.precision === 'unknown' && past.length ? Math.max.apply(null, past) : at;
        const toIso = to === at ? e.at : actIso[acts.indexOf(to)];
        close(to, toIso); ep.open = false; ep.end = to; ep.endIso = e.at; ep.endedIso = toIso; ep.precision = e.precision || 'exact'; ep.endId = e.id; ep.endMs = e.ms;
      } else {
        close(t(e.at), e.at); cur = { from: t(e.at), to: null, toIso: null, stage: e.stage, iso: e.at };
        ep.open = true; ep.stage = e.stage; ep.end = null; ep.endIso = null; ep.endedIso = null; ep.precision = null; ep.endId = null;
        if (rank(e.stage) > rank(ep.max)) ep.max = e.stage;
        if (rank(e.stage) > rank(ep.maxSince)) ep.maxSince = e.stage;
        if (rank(e.stage) >= 1 && ep.onset.type === 'episode_reopen') painBack = Math.max(painBack, ep.onset.ms);
      }
    }
    if (cur) ep.segments.push(cur); // still going: to stays null
    ep.doses = doses;
    const known = acts.filter(x => ep.end === null || x <= ep.end);
    ep.lastActivity = Math.max.apply(null, known.length ? known : [ep.start]);
    const forms = kids.filter(k => k.type === 'symptoms').sort(byMs), last = forms[forms.length - 1] || null;
    ep.symptoms = forms.filter(k => !k.skipped).pop() || null; // skipping never hides answers given earlier
    ep.skipped = !!last && !!last.skipped;
    const want = rank(ep.max) >= 2 ? 'full' : rank(ep.max) === 1 ? 'short' : null;
    ep.want = want;
    // Asked again when it got worse, or came back as pain or with a dose, after the last answer.
    const lastBack = line.filter(e => e.type === 'episode_reopen').pop();
    const back = lastBack && doses.some(x => t(x.at) >= minute(t(lastBack.at))) ? Math.max(painBack, lastBack.ms) : painBack;
    ep.needsForm = !ep.open && !!want && !(last && last.ms > back && (last.list === 'full' || want === 'short'));
    return ep;
  }

  function derive(events) {
    const all = effective(events);
    const live = all.filter(e => !e._deleted);
    const starts = live.filter(e => e.type === 'episode_start');
    const kids = new Map(starts.map(s => [s.id, []])), taken = new Map(starts.map(s => [s.id, []]));
    for (const e of live) if (e.type !== 'dose' && e.ep && kids.has(e.ep)) kids.get(e.ep).push(e);
    // A dose belongs to the headache it was taken during, worked out from the times, so fixing a time moves it by itself.
    // After an unknown end the times can't say, so there it counts if it was logged before the end was.
    const bare = starts.map(s => buildEpisode(s, kids.get(s.id), [])).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
    const doses = live.filter(e => e.type === 'dose').sort(byAt);
    for (const x of doses) {
      const at = t(x.at);
      const own = bare.filter(e => at >= minute(e.start) && (e.open || (e.precision === 'unknown' ? x.ms < e.endMs && at <= t(e.endIso) : at <= e.end))).pop();
      if (own) taken.get(own.id).push(x);
    }
    const episodes = starts.map(s => buildEpisode(s, kids.get(s.id), taken.get(s.id))).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
    const relief = {};
    for (const e of live) if (e.type === 'relief') relief[e.dose] = e.value; // live is in saved order, so the newest wins
    // Morning checks that ever held an answer the training tracker knows. One that only ever held the wake-ups means nothing there.
    const has = x => !!x && DAILY.some(f => x[f] != null && x[f] !== ''), shared = new Set();
    for (const e of events) if (e.type === 'morning' ? has(e) : e.type === 'correction' && has(e.set)) shared.add(e.type === 'morning' ? e.id : e.target);
    const checks = {}, mornings = {}, weeks = {}, who5 = {};
    for (const e of live) if (e.type === 'bedtime') checks[e.day] = e; else if (e.type === 'morning') mornings[e.day] = e; else if (e.type === 'weekly') weeks[e.week] = e; else if (e.type === 'who5') who5[e.month] = e;
    return {
      all, live, shared, episodes, relief, checks, mornings, weeks, who5, products: products(live), doses,
      markers: live.filter(e => e.type === 'marker').sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : byMs(a, b)),
      open: episodes.filter(e => e.open).pop() || null
    };
  }

  // Worst stage an episode reached on a given day (days run 4 am to 4 am), or null.
  function gradeOnDay(ep, day, nowMs) {
    let best = -1;
    for (const s of ep.segments) {
      const from = dayOf(s.iso), to = dayOf(s.to === null ? iso(nowMs) : s.toIso);
      if (from <= day && day <= to) best = Math.max(best, rank(s.stage));
    }
    return best < 0 ? null : STAGES[best];
  }

  // mg of each ingredient logged in the 24 hours up to nowMs.
  function last24(d, nowMs) {
    const sum = {};
    for (const x of d.doses) {
      const at = t(x.at); if (at > nowMs || at <= nowMs - 864e5) continue;
      const p = d.products.get(x.pid); if (!p) continue;
      const v = productAt(p, at);
      for (const [k, mg] of Object.entries(v.ing)) sum[k] = (sum[k] || 0) + mg * x.pills;
    }
    return sum;
  }

  // ---------- week and month ----------
  function monday(day) { const w = new Date(day + 'T12:00:00Z').getUTCDay(); return addDays(day, -((w + 6) % 7)); }
  function firstSunday(month) { const w = new Date(month + '-01T12:00:00Z').getUTCDay(); return addDays(month + '-01', (7 - w) % 7); }
  // The month whose WHO-5 is on offer: from its first Sunday until the next month's.
  function whoMonth(day) { const m = day.slice(0, 7); return day >= firstSunday(m) ? m : addDays(m + '-01', -1).slice(0, 7); }
  const whoScore = e => e && !e.skipped && Array.isArray(e.a) && e.a.length === 5 && e.a.every(x => Number.isInteger(x) && x >= 0 && x <= 5) ? e.a.reduce((s, x) => s + x, 0) * 4 : null;

  // ---------- bodyweight ----------
  // Every morning of this week with a weigh-in, and the week's weight: what was typed in the weekly check-in, or else the average of those mornings.
  function weighIns(d, week) { const out = []; for (let i = 0; i < 7; i++) { const day = addDays(week, i), m = d.mornings[day]; if (m && typeof m.bw_kg === 'number' && isFinite(m.bw_kg)) out.push(m.bw_kg); } return out; }
  function weekWeight(d, week) {
    const w = d.weeks[week]; if (w && typeof w.bw_kg === 'number') return w.bw_kg;
    const all = weighIns(d, week); return all.length ? Math.floor(all.reduce((a, x) => a + x, 0) / all.length * 10 + 0.5) / 10 : null;
  }

  // ---------- the copy for the training tracker ----------
  // Only the morning check and the weekly check-in, in the tracker's own field names. Nothing else may ever go in here: it ends up in the training export.
  // A day that was never answered is left out. A day whose check was deleted stays in with every answer empty, because the tracker
  // keeps its old values for a day that isn't there, and an answer taken back has to be taken back there too.
  // The wake-ups (morning.wakeups) and the morning's weight (morning.bw_kg) stay out: a day with only those is left out, as if it was never answered.
  // The weight arrives as one number a week, with the weekly check-in.
  const DAILY = ['sleep_h', 'sleep_q', 'rested', 'sore', 'stress', 'mot', 'act_min', 'z2_min', 'note'], WEEKLY = ['bw_kg', 'arm_l_cm', 'chest_cm', 'waist_cm', 'thigh_l_cm', 'note'];
  // gone: the days and weeks that were erased here. They stay in with every answer empty too, until they are answered again.
  function handoff(d, today, gone) {
    const from = addDays(today, -119), days = {}, weeks = {}, isDay = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
    const row = (e, F) => Object.fromEntries(F.map(f => { const v = e && e[f]; return [f, f === 'note' ? (typeof v === 'string' && v.trim() ? v : null) : (typeof v === 'number' && isFinite(v) ? v : null)]; }));
    for (const k of (gone && gone.days) || []) if (isDay(k) && k >= from) days[k] = row(null, DAILY);
    for (const k of (gone && gone.weeks) || []) if (isDay(k) && addDays(k, 6) >= from) weeks[k] = row(null, WEEKLY);
    for (const e of d.all) {
      if (e.type === 'morning' && d.shared.has(e.id) && isDay(e.day) && e.day >= from) days[e.day] = row(d.mornings[e.day], DAILY);
      if (e.type === 'weekly' && isDay(e.week) && addDays(e.week, 6) >= from) weeks[e.week] = row(d.weeks[e.week] && Object.assign({}, d.weeks[e.week], { bw_kg: weekWeight(d, e.week) }), WEEKLY);
    }
    return { days, weeks };
  }

  // Days with any medicine logged, counted like the PC report ("dosed" in headachelog.py): by the 4 am day a dose was taken on, whatever the product.
  // from: set when the log is younger than the window, so a low number isn't mistaken for four quiet weeks.
  function doseDays(d, today, n) {
    const start = addDays(today, 1 - n), days = new Set(d.doses.map(x => dayOf(x.at)).filter(x => x >= start && x <= today));
    const first = d.doses.map(x => dayOf(x.at)).concat(d.episodes.map(e => dayOf(iso(e.start))), Object.keys(d.checks)).sort()[0];
    return { days: days.size, from: !first ? today : first > start ? first : null };
  }

  const M = { STAGES, doseDays, weighIns, weekWeight, monday, firstSunday, whoMonth, whoScore, handoff, DAILY, WEEKLY, rank, iso, t, dayOf, addDays, effective, products, productAt, derive, gradeOnDay, last24 };
  root.HLModel = M;
  if (typeof module !== 'undefined') module.exports = M;
})(typeof globalThis !== 'undefined' ? globalThis : this);
