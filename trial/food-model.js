'use strict';
// Food rules: what a day adds up to, which days count, what is left. No storage and no screens here, so the rules can be tested on their own.
// Nothing in this file knows about headaches, medicines or checks.
(function (root) {
  const M = root.HLModel, AMOUNTS = [0, 0.5, 1, 1.5, 2, 3], MACROS = ['p', 'c', 'f'], NUT = ['kcal', 'p', 'c', 'f'], PER = { p: 4, c: 4, f: 9 };
  const GOALS = ['gain', 'hold', 'lose'], FORMAT = 'wellness-food-list';
  // Only used when there are neither five complete days nor a target to guess from: a fifth protein, half carbs, the rest fat.
  const NEUTRAL = { p: 20 / 4, c: 50 / 4, f: 30 / 9 };
  const LIMIT = { kcal: [0, 5000], p: [0, 1000], c: [0, 1000], f: [0, 1000] }, TARGET = { kcal: [800, 8000], p: [0, 1000], c: [0, 1000], f: [0, 1000] };
  const whole = x => Math.floor(x + 0.5), tenth = x => Math.floor(x * 10 + 0.5) / 10; // halves go up, the same in Python
  const mapOf = f => Object.fromEntries(NUT.map(k => [k, f(k)]));

  function derive(events) {
    const first = new Map(events.map(e => [e.id, e])), foods = new Map(), meals = new Map(), marks = {}, byDay = {}, targets = []; let order = null;
    for (const e of M.effective(events)) {
      if (e._deleted) continue;
      if (e.type === 'food') { const f = foods.get(e.fid); if (f) { f.versions.push(e); f.now = e; } else foods.set(e.fid, { fid: e.fid, versions: [e], now: e }); }
      else if (e.type === 'meal') meals.set(e.mid, e);
      else if (e.type === 'order') order = e;
      else if (e.type === 'target') targets.push(e);
      else if (e.type === 'day') marks[e.day] = e;
      else if (e.type === 'log' && Array.isArray(e.items) && e.items.some(i => i.n > 0)) { e.normal = first.get(e.id).items; (byDay[e.day] = byDay[e.day] || []).push(e); }
    }
    targets.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.ms - b.ms);
    const list = order && order.list || [], sorted = map => list.filter(k => map.has(k)).concat([...map.keys()].filter(k => !list.includes(k)));
    return { foods, meals, mealIds: sorted(meals), foodIds: sorted(foods), hidden: new Set(order && order.hidden || []), marks, byDay, targets, first: Object.keys(byDay).concat(Object.keys(marks)).sort()[0] || null, memo: new Map() };
  }

  // The newest target that had started by then; for days before the first one, the first one.
  function targetOf(d, day) { let t = d.targets[0] || null; for (const x of d.targets) if (x.from <= day) t = x; return t; }
  const coming = (d, today) => { const x = d.targets.find(t => t.from > today); return x ? targetOf(d, x.from) : null; };

  // What a day is, worked out every time. complete: counts. partial: too little to be a whole day. half: "ate about half". none: "I didn't log". blank: nothing.
  function info(d, day) {
    const known = d.memo.get(day); if (known) return known;
    const entries = d.byDay[day] || [], mark = d.marks[day] ? d.marks[day].status : null, target = targetOf(d, day), r = Object.assign({ day, entries, mark, target, est: {}, state: 'blank' }, mapOf(() => 0));
    if (entries.length) {
      let b = null;
      for (const e of entries) for (const i of e.items) {
        const blank = MACROS.filter(k => i[k] == null); r.kcal += i.n * i.kcal;
        for (const k of MACROS) if (i[k] != null) r[k] += i.n * i[k];
        if (!blank.length || !i.n) continue;
        b = b || base(d, day) || NEUTRAL;
        const rest = Math.max(0, MACROS.reduce((a, k) => a - (i[k] == null ? 0 : PER[k] * i[k]), i.kcal)), parts = blank.map(k => PER[k] * b[k]), all = parts.reduce((a, x) => a + x, 0);
        blank.forEach((k, n) => { r[k] += i.n * rest * (all ? parts[n] / all : 1 / blank.length) / PER[k]; r.est[k] = true; });
      }
      r.state = mark === 'all' || !target || r.kcal * 3 >= target.kcal * 2 ? 'complete' : 'partial';
    } else if (mark === 'half') {
      const b = base(d, day); r.state = 'half'; r.unknown = !b; if (b) for (const k of NUT) { r[k] = b[k] / 2; r.est[k] = true; }
    } else if (mark === 'none') r.state = 'none';
    r.logged = r.state === 'complete' || r.state === 'partial' || r.state === 'half'; r.counts = r.state === 'complete' || (r.state === 'half' && !r.unknown);
    d.memo.set(day, r); return r;
  }
  // What a usual day looks like, for guesses: the complete days of the 28 days before this one, or the target when there are fewer than five.
  function base(d, day) {
    const use = []; for (let n = 28; n > 0; n--) { const k = M.addDays(day, -n); if (d.first && k >= d.first) { const x = info(d, k); if (x.state === 'complete') use.push(x); } }
    return use.length >= 5 ? mapOf(k => use.reduce((a, x) => a + x[k], 0) / use.length) : targetOf(d, day);
  }

  // "Logged 24 of the last 28": days that are over, never before the first day.
  function tally(d, today) {
    if (!d.first || d.first >= today) return null;
    const from = M.addDays(today, -28), start = d.first > from ? d.first : from; let of = 0, logged = 0;
    for (let k = start; k < today; k = M.addDays(k, 1)) { of++; if (info(d, k).logged) logged++; }
    return { logged, of };
  }
  function average(days) {
    const use = days.filter(x => x.counts), r = { n: use.length, half: use.some(x => x.state === 'half'), est: {} };
    if (use.length >= 3) for (const k of NUT) { r[k] = use.reduce((a, x) => a + x[k], 0) / use.length; r.est[k] = use.some(x => x.est[k]); }
    return r;
  }
  function lastWeek(d, today) { const w = M.addDays(M.monday(today), -7); return d.first && d.first <= w ? average([0, 1, 2, 3, 4, 5, 6].map(n => info(d, M.addDays(w, n)))) : null; }

  // ---------- buttons ----------
  const copy = (f, n) => ({ fid: f.fid, name: f.name, brand: f.brand, serving: f.serving, n, kcal: f.kcal, p: f.p, c: f.c, f: f.f });
  const mealItems = (d, mid) => d.meals.get(mid).items.filter(i => d.foods.has(i.fid)).map(i => copy(d.foods.get(i.fid).now, i.n));
  const sum = items => mapOf(k => items.reduce((a, i) => a + i.n * (i[k] || 0), 0));
  // all: hidden ones too, marked off. The search finds those as well.
  function buttons(d, all) {
    const meal = mid => ({ kind: 'meal', ref: mid, name: d.meals.get(mid).name, items: mealItems(d, mid) }), food = fid => { const f = d.foods.get(fid).now; return { kind: 'food', ref: fid, name: f.name, brand: f.brand, serving: f.serving, items: [copy(f, 1)] }; };
    const on = k => all || !d.hidden.has(k); return d.mealIds.filter(on).map(meal).concat(d.foodIds.filter(on).map(food)).map(b => Object.assign(b, sum(b.items), { off: d.hidden.has(b.ref) }));
  }
  // A search: every word typed is somewhere in the name or the brand. Accents and capitals don't matter.
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, ''), finds = (q, text) => plain(q).split(/\s+/).every(w => plain(text).includes(w));
  // What is left today and which button would cover it. Worked out from the rounded numbers, so it always agrees with what is on screen.
  function left(d, today) {
    const t = targetOf(d, today); if (!t) return null;
    const x = info(d, today), kcal = whole(t.kcal) - whole(x.kcal), p = whole(t.p) - whole(x.p), r = { kcal, p, say: kcal >= 150 ? 'left' : kcal > -150 ? 'on' : 'over', best: null, protein: false };
    if (r.say !== 'left') return r;
    const list = buttons(d); let score = Infinity;
    if (t.goal === 'lose') {
      if (p < 15) return r;
      r.protein = true;
      for (const b of list) if (b.kcal > 0 && b.kcal <= kcal && b.p * 2 >= p && -b.p / b.kcal < score) { score = -b.p / b.kcal; r.best = b; }
    } else for (const b of list) { const s = Math.abs(kcal - b.kcal) + 4 * Math.max(0, p - b.p); if (Math.abs(kcal - b.kcal) * 5 <= kcal && s < score) { score = s; r.best = b; } }
    return r;
  }

  // ---------- numbers typed or loaded ----------
  function number(text, thousands) {                    // "1,5" is one and a half; in a calorie box "1,380" is a thousand and more
    let s = String(text == null ? '' : text).trim().replace(/\s/g, ''); if (thousands && /^\d{1,2},\d{3}$/.test(s)) s = s.replace(',', '');
    s = s.replace(',', '.'); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
  }
  function check(x) { const adds = 4 * x.p + 4 * x.c + 9 * x.f, off = Math.abs(adds - x.kcal); return { adds: whole(adds), ok: !(off > 40 && off > 0.2 * x.kcal) }; }
  const inside = (x, lim) => NUT.every(k => typeof x[k] === 'number' && x[k] >= lim[k][0] && x[k] <= lim[k][1]);
  const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T12:00:00Z')) && M.addDays(s, 0) === s;
  const text = (s, n) => typeof s === 'string' ? s.trim().slice(0, n) : '';
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const nameTaken = (d, kind, name, but) => { for (const [k, x] of kind === 'meal' ? d.meals : d.foods) { const n = kind === 'meal' ? x.name : x.now.name; if (k !== but && same(n, name)) return { name: n, hidden: d.hidden.has(k) }; } return null; };

  // A list of foods, meals and targets, as plain text. Words or code marks around it do no harm. Throws a sentence for the screen; never returns half a list.
  function readList(raw, d) {
    const a = raw.indexOf('{'), z = raw.lastIndexOf('}'), no = 'That isn’t a food list.'; if (a < 0 || z < a) throw new Error(no);
    const cut = raw.slice(a, z + 1); let o; try { o = JSON.parse(cut); } catch (e) { try { o = JSON.parse(cut.replace(/[\u201C\u201D]/g, '"')); } catch (e2) { throw new Error(no); } }
    if (!o || o.format !== FORMAT) throw new Error(no);
    if (typeof o.v !== 'number' || o.v > 1) throw new Error('This list needs a newer version of the app.');
    const foods = o.foods || [], meals = o.meals || [], stop = why => { throw new Error(why + ', so nothing was loaded.'); }, key = k => typeof k === 'string' && /^[\w-]{1,40}$/.test(k), WORD = { kcal: 'calories', p: 'protein', c: 'carbs', f: 'fat' };
    if (!Array.isArray(foods) || !Array.isArray(meals) || !(foods.length + meals.length || o.target)) throw new Error(no);
    const r = { foods: [], meals: [], target: null, same: 0, changed: [], all: { foods: foods.length, meals: meals.length } }, seen = new Map(), names = { food: new Set(), meal: new Set() };
    const unique = (kind, name, id) => { const low = name.toLowerCase(), t = nameTaken(d, kind, name, id); if (t || names[kind].has(low)) stop('There’s already a ' + kind + ' called ' + name); names[kind].add(low); };
    for (const x of foods) {
      const name = x && text(x.name, 60); if (!name || !key(x.fid) || seen.has(x.fid)) stop(name ? name + ' can’t be read' : 'A food has no name');
      const miss = NUT.find(k => typeof x[k] !== 'number'); if (miss) stop(name + ' has no ' + WORD[miss]); if (!inside(x, LIMIT)) stop('A number for ' + name + ' is too high or too low');
      unique('food', name, x.fid);
      const f = Object.assign({ fid: x.fid, name, brand: text(x.brand, 60) || null, serving: text(x.serving, 40) || '1 serving' }, mapOf(k => tenth(x[k]))), old = d.foods.get(x.fid); seen.set(x.fid, f);
      if (!old) r.foods.push(f); else if (['name', 'brand', 'serving'].concat(NUT).every(k => old.now[k] === f[k])) r.same++; else { r.foods.push(f); r.changed.push(name); }
    }
    const mids = new Set();
    for (const x of meals) {
      const name = x && text(x.name, 60); if (!name || !key(x.mid) || mids.has(x.mid) || !Array.isArray(x.items) || !x.items.length) stop(name ? name + ' can’t be read' : 'A meal has no name'); mids.add(x.mid);
      for (const i of x.items) { if (!i || !(seen.has(i.fid) || d.foods.has(i.fid))) stop(name + ' uses a food that isn’t there'); if (!AMOUNTS.includes(i.n) || !i.n) stop('An amount in ' + name + ' isn’t one of ½, 1, 1½, 2 or 3'); }
      if (new Set(x.items.map(i => i.fid)).size !== x.items.length) stop(name + ' has the same food twice');
      unique('meal', name, x.mid);
      const m = { mid: x.mid, name, items: x.items.map(i => ({ fid: i.fid, n: i.n })) }, old = d.meals.get(x.mid);
      if (!old) r.meals.push(m); else if (old.name === name && JSON.stringify(old.items) === JSON.stringify(m.items)) r.same++; else { r.meals.push(m); r.changed.push(name); }
    }
    if (o.target) {
      const t = o.target; if (!isDay(t.from) || !GOALS.includes(t.goal)) stop('The targets need a start date and a goal of gain, hold or lose');
      const miss = NUT.find(k => typeof t[k] !== 'number'); if (miss) stop('The targets have no ' + WORD[miss]); if (!inside(t, TARGET)) stop('A target is too high or too low');
      r.target = Object.assign({ from: t.from, goal: t.goal, note: text(t.note, 120) || null }, mapOf(k => tenth(t[k])));
      const x = d.targets.filter(t => t.from === r.target.from).pop(); r.sameTarget = !!x && x.goal === r.target.goal && NUT.every(k => x[k] === r.target[k]);      // only the last word for that day counts
    }
    r.only = !foods.length && !meals.length; return r;
  }

  const F = { AMOUNTS, MACROS, NUT, GOALS, LIMIT, TARGET, whole, tenth, derive, targetOf, coming, info, tally, average, lastWeek, copy, sum, buttons, finds, left, number, check, inside, isDay, nameTaken, readList };
  root.FoodModel = F;
  if (typeof module !== 'undefined') module.exports = F;
})(typeof globalThis !== 'undefined' ? globalThis : this);
