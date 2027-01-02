'use strict';
// Every question the app asks, in one place: the screens read their wording from here, and the same wording is stored in the log.
// Change a wording or a scale here and the log gets a new entry with the date it changed. Never reuse a key for a different question.
(function (root) {
  const score = { kind: 'score', min: 1, max: 5 }, pick = (options, many) => Object.assign({ kind: many ? 'several' : 'one', options }), num = (unit, min, max) => ({ kind: 'number', unit, min, max }), text = { kind: 'text' };
  const C = {
    STAGE: { tight: ['Tightness only', 'No head pain'], mild: ['Mild', 'Can function normally'], moderate: ['Moderate', 'Slows me down'], severe: ['Severe', 'Can’t function'] },
    SIDE: [['left', 'Left'], ['right', 'Right'], ['both', 'Both']],
    REASON: [['headache', 'Headache'], ['neck', 'Neck or traps'], ['other', 'Other']],
    RELIEF: [['none', 'None'], ['some', 'Some'], ['most', 'Most'], ['all', 'All'], ['asleep', 'Was asleep']],
    CORE: [['noise', 'Noise bothers me'], ['light', 'Light bothers me'], ['nausea', 'Nausea'], ['activity', 'Worse with activity']],
    // One entry per group on the longer list: key, title, choices.
    FULL: [
      ['feel', 'Feels like', [['pressing', 'Pressing'], ['pulling', 'Pulling'], ['throbbing', 'Throbbing'], ['stabbing', 'Stabbing']]],
      ['where', 'Where', [['eye', 'Eye'], ['forehead', 'Forehead'], ['temple', 'Temple'], ['back', 'Back of head'], ['neck', 'Neck']]],
      ['body', 'Neck, senses and stomach', [['neckturn', 'Worse turning my neck'], ['smell', 'Smells bother me'], ['scalp', 'Scalp sore to touch'], ['vomit', 'Vomiting'], ['dizzy', 'Dizziness']]],
      ['nerve', 'Vision and nerve signs', [['zigzag', 'Zigzags or flashing'], ['blind', 'Blind spots'], ['tingle', 'Tingling'], ['numb', 'Numbness'], ['speech', 'Trouble speaking']]],
      ['eyenose', 'Eye or nose, on the painful side', [['water', 'Watery eye'], ['red', 'Red eye'], ['droop', 'Droopy lid'], ['stuffy', 'Stuffy nose']]],
      ['act', 'Behaviour', [['still', 'Need to lie still'], ['restless', 'Can’t stay still']]],
      ['early', 'Before it started, did you notice', [['yawn', 'Yawning'], ['crave', 'Food cravings'], ['tired', 'Tiredness'], ['focus', 'Trouble concentrating'], ['irritable', 'Irritability'], ['blur', 'Blurred vision']]]
    ],
    AFTER: [['drained', 'Drained'], ['foggy', 'Foggy'], ['stiff', 'Stiff neck']],
    PLACE: [['home', 'Home'], ['office', 'Office'], ['both', 'Both'], ['off', 'Not working']],
    WORK: [['0-2', '0–2'], ['3-5', '3–5'], ['6-8', '6–8'], ['9+', '9+']],
    GAME: [['0', '0'], ['1-2', '1–2'], ['3-4', '3–4'], ['5+', '5+']],
    GRADE: [['none', 'None'], ['mild', 'Mild'], ['moderate', 'Moderate'], ['severe', 'Severe']],
    KIND: [['treatment', 'Treatment from a doctor'], ['setup', 'Setup or habit']],
    // WHO-5, official English wording and order. (c) World Health Organization, CC BY-NC-SA 3.0 IGO. Do not edit.
    WHO: [[5, 'All of the time'], [4, 'Most of the time'], [3, 'More than half of the time'], [2, 'Less than half of the time'], [1, 'Some of the time'], [0, 'At no time']]
  };
  // The first day that the morning check is answered here, and the Monday of the first week that the weekly check-in is. Earlier ones belong to the
  // training tracker: handing it a half-filled day or week would blank what is already there. If the move happens later, change both before publishing.
  const START = '2027-01-01', WEEK_START = '2026-12-28';
  const MORNING = '1 = worst, 5 = best, except where marked.', WEEK = 'Saturday or Sunday morning: after the bathroom, before food or training. Same day, same tape, same spots every week.';
  const WHO = 'Please indicate for each of the five statements which is closest to how you have been feeling over the last two weeks.';
  const HOW = ['Arm: left, flexed, around the biggest point.', 'Chest: around the nipple line, arms down, after a normal breath out.', 'Waist: around the navel, relaxed, after a normal breath out.', 'Thigh: left, standing, halfway between the hip crease and the top of the kneecap.', 'Tape snug on the skin, not pressing in. Skip a field rather than guess.'];
  const stages = Object.entries(C.STAGE).map(([k, v]) => [k, v[0] + ': ' + v[1].charAt(0).toLowerCase() + v[1].slice(1)]);
  const q = (key, label, scale, more) => Object.assign({ key, text: label, heading: '', help: '', scale }, more);
  const old = { since: true }; // asked in the same words since Headache Log 1.0.0, so its start is the first answer in the log
  const m = { heading: MORNING, start: START }, d = { start: START }, w = { heading: WEEK, help: HOW.join('\n'), start: WEEK_START }, who = { heading: WHO };
  const LIST = [
    q('morning.sleep_q', 'Sleep quality', score, m),
    // About the night before that morning, like sleep quality. 0 is an answer (slept through), never "empty". It stays in Wellness: the tracker has no such question.
    q('morning.wakeups', 'Times woken up', { kind: 'score', min: 0, max: 5, anchors: [[0, 'Slept through'], [5, '5 or more']] }, { help: 'Wake-ups that mattered last night, whatever the reason. Your Watch can help you judge. 0 = slept through.', start: START }),
    q('morning.rested', 'Rested', score, m), q('morning.sore', 'Soreness (5 = very sore)', score, m), q('morning.stress', 'Stress (5 = very stressed)', score, m), q('morning.mot', 'Motivation', score, m),
    // On the days there is one. The week's average stands in for the weekly check-in's own question (weekWeight in model.js).
    q('morning.bw_kg', 'Bodyweight (kg), if you weighed yourself', num('kg', 30, 250), { help: 'After the bathroom, before food. A few mornings a week is enough.', start: START }),
    q('morning.act_min', 'Walk / cardio (min)', num('min', 0, 1440), d), q('morning.sleep_h', 'Sleep hours (only if your Watch missed last night)', num('h', 0, 16), d), q('morning.z2_min', 'Zone 2 session (min)', num('min', 0, 1440), d),
    q('morning.note', 'Note', text, { help: 'Anything unusual: sleep, child, work, illness', start: START }),
    q('weekly.bw_kg', 'Bodyweight (kg)', num('kg', 30, 250), w), q('weekly.arm_l_cm', 'Left arm (cm)', num('cm', 10, 80), w), q('weekly.chest_cm', 'Chest (cm)', num('cm', 40, 200), w), q('weekly.waist_cm', 'Waist (cm)', num('cm', 40, 200), w), q('weekly.thigh_l_cm', 'Left thigh (cm)', num('cm', 20, 120), w),
    q('weekly.note', 'Anything worth knowing', text, { help: 'Illness, travel, a rough week, wins', start: WEEK_START }),
    q('bedtime.grade', 'Worst headache, even if it was brief', pick(C.GRADE), old),
    q('bedtime.tight', 'Worst neck or trap tightness, before any painkiller helped', { kind: 'score', min: 0, max: 10, anchors: [[0, 'Nothing'], [3, 'Noticeable'], [5, 'Distracting'], [7, 'Hard to ignore'], [10, 'The worst I’ve had']] }, old),
    q('bedtime.side', 'Which side', pick(C.SIDE), old), q('bedtime.after', 'Day after the {worst} one: how did you feel?', pick(C.AFTER.concat([['none', 'Normal']]), true), old),
    q('bedtime.place', 'Where you worked', pick(C.PLACE), old), q('bedtime.work', 'Hours sitting for work, commute included', pick(C.WORK), old), q('bedtime.game', 'Hours sitting for gaming or evening PC', pick(C.GAME), old),
    q('bedtime.mood', 'Overall, how was your mood today?', score, { help: '1 = worst, 5 = best. Leave it blank to skip.' }),
    q('bedtime.note', 'Anything unusual? (optional)', text, Object.assign({ help: 'Sick, travelling, slept awkwardly…' }, old)),
    q('episode.stage', 'How is it now?', pick(stages), old), q('episode.side', 'Side', pick(C.SIDE), old), q('episode.woke', 'Woke up with it', pick([['true', 'Yes'], ['false', 'No']]), old),
    q('symptoms.worst', 'Worst pain, 1 to 10', { kind: 'score', min: 1, max: 10 }, old), q('symptoms.core', 'What came with it', pick(C.CORE.concat([['none', 'None of these']]), true), old),
    ...C.FULL.map(([k, title, list]) => q('symptoms.' + k, title, pick(list, true), old)),
    q('symptoms.note', 'Notes', text, Object.assign({ help: 'Anything else you noticed' }, old)), q('relief.value', '{dose}: relief after 2 hours', pick(C.RELIEF), old), q('dose.reason', 'What for', pick(C.REASON), old),
    q('marker.text', 'What changed', text, Object.assign({ help: 'New chair, new prescription…' }, old)), q('marker.kind', 'Kind', pick(C.KIND), old),
    ...['I have felt cheerful and in good spirits', 'I have felt calm and relaxed', 'I have felt active and vigorous', 'I woke up feeling fresh and rested', 'My daily life has been filled with things that interest me'].map((x, i) => q('who5.' + (i + 1), x, pick(C.WHO), who))
  ];
  const by = Object.fromEntries(LIST.map(x => [x.key, x]));
  const TYPE = { episode: ['episode_start', 'episode_stage', 'episode_reopen'] };
  const same = (a, b) => JSON.stringify([a.text, a.heading, a.help, a.scale]) === JSON.stringify([b.text, b.heading, b.help, b.scale]);
  // The wording entries the log still lacks: new questions, changed ones, and ones no longer asked.
  function missing(events, today, dayOf) {
    const now = new Map(), out = []; for (const e of events.slice().sort((a, b) => a.ms - b.ms)) if (e.type === 'question') now.set(e.key, e);
    for (const x of LIST) {
      const have = now.get(x.key); if (have && !have.retired && same(have, x)) continue;
      let from = x.start > today ? x.start : today;
      if (!have && x.since) { const t = x.key.split('.')[0], types = TYPE[t] || [t]; for (const e of events) if (types.includes(e.type)) { const day = e.day || dayOf(e.at || e.logged); if (day > '2000' && day < from) from = day; } }
      out.push({ key: x.key, text: x.text, heading: x.heading, help: x.help, scale: x.scale, from });
    }
    for (const [key, e] of now) if (!by[key] && !e.retired) out.push({ key, text: e.text, heading: e.heading, help: e.help, scale: e.scale, from: today, retired: true });
    return out;
  }
  root.WellQ = Object.assign({ START, WEEK_START, LIST, by, missing, HOW, label: k => by[k].text, help: k => by[k].help }, C);
  if (typeof module !== 'undefined') module.exports = root.WellQ;
})(typeof globalThis !== 'undefined' ? globalThis : this);
