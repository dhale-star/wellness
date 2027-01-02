'use strict';
// Food screens. app.js hands over its own building blocks (k), so Food looks and behaves like the rest. Reads and writes only FoodStore.
window.FoodUI = k => {
  const { h, btn, link, sheet, closeSheet, toast, opts, group, once, tile, today, ui } = k, M = HLModel, F = FoodModel, S = FoodStore;
  const AM = { 0: '0', 0.5: '½', 1: '1', 1.5: '1½', 2: '2', 3: '3' }, GOAL = { gain: 'Gain', hold: 'Hold', lose: 'Lose' }, NAMES = { kcal: 'Calories', p: 'Protein', c: 'Carbs', f: 'Fat' };
  const v = { day: null, arrange: false, more: false, shown: null, last: '', at: 0, find: '' };            // find: typed in the search field. day: null is today, otherwise the past day that is open
  let kept = null, rev = -1;
  const d = () => { if (rev !== S.rev) { kept = F.derive(S.events); rev = S.rev; } return kept; };
  const day = () => v.day || today(), fig = x => F.whole(x).toLocaleString('en-CA'), show = (x, key) => (x.est[key] ? '~' : '') + fig(x[key]);
  const long = x => new Date(x + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }), month = x => new Date(x + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');
  const newId = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const fix = (target, set) => S.make('correction', { target, set }), drop = (target, on) => S.make('correction', { target, deleted: on !== false });
  async function save(list, msg, undo) { if (!await S.add(list)) toast('Not stored yet. See the warning at the top.', null, null, true); else if (msg) toast(msg, undo ? 'Undo' : null, undo); }
  const view = (to, more) => { Object.assign(v, { day: null, arrange: false, find: '' }, to); if (!more) v.more = false; k.go('food'); const t = document.querySelector('#app h1'); if (t) t.focus({ preventScroll: true }); };
  // The page may have been open since before 4 am. Then nothing is logged: it shows the new day first.
  const sameDay = () => { if (v.day || v.shown === today()) return true; k.render(); toast('It’s a new day. Tap again.'); return false; };

  const bring = el => { const top = document.querySelector('.top'); window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - (top ? top.getBoundingClientRect().height : 0) - 8); };      // to the top of the screen, below the heading that stays there

  // ---------- logging ----------
  const entriesOf = b => F.info(d(), day()).entries.filter(e => e.kind === b.kind && e.ref === b.ref);
  async function log(b) {
    if (!sameDay()) return;
    const e = S.make('log', { day: day(), at: M.iso(Date.now()), kind: b.kind, ref: b.ref, name: b.name, items: b.items });
    v.last = b.kind + b.ref; v.at = Date.now(); v.find = ''; await save(e, 'Logged ' + b.name, () => save(drop(e.id)));
  }
  function tap(b) {
    if (v.last === b.kind + b.ref && Date.now() - v.at < 700) return;                              // the second half of a double tap
    if (!sameDay()) return; if (entriesOf(b).length) panel(b); else log(b);
  }
  const changed = e => e.items.some((i, n) => e.normal[n] && i.n !== e.normal[n].n), kcalOf = list => list.reduce((a, e) => a + F.sum(e.items).kcal, 0);
  function button(b) {
    const list = entriesOf(b), e = list[0], all = fig(kcalOf(list)) + ' kcal';
    const plain = (b.kind === 'food' ? b.serving + ', ' : '') + fig(b.kcal) + ' kcal', line = !e ? plain : list.length > 1 ? list.length + ' times, ' + all : !changed(e) ? 'Logged, ' + all : e.items.length < 3 ? e.items.map(i => AM[i.n]).join(' and ') + ', ' + all : 'Changed, ' + all;
    // The other look is there too, invisible: a name that needs another line once it is ticked must not push the buttons below it down.
    const look = (on, t, ghost) => h('span', { class: ghost ? 'pick-look ghost' : 'pick-look', 'aria-hidden': ghost ? 'true' : null }, h('span', { class: 'pick-name' }, on ? h('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' }) : null, b.name), h('small', { text: t }));
    return h('button', { type: 'button', class: 'pick over', 'aria-pressed': String(!!e), onclick: () => tap(b) }, look(!!e, line), look(!e, e ? plain : 'Logged, ' + fig(b.kcal) + ' kcal', true));
  }
  // What was logged with one button: the last time, or the one tapped in the list. Every choice is saved as it is tapped.
  function panel(b, one) {
    document.querySelectorAll('.toast').forEach(x => x.remove());      // its Undo would take away what is being changed here
    const list = entriesOf(b), e = one || list[list.length - 1], meal = b.kind === 'meal', start = e.items; let items = e.items.map(i => Object.assign({}, i));
    const total = h('span', { class: 'small muted' }), paints = [], empty = () => items.every(i => !i.n);
    const put = next => { if (next.every((n, x) => n === items[x].n)) return; items = items.map((i, x) => Object.assign({}, i, { n: next[x] })); paint(); save(fix(e.id, { items })); };
    const paint = () => { const s = F.sum(items); total.textContent = fig(s.kcal) + ' kcal, ' + fig(s.p) + ' g protein'; paints.forEach(f => f()); };
    const row = (title, sub, list2, get, set, x) => { const o = opts(list2.map(a => [a, AM[a]]), get, set, 'row'), cal = h('span', { class: 'fig small' }); o.setAttribute('aria-label', title); paints.push(() => { o.paint(); if (x != null) cal.textContent = fig(items[x].n * items[x].kcal) + ' kcal'; });
      return h('div', { class: 'group' }, h('div', { class: 'sum' }, h('h3', null, title, sub ? h('span', { class: 'aside', text: ' ' + sub }) : null), x != null ? cal : null), o); };
    const times = [0.5, 1, 1.5, 2].filter(t => e.normal.every(i => F.AMOUNTS.includes(i.n * t)));
    const rows = [meal && times.length > 1 ? row('Whole meal', '', times, () => times.find(t => items.every((i, x) => i.n === e.normal[x].n * t)), t => put(e.normal.map(i => i.n * t))) : null,
      items.map((i, x) => row(i.name, i.serving, F.AMOUNTS.slice(meal ? 0 : 1), () => items[x].n, n => put(items.map((j, y) => y === x ? n : j.n)), x))];
    const remove = async () => { closeSheet(); await save(drop(e.id), 'Removed', () => save(drop(e.id, false))); };
    sheet(b.name, [h('div', { class: 'col' }, btn('Log another', 'go', () => { closeSheet(); log(b); }, fig(b.kcal) + ' kcal'), h('h3', { class: 'gap', text: list.length > 1 && !one ? 'Change the last one' : 'Change what you logged' }), rows)],
      [h('div', { class: 'foot' }, v.day ? null : link(meal ? 'Change this meal' : 'Change this food', () => { leave(); meal ? mealSheet(b.ref) : foodSheet(b.ref); }), total, h('button', { type: 'button', class: 'link warn', text: 'Remove', onclick: once(remove) }))], { closeText: 'Done', onclose: () => leave() });
    const leave = () => { if (empty()) save(drop(e.id), 'Removed', () => save([fix(e.id, { items: start }), drop(e.id, false)])); };
    paint();
  }

  // ---------- forms ----------
  const search = (text, type, o) => h('input', Object.assign({ type: 'search', placeholder: 'Find a food', 'aria-label': 'Find a food', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'done', value: text, oninput: e => type(e.target.value.trim()), onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } }, o));
  // A half-typed form is kept until it is saved or cancelled, so switching apps loses nothing.
  const draft = { get: key => { try { return JSON.parse(S.meta['draft:' + key] || 'null'); } catch (e) { return null; } }, keep: (key, st) => S.setMeta('draft:' + key, JSON.stringify(st)), drop: key => { if (S.meta['draft:' + key] !== undefined) S.setMeta('draft:' + key, undefined); } };
  const field = (label, st, key, touch, o) => h('label', { class: 'field' }, label, h('input', Object.assign({ type: 'text', autocomplete: 'off', maxlength: '60', value: st[key] || '', oninput: e => { st[key] = e.target.value; touch(); } }, o)));
  const num = { inputmode: 'decimal', maxlength: '8' }, numbers = (st, touch, keys) => (keys || F.NUT).map(x => field(NAMES[x] + (x === 'kcal' ? '' : ' (g)'), st, x, touch, num));
  const read = (st, keys) => Object.fromEntries((keys || F.NUT).map(x => [x, F.number(st[x], x === 'kcal')]));
  const adds = x => { const c = F.check(x); return c.ok ? 'The numbers add up.' : 'Check the numbers: protein, carbs and fat add up to about ' + c.adds.toLocaleString('en-CA') + ' kcal, not ' + fig(x.kcal) + '.'; };
  const error = () => h('p', { class: 'need', role: 'alert' });
  const focus = el => { const i = el.querySelector('input'); if (i) i.focus({ preventScroll: true }); };

  function oneSheet(e) {
    const str = x => x == null ? '' : String(x), st = e ? Object.assign({ name: e.name === 'One-off' ? '' : e.name, day: e.day }, Object.fromEntries(F.NUT.map(x => [x, str(e.items[0][x])]))) : draft.get('one') || { day: day() }, err = error();
    const touch = () => { if (!e) draft.keep('one', st); }, other = st.day !== day();
    const go = once(async () => {
      const x = read(st); if (x.kcal == null) { err.textContent = 'Enter the calories. A guess is fine.'; return; } if (x.kcal < 1 || x.kcal > 6000) { err.textContent = 'Calories should be between 1 and 6,000.'; return; }
      const odd = F.MACROS.find(m => String(st[m] || '').trim() && (x[m] == null || x[m] > 1000)); if (odd) { err.textContent = NAMES[odd] + ' isn’t a number the app can use. Leave it blank if you don’t know.'; return; }
      const name = (st.name || '').trim() || 'One-off', item = Object.assign({ fid: null, name, brand: null, serving: '1 serving', n: 1 }, Object.fromEntries(F.NUT.map(m => [m, x[m] == null ? null : F.tenth(x[m])])));
      closeSheet(); if (e) { await save(fix(e.id, { name, items: [item] }), 'Changed'); return; }
      draft.drop('one'); const n = S.make('log', { day: st.day, at: M.iso(Date.now()), kind: 'one', ref: null, name, items: [item] }); await save(n, 'Logged ' + name, () => save(drop(n.id)));
    });
    focus(sheet(e ? 'Change one-off' : 'One-off', [h('div', { class: 'col' }, other ? h('p', { class: 'note', text: 'Started on ' + long(st.day) + ', and counts for that day.' }) : null, field('Calories, your best guess', st, 'kcal', touch, num), field('What was it? (optional)', st, 'name', touch), h('div', { class: 'three' }, numbers(st, touch, F.MACROS)),
      h('p', { class: 'small muted', text: 'Leave protein, carbs or fat blank and the day’s totals use your usual split, marked ~.' }))], [err, btn(e ? 'Save' : 'Log it', 'go', go)], { onclose: () => { if (!e) draft.drop('one'); } }));
  }

  const key = x => [x.brand, x.serving].concat(F.NUT.map(n => x[n])).join('|');
  function foodSheet(fid, called) {
    const f = fid ? d().foods.get(fid) : null, name = fid ? 'food:' + fid : 'food', from = x => ({ name: x.name, brand: x.brand || '', serving: x.serving, kcal: String(x.kcal), p: String(x.p), c: String(x.c), f: String(x.f), batch: false, n: '' });
    const st = draft.get(name) || (f ? from(f.now) : { batch: false, name: called || '' }), err = error(), line = h('p', { class: 'small muted live2', role: 'status' }), note = h('p', { class: 'small muted' }), box = h('div', { class: 'col' }); st.past = false;
    // Entries that hold exactly the numbers being changed: only those can be part of the same mistake. Just corrected "from today"? Then also the numbers before that.
    const was = f ? key(f.now) : '', prev = f && f.now.from === today() ? f.versions[f.versions.length - 2] : null, wrong = new Set([was].concat(prev && prev.brand === f.now.brand && prev.serving === f.now.serving ? key(prev) : [])), hits = f ? Object.values(d().byDay).flat().filter(e => e.items.some(i => i.fid === fid)) : [], old = hits.filter(e => e.day < today() && e.items.some(i => i.fid === fid && wrong.has(key(i)))), olds = f ? [...new Set(old.flatMap(e => e.items.filter(i => i.fid === fid && wrong.has(key(i))).map(i => fig(i.kcal))))].join(' or ') : '';
    const values = () => { const x = read(st), n = st.batch ? F.number(st.n) : 1; return { x, n, all: F.NUT.every(q => x[q] != null), one: n > 0 ? Object.fromEntries(F.NUT.map(q => [q, F.tenth(x[q] / n)])) : null }; };
    const say = () => { const { x, all, one } = values(); line.textContent = !all ? '' : !F.check(x).ok || !st.batch ? adds(x) : one ? 'One serving: ' + fig(one.kcal) + ' kcal, ' + fig(one.p) + ' g protein, ' + fig(one.c) + ' g carbs, ' + fig(one.f) + ' g fat.' : ''; };
    const touch = () => { draft.keep(name, st); say(); };
    const use = btn('Use from today', 'go', () => done(false)), paint = () => {
      const brands = f ? f.versions.slice().reverse().filter((x, i, a) => a.findIndex(y => key(y) === key(x)) === i) : [];
      box.replaceChildren(...[brands.length > 1 ? group('Brands you’ve used', h('div', { class: 'stack' }, brands.map(x => h('button', { type: 'button', class: 'pick', 'aria-pressed': String(key(x) === was), onclick: () => { Object.assign(st, from(x)); touch(); paint(); } }, h('span', { class: 'pick-name', text: x.brand || x.name }), h('small', { text: fig(x.kcal) + ' kcal, ' + fig(x.p) + ' g protein' }))))) : null,
        field('Name', st, 'name', touch), h('div', { class: 'two' }, field('Brand (optional)', st, 'brand', touch), field('One serving is', st, 'serving', touch, { maxlength: '40', placeholder: '1 scoop' })),
        group('The numbers below are for', opts([[false, 'One serving'], [true, 'A whole batch']], () => !!st.batch, x => { st.batch = x; touch(); paint(); }, 'row')), st.batch ? field('The batch makes this many servings', st, 'n', touch, num) : null, h('div', { class: 'four' }, numbers(st, touch)), line,
        old.length ? group('Which days?', opts([[false, 'From today'], [true, 'Past days too']], () => st.past, x => { st.past = x; words(); }, 'row')) : null, f ? note : null].filter(Boolean)); say(); words(); };
    const words = () => { use.textContent = st.past ? 'Fix past days too' : 'Use from today'; note.textContent = st.past ? 'Only for a mistake, not for a new brand. Corrects the ' + many(old.length, 'time') + ' you logged it with ' + olds + ' kcal before today.' : 'Counts from today. Past days keep their numbers, and meals with this food follow along.'; };
    const done = once(async logIt => {
      const nm = (st.name || '').trim(), taken = nm && F.nameTaken(d(), 'food', nm, fid), { x, n, all, one } = values(), big = st.batch ? 10 : 1;
      err.textContent = !nm ? 'Give it a name.' : taken ? 'You already have a food called ' + taken.name + '.' + (taken.hidden ? ' It’s hidden. Arrange can show it again.' : '') : !all ? 'Fill in all four numbers. 0 is fine.' : st.batch && !(n > 0) ? 'How many servings does the batch make?' : !F.inside(one, F.LIMIT) || x.kcal > 5000 * big || F.MACROS.some(q => x[q] > 1000 * big) ? 'One of the numbers is too high. Check them.' : '';
      if (err.textContent) return;
      const e = S.make('food', Object.assign({ fid: fid || newId('f'), name: nm, brand: (st.brand || '').trim() || null, serving: (st.serving || '').trim() || '1 serving' }, one, { batch: st.batch ? Object.assign({ n }, x) : null, from: today() }));
      const swap = (entry, all2) => fix(entry.id, { items: entry.items.map(i => i.fid === fid && (all2 || wrong.has(key(i))) ? F.copy(e, i.n) : i) });
      const list = [e].concat(hits.filter(h2 => h2.day === today()).map(h2 => swap(h2, true)), st.past ? old.map(h2 => swap(h2)) : []);
      draft.drop(name); closeSheet(); if (!logIt) { await save(list, f ? st.past ? 'Past days fixed too' : 'Changed from today' : 'Saved ' + nm); return; }
      await save(list); await log({ kind: 'food', ref: e.fid, name: nm, items: [F.copy(e, 1)] });
    });
    paint(); const el = sheet(f ? 'Change ' + f.now.name : 'New food', [box], [err, h('div', { class: 'two' }, f ? [btn('Hide this food', '', once(() => { draft.drop(name); return hide(fid, true); })), use] : [btn('Save only', '', () => done(false)), btn('Save and log it', 'go', () => done(true))])], { onclose: () => draft.drop(name) });
    if (!f) focus(el);
  }

  function mealSheet(mid) {
    const m = mid ? d().meals.get(mid) : null, name = mid ? 'meal:' + mid : 'meal', st = draft.get(name) || (m ? { name: m.name, items: m.items.map(i => ({ fid: i.fid, n: i.n })) } : { name: '', items: [] }), err = error(), box = h('div', { class: 'col' });
    st.items = st.items.filter(i => d().foods.has(i.fid)); const touch = () => draft.keep(name, st), sub = h('small'), has = fid => st.items.some(i => i.fid === fid);
    const ids = d().foodIds.filter(x => !d().hidden.has(x) || has(x));
    const words = () => { sub.textContent = many(st.items.length, 'food') + ', ' + fig(st.items.reduce((a, i) => a + i.n * d().foods.get(i.fid).now.kcal, 0)) + ' kcal'; };
    const amounts = h('div', { class: 'col' }), paint = () => { [...picks.children].forEach((b, x) => { const on = has(ids[x]); b.setAttribute('aria-pressed', String(on)); b.querySelector('.tick').hidden = !on; }); words();
      amounts.hidden = !st.items.length; amounts.replaceChildren(h('h3', { text: 'How much of each' }), ...st.items.map(i => { const o = opts([0.5, 1, 1.5, 2, 3].map(a => [a, AM[a]]), () => i.n, a => { i.n = a; touch(); words(); }, 'row'), f = d().foods.get(i.fid).now; o.setAttribute('aria-label', f.name); return h('div', { class: 'group much' }, h('h3', null, f.name, h('span', { class: 'aside', text: f.serving })), o); })); };
    const picks = h('div', { class: 'two' }, ids.map(fid => { const f = d().foods.get(fid).now; return h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false', onclick: () => { if (has(fid)) st.items = st.items.filter(i => i.fid !== fid); else st.items.push({ fid, n: 1 }); touch(); paint(); } }, h('span', { class: 'pick-name' }, h('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' }), f.name), h('small', { text: f.serving })); }));
    const done = once(async () => {
      const nm = (st.name || '').trim(), taken = nm && F.nameTaken(d(), 'meal', nm, mid);
      err.textContent = !nm ? 'Give it a name.' : taken ? 'You already have a meal called ' + taken.name + '.' + (taken.hidden ? ' It’s hidden. Arrange can show it again.' : '') : st.items.length < 2 ? 'Pick at least two foods.' : ''; if (err.textContent) return;
      draft.drop(name); closeSheet(); await save(S.make('meal', { mid: mid || newId('m'), name: nm, items: st.items }), 'Saved ' + nm);
    });
    const go = btn('Save meal', 'go', done); go.append(sub); box.append(field('Name', st, 'name', touch), h('h3', { text: 'Tap the foods in it' }), ids.length > 8 ? search('', q => [...picks.children].forEach((b, x) => { const f = d().foods.get(ids[x]).now; b.hidden = !F.finds(q, f.name + ' ' + (f.brand || '')); })) : '', picks, amounts, m ? h('p', { class: 'small muted', text: 'Counts from the next time you log it.' }) : ''); paint();
    const el = sheet(m ? 'Change ' + m.name : 'New meal', [box], [err, m ? h('div', { class: 'two' }, btn('Hide this meal', '', once(() => { draft.drop(name); return hide(mid, true); })), go) : go], { onclose: () => draft.drop(name) }); if (!m) focus(el);
  }

  // ---------- order ----------
  const order = (list, hidden) => S.make('order', { list, hidden });
  async function hide(id, on) { closeSheet(); const x = d(), h2 = [...x.hidden].filter(y => y !== id), put = z => save(order(x.mealIds.concat(x.foodIds), z)); await save(order(x.mealIds.concat(x.foodIds), on ? h2.concat(id) : h2), on ? 'Hidden' : 'Back on the page', () => put([...x.hidden])); }
  function arrange() {
    const x = d(), row = (ids, id, n, name, edit) => {
      const off = x.hidden.has(id), move = by => { const a = ids.slice(); [a[n], a[n + by]] = [a[n + by], a[n]]; const list = ids === x.mealIds ? a.concat(x.foodIds) : x.mealIds.concat(a); save(order(list, [...x.hidden])); };
      const arrow = (by, word) => h('button', { type: 'button', class: 'btn arrow ' + (by < 0 ? 'up' : 'down'), 'aria-label': 'Move ' + name + ' ' + word, disabled: !ids[n + by], onclick: () => move(by) });
      return h('div', { class: off ? 'arr off' : 'arr' }, h('button', { type: 'button', class: 'link', text: name, onclick: edit }), arrow(-1, 'up'), arrow(1, 'down'), h('button', { type: 'button', class: 'link', text: off ? 'Show' : 'Hide', 'aria-label': (off ? 'Show ' : 'Hide ') + name, onclick: () => save(order(x.mealIds.concat(x.foodIds), off ? [...x.hidden].filter(y => y !== id) : [...x.hidden, id])) }));
    };
    return h('div', { class: 'col' }, h('p', { class: 'small muted', text: 'Tap a name to change it. This is also the order of the buttons. Hidden ones keep their history.' }),
      x.mealIds.length ? h('div', { class: 'day' }, h('h2', { text: 'Meals' }), x.mealIds.map((id, n) => row(x.mealIds, id, n, x.meals.get(id).name, () => mealSheet(id)))) : null, h('div', { class: 'day' }, h('h2', { text: 'Foods' }), x.foodIds.map((id, n) => row(x.foodIds, id, n, x.foods.get(id).now.name, () => foodSheet(id)))));
  }

  // ---------- targets and lists ----------
  function goalSheet(given, saved) {
    const t = given || F.targetOf(d(), today()), st = Object.assign({ goal: t ? t.goal : 'gain', from: given ? given.from : today() }, t ? Object.fromEntries(F.NUT.map(x => [x, String(t[x])])) : {}), err = error(), line = h('p', { class: 'small muted live2', role: 'status' });
    const touch = () => { const x = read(st); line.textContent = F.NUT.every(q => x[q] != null) ? adds(x) : ''; }, first = d().targets.length ? M.monday(today()) : null;
    const go = once(async () => {
      const x = read(st); err.textContent = F.NUT.some(q => x[q] == null) ? 'Fill in all four numbers.' : x.kcal < 800 || x.kcal > 8000 ? 'Calories should be between 800 and 8,000.' : !F.inside(x, F.TARGET) ? 'One of the numbers is too high. Check them.' : !F.isDay(st.from) ? 'Pick a start date.' : first && st.from < first ? 'It can start on ' + month(first) + ' at the earliest. Days before that keep their targets.' : '';
      if (err.textContent) return;
      closeSheet(); const e = S.make('target', Object.assign({ from: st.from, goal: st.goal }, Object.fromEntries(F.NUT.map(q => [q, F.tenth(x[q])])), { note: given && given.note || null, src: given ? 'coach' : 'typed' })); if (saved) saved(); await save(e, st.from > today() ? 'Saved. They start on ' + month(st.from) : 'Targets saved', () => save(drop(e.id)));
    });
    touch(); sheet('Goal and targets', [h('div', { class: 'col' }, given && given.note ? h('p', { class: 'small muted', text: given.note }) : null, group('Goal', opts(F.GOALS.map(g => [g, GOAL[g]]), () => st.goal, g => { st.goal = g; }, 'row')), h('div', { class: 'four' }, numbers(st, touch)), line,
      h('label', { class: 'field' }, 'Starts', h('input', { type: 'date', value: st.from, min: first, oninput: e => { st.from = e.target.value; } })), h('p', { class: 'small muted', text: 'Earlier days are still judged by the targets you had then.' }))], [err, h('div', { class: 'two' }, btn('Paste from coach', '', () => loadSheet()), btn('Save targets', 'go', go))]);
  }
  function loadSheet() {
    const err = error(), area = h('textarea', { 'aria-label': 'List or targets', placeholder: 'Paste it here', rows: '5' }), body = h('div', { class: 'col' }), foot = h('div', { class: 'stack' });
    const look = once(async raw => {
      let r; try { r = F.readList(raw, d()); } catch (e) { err.textContent = e.message; return; }
      if (r.only) { goalSheet(r.target); return; }
      const t = r.target, what = [r.all.foods ? many(r.all.foods, 'food') : '', r.all.meals ? many(r.all.meals, 'meal') : ''].filter(Boolean).join(', ') + (t ? ', and targets from ' + month(t.from) + ': ' + t.goal + ', ' + fig(t.kcal) + ' kcal' : '') + '.', list = [].concat(r.foods.map(f => S.make('food', Object.assign({}, f, { batch: null, from: today() }))), r.meals.map(m => S.make('meal', m)), t && !r.sameTarget ? [S.make('target', Object.assign({}, t, { src: 'list' }))] : []);
      body.replaceChildren(...[h('p', { text: what }), r.same ? h('p', { class: 'small muted', text: (r.same === 1 ? '1 you already have is' : r.same + ' you already have are') + ' left alone.' }) : null, r.changed.length ? h('p', { class: 'note', text: r.changed.length + (r.changed.length === 1 ? ' changes' : ' change') + ' from today: ' + r.changed.join(', ') + '.' }) : null].filter(Boolean));
      foot.replaceChildren(list.length ? btn('Load', 'go', once(async () => { closeSheet(); await save(list, 'Loaded'); })) : h('p', { class: 'small muted', text: 'Nothing new in it.' }));
    });
    body.append(h('p', { class: 'small muted', text: 'Your food list, or targets from your coach. Nothing is saved until you’ve seen what’s in it.' }), area, h('label', { class: 'field' }, 'Or pick the file', h('input', { type: 'file', accept: '.txt,.json,.md,text/plain,application/json', onchange: async e => { const f = e.target.files[0]; if (f) look(await f.text()); } })));
    foot.append(err, btn('Read it', 'go', () => look(area.value))); sheet('Load a list', [body], [foot]);
  }

  // ---------- the page ----------
  const mark = (on, status, msg) => { const e = S.make('day', { day: on, status }); return save(e, msg, () => save(drop(e.id))); };
  const clear = on => save(S.events.filter(e => e.type === 'day' && e.day === on).map(e => drop(e.id)), 'Cleared');
  function totals(x) {
    const t = x.target, cell = n => h('span', { class: 'cell' }, h('small', { text: NAMES[n] }), h('b', { class: 'fig', text: show(x, n) }), h('small', { text: t ? 'of ' + fig(t[n]) + (n === 'kcal' ? '' : ' g') : n === 'kcal' ? 'kcal' : 'g' })), next = v.day ? null : F.coming(d(), today());
    return [h('button', { type: 'button', class: 'totals', onclick: () => goalSheet(), 'aria-label': F.NUT.map(n => NAMES[n] + ' ' + show(x, n) + (t ? ' of ' + fig(t[n]) : '')).join(', ') + '. Goal and targets' }, F.NUT.map(cell), t ? null : h('span', { class: 'wide-cell small', text: 'Set targets' })), next ? h('p', { class: 'small muted', text: 'From ' + long(next.from) + ': ' + next.goal + ', ' + fig(next.kcal) + ' kcal' }) : null];
  }
  function leftLine() {
    const r = F.left(d(), today()); if (!r) return null; const b = r.best;
    const nm = b ? b.name.length > 34 ? b.name.slice(0, 32).trimEnd() + '…' : b.name : ''; const [bold, rest] = r.say === 'over' ? ['Target reached.', ''] : r.say === 'on' ? ['On target.', ''] : r.protein ? [fig(r.kcal) + ' kcal left, ' + fig(r.p) + ' g protein to go.', b ? nm + ' adds ' + fig(b.p) + ' g for ' + fig(b.kcal) + ' kcal.' : ''] : [fig(r.kcal) + ' kcal left.', b ? nm + ' would cover it.' : ''];
    return h('p', { class: 'leftline', role: 'status' }, h('b', { text: bold }), rest ? ' ' + rest : '');
  }
  function pastLine(x) {
    const two = (a, b) => h('div', { class: 'opts' }, a, b), line = (t, ...more) => h('div', { class: 'leftline plain' }, h('span', { text: t }), more);
    if (x.state === 'partial') return line('Looks partial, so it isn’t in your averages.', link('That was everything', () => mark(x.day, 'all', 'Counted as a whole day')));
    if (x.state === 'blank') return line('Nothing logged on this day.', two(link('Ate about half', () => mark(x.day, 'half', 'Marked as about half')), link('I didn’t log', () => mark(x.day, 'none', 'Marked as not logged'))));
    if (x.state === 'half' || x.state === 'none') return line(x.state === 'half' ? 'Marked as about half.' : 'Marked as not logged.', link('Clear', () => clear(x.day)));
    return x.mark === 'all' && x.target && x.kcal * 3 < x.target.kcal * 2 ? line('You said this was everything.', link('Clear', () => clear(x.day))) : null;
  }
  function pastRows() {
    const x = d(), t = today(), n = F.tally(x, t), w = F.lastWeek(x, t); if (!n) return null;
    const words = i => i.state === 'none' ? 'You didn’t log' : i.state === 'blank' ? 'Nothing logged' : i.unknown ? 'About half' : show(i, 'kcal') + ' kcal, ' + show(i, 'p') + ' g protein' + (i.state === 'half' ? '. About half' : i.state === 'partial' ? '. Looks partial' : ''), list = [];
    for (let a = 1; a <= (v.more ? 28 : 7); a++) { const q = M.addDays(t, -a); if (q < x.first) break; const i = F.info(x, q), name = new Date(q + 'T12:00:00').toLocaleDateString('en-CA', a < 7 ? { weekday: 'long' } : { weekday: 'long', month: 'short', day: 'numeric' });
      list.push(h('div', { class: 'dayrow' }, h('button', { type: 'button', class: 'rowbtn', onclick: () => view({ day: q }, true) }, name, h('span', { class: 'small muted', text: words(i) })), i.state === 'partial' ? link('That was everything', () => mark(q, 'all', 'Counted as a whole day')) : null)); }
    const avg = !w ? null : w.n < 3 ? 'Last week: ' + (w.n ? 'only ' + many(w.n, w.half ? 'day' : 'complete day') : 'no complete days') + ', too few for an average.' : 'Last week: ' + show(w, 'kcal') + ' kcal, ' + show(w, 'p') + ' g protein, ' + show(w, 'c') + ' g carbs, ' + show(w, 'f') + ' g fat a day, over ' + w.n + (w.half ? ' days.' : ' complete days.');
    return h('div', { class: 'day' }, h('div', { class: 'dayhead' }, h('h2', { text: v.more ? 'Last 28 days' : 'Last 7 days' }), h('span', { class: 'small muted', text: n.of < 28 ? 'Logged ' + n.logged + ' of ' + many(n.of, 'day') : 'Logged ' + n.logged + ' of the last 28' })), avg ? h('p', { class: 'small muted avg', text: avg }) : null, list,
      M.addDays(t, -7) > x.first ? h('button', { type: 'button', class: 'link', text: v.more ? 'Show 7 days' : 'Show 28 days', onclick: () => { v.more = !v.more; k.render(); } }) : null);
  }
  // Everything logged on the open day, the newest first. A meal shows its foods.
  function ate(x) {
    if (!x.entries.length) return null;
    const amount = i => i.n === 1 ? '' : AM[i.n] + ' × ', rows = x.entries.slice().reverse().map(e => {
      const t = F.sum(e.items), est = e.items.some(i => i.n && F.MACROS.some(m => i[m] == null)), what = e.kind === 'one' ? '' : e.kind === 'food' ? amount(e.items[0]) + e.items[0].serving : e.items.filter(i => i.n).map(i => amount(i) + i.name).join(', ');
      const again = () => { const b = F.buttons(d(), true).find(b => b.kind === e.kind && b.ref === e.ref); if (b) panel(b, e); };
      return h('div', { class: 'dayrow' }, h('button', { type: 'button', class: 'rowbtn', onclick: () => e.kind === 'one' ? oneSheet(e) : again() }, e.name, h('span', { class: 'small muted', text: (v.day ? '' : k.clock(Date.parse(e.at)) + ', ') + fig(t.kcal) + ' kcal, ' + (est ? 'macros estimated' : fig(t.p) + ' g protein') }), what ? h('span', { class: 'small muted', text: what }) : null),
        h('button', { type: 'button', class: 'link', text: 'Remove', 'aria-label': 'Remove ' + e.name, onclick: () => save(drop(e.id), 'Removed', () => save(drop(e.id, false))) }));
    });
    return h('div', { class: 'day ate' }, h('div', { class: 'dayhead' }, h('h2', { tabindex: '-1', text: v.day ? 'That day' : 'Ate today' }), h('button', { type: 'button', class: 'link jump', text: 'Back up', onclick: () => window.scrollTo(0, 0) })), rows);
  }
  const broken = () => h('div', { class: 'banner', role: 'alert' }, h('h2', { text: 'Your food can’t be read right now' }), h('p', { class: 'small', text: 'It’s most likely still there. Trying again every few seconds. Everything else in Wellness works as usual.' }), btn('Try again', '', () => S.load()));
  function page() {
    if (!S.loaded) return broken();
    v.shown = today(); if (v.day && (v.day >= today() || v.day < M.addDays(today(), -28))) v.day = null;
    if (v.arrange) return arrange();
    const x = d(), i = F.info(x, day()), all = F.buttons(x, true), meals = all.filter(b => b.kind === 'meal'), foods = all.filter(b => b.kind === 'food'), arr = () => link('Arrange', () => view({ arrange: true })), n = i.entries.length;
    if (!x.foods.size && !x.first) return h('div', { class: 'card panel' }, h('h2', { text: 'Set up your foods' }), h('p', { class: 'small muted', text: 'Load the list made from your MacroFactor export. It brings your foods, meals and targets, and stays on this phone.' }), btn('Load my list', 'go', loadSheet), btn('Add foods one by one', '', () => foodSheet()), h('p', { class: 'small muted', text: 'Coming from another phone? Settings, Restore from an export brings everything back.' }));
    const part = (name, list) => { const head = h('div', { class: 'parthead' }, h('h2', { text: name })), two = h('div', { class: 'two' }, list.map(button)); return { list, head, two, el: h('div', { class: 'part' }, head, two) }; }, parts = [part('Meals', meals), part('Foods', foods)], none = h('div', { class: 'col' });
    (meals.some(b => !b.off) ? parts[0] : parts[1]).head.append(arr());
    // Only hides and shows what is there, so the field keeps its keyboard. While something is typed, single foods come first and hidden ones are found too.
    const filter = q => {
      v.find = q; let found = 0;
      parts.forEach((p, a) => { let on = 0; p.list.forEach((b, c) => { const yes = q ? F.finds(q, b.name + ' ' + (b.brand || '')) : !b.off; p.two.children[c].hidden = !yes; on += yes; }); found += on; p.el.hidden = !on && (!!q || !a); p.el.classList.toggle('last', !!q && !a); });
      none.hidden = !q || found > 0; none.replaceChildren(...(none.hidden ? [] : [h('p', { class: 'small muted', text: 'Nothing called “' + q + '” in your list.' }), btn('Add it as a new food', '', () => foodSheet(null, q))]));
    };
    // The results need the room above the keyboard: the field goes to the top of the screen, and the page stays long enough for that while it is used.
    const col = h('div', { class: 'col' }), up = () => { if (document.activeElement === field_) bring(row); };
    const field_ = search(v.find, filter, { onfocus: () => { col.classList.add('long'); field_.select(); up(); setTimeout(up, 350); } }), row = h('div', { class: 'find' }, field_, n ? h('button', { type: 'button', class: 'link jump', text: (v.day ? 'That day' : 'Ate today') + ' (' + n + ')', onclick: () => { bring(document.querySelector('.ate')); document.querySelector('.ate h2').focus({ preventScroll: true }); } }) : null);
    col.append(...[totals(i), v.day ? pastLine(i) : leftLine(), h('div', { class: 'three' }, btn('One-off', '', () => { if (sameDay()) oneSheet(); }), btn('New food', '', () => foodSheet()), btn('New meal', '', () => mealSheet())), row, parts.map(p => p.el), none].flat(2).filter(Boolean)); filter(v.find);
    return h('div', { class: 'cols food' }, col, h('div', { class: 'col' }, ate(i), v.day ? null : pastRows()));
  }

  // The day's calories as a thin line: blue, turning green over the second half, all green at the target, amber from a tenth over it. The words above it say the same.
  let was = null;
  function bar(part) {
    const look = a => ({ width: Math.min(a, 1) * 100 + '%', backgroundColor: a > 1.1 ? 'var(--warn)' : 'color-mix(in oklab, var(--done) ' + Math.round(Math.min(1, Math.max(0, a * 2 - 1)) * 100) + '%, var(--blue))' }), fill = h('span'); Object.assign(fill.style, look(part));
    if (was !== null && was !== part && fill.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) fill.animate([look(was), look(part)], { duration: 600, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });      // moves on from where he last saw it
    was = part; return h('span', { class: 'kcalbar', 'aria-hidden': 'true' }, part > 0 ? fill : null);
  }

  // ---------- what the rest of the app shows ----------
  const entries = n => many(n, 'food entry', 'food entries');
  return {
    page, load: loadSheet, entries,
    enter: () => { Object.assign(v, { day: null, arrange: false, more: false, find: '' }); },
    head: () => v.arrange ? { title: 'Arrange', back: '‹ Food', go: () => view({}) } : v.day ? { title: 'Food', back: '‹ Back to today’s food', go: () => view({}, true), date: long(v.day) } : { title: 'Food', back: '‹ Today', go: null },
    tile: () => {
      const x = S.loaded ? F.info(d(), today()) : null, t = x && x.target, el = tile('Food', '', [!x ? 'Can’t be read right now' : x.entries.length ? show(x, 'kcal') + (t ? ' of ' + fig(t.kcal) : '') + ' kcal, ' + show(x, 'p') + ' g protein' : d().foods.size ? 'Nothing logged yet today' : 'Set up your foods'], () => { v.day = null; v.arrange = false; v.find = ''; k.open('food'); });
      if (t) el.append(bar(x.kcal / t.kcal)), el.classList.add('barred'); return el;
    },
    // Targets that came with the week's plan. Already saved, or not readable: nothing to ask.
    offer: (raw, gone) => {
      let r; try { r = F.readList(raw, d()); } catch (e) { r = null; } if (!r || !r.target || r.sameTarget) { setTimeout(gone); return null; }
      const t = r.target; return h('div', { class: 'card panel ask' }, h('h3', { text: 'New food targets from your coach' }), h('p', { class: 'small muted', text: GOAL[t.goal] + ', ' + fig(t.kcal) + ' kcal, ' + fig(t.p) + ' g protein, from ' + month(t.from) + (t.note ? '. ' + t.note : '') }), h('div', { class: 'two' }, btn('Look at them', 'go', () => goalSheet(t, gone)), btn('Not now', '', () => { gone(); toast('Left as they were. Load the plan again to see them'); })));
    },
    // Yesterday only, and only while nothing at all is known about it.
    ask: () => {
      if (!S.loaded) return null; const x = d(), y = M.addDays(today(), -1); if (!x.first || y < x.first || F.info(x, y).state !== 'blank') return null;
      return h('div', { class: 'card panel ask' }, h('h3', { text: 'No food logged yesterday.' }), h('div', { class: 'three' }, btn('Fill it in', '', () => { k.open('food'); view({ day: y }); }), btn('Ate about half', '', () => mark(y, 'half', 'Yesterday: about half')), btn('I didn’t log', '', () => mark(y, 'none', 'Yesterday: not logged'))));
    },
    settings: () => h('div', { class: 'card' }, h('h2', { text: 'Food' }), h('p', { class: 'small muted', text: S.loaded ? entries(S.count) + ' on this phone.' : 'Can’t be read right now.' }), S.loaded ? [btn('Goal and targets', '', () => goalSheet()), btn('Arrange', '', () => { ui.tab = 'log'; view({ arrange: true }); }), btn('Load a list', '', loadSheet)] : null)
  };
};
