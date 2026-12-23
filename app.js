'use strict';
// بيتنا: كل ضغطة تُحفظ في الجوال فورًا، ثم تُرسل إلى الجدول في الخلفية.
const VERSION = '1.0';
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const DEMO = window.DEMO || null;

// ---------- التخزين في الجوال ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('bt_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bt_' + k, JSON.stringify(v)); } catch (e) {} },
  wipe() { try { Object.keys(localStorage).filter((k) => k.startsWith('bt_')).forEach((k) => localStorage.removeItem(k)); } catch (e) {} }
};
let me = store.get('me', null);               // {url, token, who, vapid}
let db = store.get('db', {}), queue = store.get('queue', []), pos = store.get('pos', { rev: 0, epoch: '' });
let prefs = Object.assign({ theme: 'ward', mode: 'auto', size: 29, band: 1, lock: '', dk: {} }, store.get('prefs', {}));
let view = 'home', ui = { sub: 'ours', stock: 'buy', learn: 'words', w: 0, q: 0, pick: -1, later: [], room: '', wv: 'hub', dk: 'm', dki: 0, dkn: 0, ctr: 'ist' };
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = setTimeout(flush, 120); }
function flush() { clearTimeout(saveT); store.set('db', db); store.set('queue', queue); store.set('pos', pos); }
addEventListener('pagehide', flush);
const setPref = (o) => { Object.assign(prefs, o); store.set('prefs', prefs); };

const rows = (t) => Object.values(db[t] || {});
const row = (t, id) => (db[t] || {})[id];
const val = (id, d) => (row('settings', id) || {}).value ?? d;
const isPar = () => me.who !== 'helper';
const person = (id) => row('people', id) || { name: {} };
const lang = () => (me ? person(me.who).lang : prefs.lang) || 'ar';
const S = () => T[lang()] || T.ar;
const loc = (o) => (o ? o[lang()] || o.en || o.ar || o.om || o.am || '' : '');
const ar = (o) => (o ? o.ar || loc(o) : '');

function put(t, r, quiet) {
  const old = row(t, r.id), n = { ...(old || {}), ...r, ts: Math.max(Date.now(), ((old && old.ts) || 0) + 1) };
  db[t] = db[t] || {};
  if (n.deleted) delete db[t][n.id]; else db[t][n.id] = n;
  queue = queue.filter((q) => !(q.t === t && q.row.id === n.id)); queue.push({ t, row: n });
  persist(); if (!quiet) render(); syncSoon();
}

// ---------- المزامنة ----------
async function api(o, ms) {
  if (DEMO) return { rev: 1, epoch: 'demo', same: 1 };
  const c = new AbortController(), k = setTimeout(() => c.abort(), ms || 30000);
  try {
    // نوع النص العادي يتجنب طلبًا إضافيًا من المتصفح
    const r = await fetch(o.url || me.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: me && me.token, ...o, url: undefined }), signal: c.signal });
    return await r.json();
  } finally { clearTimeout(k); }
}
let busy = false, again = false, syncT = 0, offline = false;
function syncSoon(ms) { clearTimeout(syncT); syncT = setTimeout(sync, ms ?? 350); }
async function sync() {
  if (!me || DEMO) return; if (busy) { again = true; return; } busy = true;
  const sent = queue.slice(0, 150); let changed = false;
  try {
    const r = await api({ a: 'sync', since: pos.rev, epoch: pos.epoch, ops: sent });
    if (r.err === 'auth') { signedOut(); return; } if (r.err) throw new Error(r.err);
    const sentTs = new Map(sent.map((q) => [q.t + q.row.id, q.row.ts]));
    queue = queue.filter((q) => sentTs.get(q.t + q.row.id) !== q.row.ts);
    if (offline) { offline = false; changed = true; }
    if (!r.same) {
      if (r.full) db = {};
      const waiting = new Set(queue.map((q) => q.t + q.row.id));
      for (const t in r.data) { db[t] = db[t] || {}; for (const x of r.data[t]) { if (waiting.has(t + x.id)) continue; if (x.deleted) delete db[t][x.id]; else db[t][x.id] = x; changed = true; } }
      if (r.full) queue.forEach((q) => { db[q.t] = db[q.t] || {}; if (!q.row.deleted) db[q.t][q.row.id] = { ...(db[q.t][q.row.id] || {}), ...q.row }; });
      if (r.vapid && me.vapid !== r.vapid) { me.vapid = r.vapid; store.set('me', me); }
    }
    pos = { rev: r.rev, epoch: r.epoch }; persist();
    if (queue.length) again = true;
  } catch (e) { if (!offline) { offline = true; changed = true; } }
  finally { busy = false; }
  if (changed) render(true);
  if (again) { again = false; if (!offline) syncSoon(50); }
}
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 15000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync(); dayCheck(); maybeLock(); autoCity(); } else { flush(); hiddenAt = Date.now(); } });
addEventListener('online', () => sync());
let shownDay = today(), hiddenAt = 0;
function dayCheck() { if (today() !== shownDay) { shownDay = today(); ui.later = []; render(); } }
setInterval(dayCheck, 60000);

function signedOut() { store.wipe(); store.set('prefs', prefs); me = null; db = {}; queue = []; pos = { rev: 0, epoch: '' }; render(); }

// ---------- الشكل ----------
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const r = document.documentElement, dark = prefs.mode === 'dark' || (prefs.mode === 'auto' && mq.matches);
  r.dataset.theme = THEMES[prefs.theme] ? prefs.theme : 'ward'; r.dataset.mode = dark ? 'dark' : 'light';
  r.lang = lang(); r.dir = lang() === 'ar' ? 'rtl' : 'ltr';
  requestAnimationFrame(() => { const m = $('meta[name=theme-color]'); if (m) m.content = getComputedStyle(document.body).backgroundColor; });
}
mq.addEventListener('change', applyTheme);
function toast(s) { const t = $('#toast'); t.textContent = s; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }

// ---------- الحسابات ----------
const rest = () => val('rest', []);
function dayTasks() {
  const d = today(), logs = rows('log');
  return rows('tasks').map((t) => ({ t, s: taskState(t, d, logs, rest()) })).filter((x) => x.s).sort((a, b) => (a.t.slot - b.t.slot) || (a.t.sort - b.t.sort));
}
const unread = () => rows('msgs').filter((m) => m.kind !== 'cheer' && !m.seen && m.from !== me.who && (m.to === me.who || (m.to === 'parents' && isPar())));
const buyList = () => rows('stock').filter((s) => s.level > 0).sort((a, b) => b.level - a.level || a.sort - b.sort);
const wid = (k, w) => (w || me.who) + '|' + today() + '|' + k;
const wn = (k) => (row('worship', wid(k)) || {}).n || 0;
const setW = (k, n, q) => put('worship', { id: wid(k), who: me.who, date: today(), key: k, n }, q);
const myTimes = () => { const p = person(me.who); return prayerTimes(p.lat || 21.4858, p.lon || 39.1925, today()); };

// ---------- الرسم ----------
let dirty = false;
function render(bg) {
  const a = document.activeElement;
  // لا نعيد الرسم أثناء الكتابة أو القراءة إذا جاء التغيير من الخلفية
  if (bg && ((a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $('#app').contains(a)) || view === 'quran' || (view === 'worship' && ui.wv !== 'hub'))) { dirty = true; return; }
  dirty = false; applyTheme();
  const app = $('#app'), old = $('main', app), key = view + ui.sub + ui.stock + ui.learn + ui.wv, top = old && old.dataset.k === key ? old.scrollTop : 0;
  app.innerHTML = me ? (DEMO ? demoBar() : '') + V[view]() + (NAVLESS[view] || (view === 'worship' && ui.wv !== 'hub') ? '' : nav()) : V.login();
  const m = $('main', app); if (m) { m.dataset.k = key; m.scrollTop = top; }
  if (view === 'quran' && me) openMushaf();
}
const NAVLESS = { quran: 1, surahs: 1, msgs: 1, settings: 1 };
function nav() {
  const L = S(), c = ['k', 'w', 'l', 'h', 'b'];
  const it = isPar() ? [['home', 'home', 'البيت'], ['tasks', 'list', 'المهام'], ['stock', 'jar', 'المخزون'], ['worship', 'pray', 'العبادة']] : [['today', 'sun', L.today], ['nstock', 'jar', L.stock], ['learn', 'book', L.learn], ['worship', 'pray', L.worship]];
  return `<nav>${it.map(([v, i, n], x) => `<button class="${c[x]}" data-a="go" data-v="${v}" ${view === v ? 'aria-current="page"' : ''}>${svg(i)}<span>${n}</span></button>`).join('')}</nav>`;
}
const offBar = () => (offline ? `<div class="off">${S().offline}</div>` : '');
const demoBar = () => `<div class="demo" dir="rtl"><span class="grow">تجربة بجوال:</span>${['abu', 'um', 'helper'].map((w) => `<button data-a="as" data-v="${w}" aria-pressed="${me.who === w}">${esc(ar(person(w).name))}</button>`).join('')}</div>`;
const head = (title, to, extra) => `<div class="head">${`<button class="icon plain" data-a="go" data-v="${to}" aria-label="${S().prev}">${svg(lang() === 'ar' ? 'back' : 'backl', 24, 2.5)}</button>`}<h1 class="grow" style="font-size:22px">${title}</h1>${extra || ''}</div>`;
const chk = (on) => `<span class="check ${on ? 'on' : ''}">${svg('check', 18, 3)}</span>`;
const sw = (a, on, t, sub) => `<button type="button" class="switch" data-a="${a}" aria-pressed="${!!on}"><span class="grow stack"><span>${t}</span>${sub ? `<span class="xs dim">${sub}</span>` : ''}</span><i></i></button>`;

const V = {
  login() {
    const web = !matchMedia('(display-mode: standalone)').matches && !navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent);
    return `<main style="justify-content:center;gap:20px"><div style="text-align:center"><img src="icon-192.png" width="96" height="96" alt="" style="border-radius:22px"><h1 style="margin-top:12px">بيتنا</h1></div>
    ${web ? `<div class="box b tint stack" style="gap:8px"><b>أضف التطبيق إلى الشاشة الرئيسية أولًا</b><span class="s">${ios ? 'في Safari: زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». افتحه من هناك، ثم ألصق رمزك.' : 'في Chrome: القائمة ⋮، ثم «إضافة إلى الشاشة الرئيسية» أو «تثبيت». افتحه من هناك، ثم ألصق رمزك.'}</span></div>` : ''}
    <form data-f="login" class="stack" style="gap:12px"><label>رمز الدخول<input id="code" name="code" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ألصق الرمز هنا"></label><button class="btn">دخول</button><p id="lerr" class="s accent" role="alert"></p></form></main>`;
  },

  // ----- جوال العاملة -----
  today() {
    const L = S(), all = dayTasks(), open = all.filter((x) => !x.s.done), n = unread().length;
    open.sort((a, b) => ui.later.indexOf(a.t.id) - ui.later.indexOf(b.t.id));
    const x = open[0], off = rest().includes(weekday(today())), c = x ? roomColor(x.t) : 'h', last = rows('log').filter((l) => l.date === today() && l.by === me.who && l.state === 'done').sort((a, b) => b.ts - a.ts)[0];
    return `<main class="job ${c}">${offBar()}<div class="top"><div class="row"><span class="grow bold" style="font-size:18px">${x ? (x.s.late ? L.late : L.today) : L.rest}</span>
      <button class="icon" data-a="langs" aria-label="${L.lang}">${svg('globe', 24)}</button><button class="icon" data-a="go" data-v="msgs" aria-label="${L.msgs}">${svg('chat', 24)}${n ? `<span class="dot">${n}</span>` : ''}</button><button class="icon" data-a="go" data-v="settings" aria-label="${L.settings}">${svg('gear', 24)}</button></div>
      <div class="seg" role="img" aria-label="${all.length - open.length} / ${all.length}">${all.map((_, i) => `<i class="${i < all.length - open.length ? 'on' : ''}"></i>`).join('')}</div></div>
      <div class="art">${art(x ? x.t.icon : 'cup')}</div>
      <div class="sheet"><div class="words"><h1>${x ? esc(loc(x.t.title)) : off && !all.length ? L.restDay : L.end}</h1><p class="dim" style="font-size:18px">${x ? esc(loc(x.t.note)) : L.endN}</p></div>
      ${x ? `<button class="btn big" data-a="done" data-v="${x.t.id}">${svg('check', 30, 3)}${L.done}</button>` : ''}
      <div class="g2"><button class="btn quiet small" data-a="undo" ${last ? `data-v="${last.id}"` : 'style="visibility:hidden"'}>${L.undo}</button><button class="btn quiet small" data-a="later" ${open.length > 1 ? `data-v="${x.t.id}"` : 'style="visibility:hidden"'}>${L.later}</button></div></div></main>`;
  },
  nstock() {
    const L = S();
    return `<main>${offBar()}<h1>${L.what}</h1><p class="dim">${L.hint}</p><div class="g3">${rows('stock').sort((a, b) => 'ckf'.indexOf(a.group) - 'ckf'.indexOf(b.group) || a.sort - b.sort).map((s) => jar(s, 'lvl', 'lg', loc(s.name), 42)).join('')}</div>
    <button class="btn" data-a="compose">${svg('cam', 26, 2)}${L.other}</button></main>`;
  },
  learn() {
    const L = S(), li = lang(), mi = { om: 3, am: 4, en: 5, ar: 5 }[li], si = li === 'am' ? 2 : 1;
    const tabs = `<div class="tabs">${['words', 'phrases', 'quiz'].map((k) => `<button data-a="learn" data-v="${k}" aria-pressed="${ui.learn === k}">${L[k]}</button>`).join('')}</div>`;
    let b = '';
    if (ui.learn === 'words') {
      const w = WORDS[ui.w % WORDS.length];
      b = `<div class="word field ${w[7]}">${svg(w[6], 130, 1.1)}<div class="ar" lang="ar" dir="rtl">${w[0]}</div><div style="font-size:24px;font-weight:500">${w[si]}</div><div style="font-size:20px">${w[mi]}</div></div>
      <button class="btn quiet" data-a="say" data-v="${w[0]}">${svg('sound', 28, 2)}${L.hear}</button><div class="g2"><button class="btn quiet" data-a="word" data-v="-1">${L.prev}</button><button class="btn" data-a="word" data-v="1">${L.next}</button></div>`;
    } else if (ui.learn === 'phrases') {
      b = `<div>${PHRASES.map((p) => `<button class="li" data-a="say" data-v="${p[0]}">${svg('sound', 26, 2)}<span class="grow stack"><b>${p[mi]}</b><span class="s dim">${p[si]}</span></span><span lang="ar" dir="rtl" class="bold" style="font-size:20px;max-width:52%">${p[0]}</span></button>`).join('')}</div>`;
    } else {
      const q = ui.q % WORDS.length, w = WORDS[q], set = [q, (q + 3) % 20, (q + 7) % 20, (q + 12) % 20].sort((a, x) => ((a * 7 + q) % 11) - ((x * 7 + q) % 11)), right = ui.pick === q;
      b = `<div style="text-align:center"><p style="font-size:18px">${L.which}</p><button data-a="say" data-v="${w[0]}" lang="ar" dir="rtl" style="font-size:58px;font-weight:700;line-height:1.4">${w[0]}</button></div>
      <div class="g2" style="flex:1 1 280px;grid-template-rows:1fr 1fr">${set.map((i) => `<button data-a="pick" data-v="${i}" aria-label="${WORDS[i][mi]}" class="${ui.pick === i ? (right ? 'w field' : 'n') : 'h tint'}" style="border-radius:22px;display:flex;align-items:center;justify-content:center;min-height:110px;${ui.pick === i ? 'box-shadow:inset 0 0 0 4px ' + (right ? 'var(--ink)' : 'var(--line)') : ''}">${svg(WORDS[i][6], 84, 1.2)}</button>`).join('')}</div>
      <button class="btn ${right ? '' : 'quiet'}" data-a="${right ? 'nextq' : ''}">${ui.pick < 0 ? L.choose : right ? L.ok : L.no}</button>`;
    }
    return `<main>${offBar()}<h1>${L.learn}</h1>${tabs}${b}</main>`;
  },

  // ----- جوال الزوجين -----
  home() {
    const all = dayTasks(), buy = buyList().length, un = unread().length, late = all.filter((x) => x.s.late && !x.s.done).length, plan = val('plan', []);
    const st = (id) => { const l = all.filter((x) => (x.t.rooms || []).includes(id)); return { l, c: !l.length ? 'none' : l.every((x) => x.s.done) ? 'ok' : '' }; };
    const sel = plan.find((r) => r[0] === ui.room && r[1]) || plan.find((r) => st(r[0]).l.length && r[1]) || plan[0], cur = sel ? st(sel[0]) : { l: [] };
    const chip = (v, c, t) => `<button class="btn small ${c} tint" data-a="go" data-v="${v}">${t}</button>`;
    return `<main>${offBar()}<div class="row"><h1 class="grow">بيتنا</h1><span class="s bold">أُنجز ${all.filter((x) => x.s.done).length} من ${all.length}</span><button class="icon" data-a="go" data-v="settings" aria-label="الإعدادات">${svg('gear', 24)}</button></div>
      <div class="g3">${chip('stock', 'k', buy ? 'نشتري ' + buy : 'المخزون تمام')}${chip('msgs', 'b', un ? 'رسائل ' + un : 'الرسائل')}${chip('tasks', 'h', late ? 'متأخر ' + late : 'لا متأخر')}</div>
      <div class="plan" dir="ltr">${plan.map((r) => { const s = st(r[0]), w = r[5] - r[3]; return `<button class="${r[2]} ${s.c}" data-a="room" data-v="${esc(r[0])}" ${r[1] ? `aria-pressed="${sel[0] === r[0]}"` : 'tabindex="-1" aria-hidden="true"'} style="left:${r[3] / 3.58}%;top:${r[4] / 4.72}%;width:${w / 3.58}%;height:${(r[6] - r[4]) / 4.72}%;font-size:${w < 72 ? 12 : w < 120 ? 13 : 16}px"><span dir="rtl">${esc(r[1])}</span>${s.c === 'ok' && r[1] ? svg('check', 16, 3.5) : ''}</button>`; }).join('')}</div>
      ${sel ? `<div class="box ${sel[2] === 'n' ? '' : sel[2] + ' tint'}" style="${sel[2] === 'n' ? 'background:var(--soft)' : ''}"><b>${esc(sel[1])}</b>${cur.l.length ? cur.l.map((x) => `<div class="row s" style="margin-top:6px"><span class="grow ${x.s.done ? 'done' : ''}">${esc(ar(x.t.title))}</span><span>${x.s.done ? 'تمت' : x.s.late ? 'متأخرة' : 'لم تبدأ'}</span></div>`).join('') : '<p class="s">لا مهام هنا اليوم</p>'}</div>` : ''}</main>`;
  },
  tasks() {
    const tabs = `<div class="tabs"><button data-a="sub" data-v="ours" aria-pressed="${ui.sub === 'ours'}">بيننا</button><button data-a="sub" data-v="hers" aria-pressed="${ui.sub === 'hers'}">ل${esc(ar(person('helper').name))}</button></div>`;
    let b;
    if (ui.sub === 'ours') {
      const d = today(), l = rows('ours').filter((o) => !(o.done && !o.rep && diffDays(d, o.done) > 2)).map((o) => ({ ...o, on: !!o.done && (!o.rep || o.done === d) })).sort((a, x) => a.on - x.on || (a.due || '9').localeCompare(x.due || '9'));
      const W = { abu: ['l', ar(person('abu').name)], um: ['b', ar(person('um').name)], both: ['h', 'معًا'] };
      b = `<div>${l.map((o) => `<div class="li"><button data-a="oursDone" data-v="${o.id}" aria-label="إنجاز" aria-pressed="${o.on}" style="padding:7px">${chk(o.on)}</button><button class="grow stack" style="text-align:start" data-a="editOurs" data-v="${o.id}"><span class="${o.on ? 'done' : ''}" style="font-weight:500">${esc(o.title)}</span><span class="xs ${!o.on && o.due && o.due < d ? 'accent bold' : 'dim'}">${o.due ? dayName(o.due) : 'بلا موعد'}${o.rep ? '، تتكرر' : ''}</span></button><button class="chip ${W[o.who] ? W[o.who][0] : 'h'} tint" data-a="swap" data-v="${o.id}">${esc(W[o.who] ? W[o.who][1] : 'معًا')}</button></div>`).join('') || '<p class="empty">لا مهام بينكما الآن.</p>'}</div><button class="btn" data-a="editOurs">أضف مهمة</button><p class="xs dim">لا يراها غيركما. المس الاسم لتغيير المسؤول.</p>`;
    } else {
      const all = dayTasks(), late = all.filter((x) => x.s.late && !x.s.done), now = all.filter((x) => !x.s.late || x.s.done);
      b = `<button class="btn" data-a="compose">توجيه جديد</button>
      ${late.map((x) => `<div class="box k tint stack" style="gap:10px"><b>${esc(ar(x.t.title))}، متأخرة ${x.s.late === 1 ? 'يومًا' : x.s.late === 2 ? 'يومين' : x.s.late + ' أيام'}</b><div class="g2"><button class="btn small" data-a="remind" data-v="${x.t.id}">ذكّرها</button><button class="btn small" style="background:var(--bg);color:var(--ink)" data-a="skip" data-v="${x.t.id}">تجاوزها</button></div></div>`).join('')}
      <h2>اليوم</h2><div>${now.map((x) => `<div class="li">${chk(x.s.done)}<span class="grow ${x.s.done ? 'done' : ''}">${esc(ar(x.t.title))}</span><span class="xs dim">${SLOTS[x.t.slot] || ''}</span></div>`).join('') || '<p class="empty">لا مهام اليوم.</p>'}</div>
      <h2>كل المهام</h2><div>${rows('tasks').filter((t) => t.freq !== 'o' || t.start >= today()).sort((a, x) => a.sort - x.sort).map((t) => `<button class="li" data-a="editTask" data-v="${t.id}"><span class="sw ${roomColor(t)}"></span><span class="grow ${t.active ? '' : 'dim'}">${esc(ar(t.title))}</span><span class="xs dim" style="max-width:38%">${t.active ? freqName(t) : 'متوقفة'}</span></button>`).join('')}</div><button class="btn quiet" data-a="editTask">أضف مهمة متكررة</button>`;
    }
    return `<main>${offBar()}<h1>المهام</h1>${tabs}${b}</main>`;
  },
  stock() {
    const buy = buyList(), tabs = [['buy', 'نشتريها ' + (buy.length || '')], ['all', 'كل الأصناف'], ['month', 'مقاضي الشهر']];
    const b = ui.stock === 'buy'
      ? (buy.length ? `<div>${buy.map((s) => `<div class="li">${jar(s, '', 'mini', '', 32)}<span class="grow stack"><b>${esc(ar(s.name))}</b><span class="s dim">${T.ar.lv[s.level]}</span></span><button class="chip w tint" data-a="bought" data-v="${s.id}">اشتريته</button></div>`).join('')}</div><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('نشتري:\n' + buy.map((s) => '• ' + ar(s.name) + (s.level === 2 ? ' (انتهى)' : '')).join('\n'))}">أرسل القائمة واتساب</a>` : `<p class="empty">كل شيء متوفر.<br>ما تضيفه ${esc(ar(person('helper').name))} يظهر هنا.</p>`)
      : Object.keys(GROUPS).map((g) => { const l = rows('stock').filter((s) => s.group === g && (ui.stock === 'all' || s.monthly)).sort((a, x) => a.sort - x.sort); return l.length ? `<h2>${GROUPS[g]}</h2><div class="g4">${l.map((s) => jar(s, 'lvl', '', ar(s.name), 32, 1)).join('')}</div>` : ''; }).join('') + `<div class="g2"><button class="btn quiet" data-a="editStock">أضف صنفًا</button><button class="btn quiet" data-a="pickStock">عدّل صنفًا</button></div>`;
    return `<main>${offBar()}<h1>المخزون</h1><div class="tabs">${tabs.map(([k, n]) => `<button style="font-size:15px" data-a="stab" data-v="${k}" aria-pressed="${ui.stock === k}">${n}</button>`).join('')}</div>${b}</main>`;
  },

  // ----- مشترك -----
  msgs() {
    const L = S(), l = rows('msgs').filter((m) => m.kind !== 'cheer').sort((a, b) => b.ts - a.ts).slice(0, 60);
    setTimeout(() => unread().forEach((m) => put('msgs', { id: m.id, seen: 1 }, true)), 800);
    return head(L.msgs, isPar() ? 'home' : 'today', `<button class="btn small" data-a="compose">${L.write}</button>`) + `<main style="padding-top:6px">${offBar()}${l.map((m) => { const mine = m.from === me.who, other = isPar() && mine ? m.text.om || m.text.en : ''; return `<div class="box ${mine ? '' : 'b tint'} stack" style="${mine ? 'background:var(--soft)' : ''}"><div class="row between s"><b>${esc(loc(person(m.from).name))}</b><span class="xs dim">${when(m.ts)}</span></div><div style="font-size:18px">${esc(mine && !isPar() ? m.text[lang()] || loc(m.text) : loc(m.text))}</div>${other ? `<div class="s dim" dir="ltr">${esc(other)}</div>` : ''}${m.photo ? `<button class="btn quiet small" data-a="photo" data-v="${esc(m.photo)}">${svg('cam', 22)}${L.seePhoto}</button>` : ''}</div>`; }).join('') || `<p class="empty">${L.noMsgs}</p>`}</main>`;
  },
  settings() {
    const L = S(), p = person(me.who), n = p.notify || {}, par = isPar(), on = typeof Notification !== 'undefined' && Notification.permission === 'granted' && prefs.sub;
    return head(L.settings, par ? 'home' : 'today') + `<main style="padding-top:6px;gap:16px">
      ${par ? '' : `<h2>${L.lang}</h2><div class="g2">${LANGS.map(([k, t]) => `<button class="chip" data-a="lang" data-v="${k}" aria-pressed="${lang() === k}">${t}</button>`).join('')}</div>`}
      <h2>${L.theme}</h2><div class="g2">${Object.keys(THEMES).map((k) => `<button class="pal" data-a="theme" data-v="${k}" aria-pressed="${prefs.theme === k}"><span>${THEMES[k].slice(1).map((c) => `<i style="background:${c}"></i>`).join('')}</span>${par ? THEMES[k][0] : ''}</button>`).join('')}</div>
      <div class="g3">${['light', 'dark', 'auto'].map((k) => `<button class="chip" data-a="mode" data-v="${k}" aria-pressed="${prefs.mode === k}">${L[k]}</button>`).join('')}</div>
      <div>${on ? '' : `<button class="btn" style="width:100%;margin-bottom:12px" data-a="notifOn">${L.notifOn}</button>`}
      ${sw('n:prayer', n.prayer, L.p.fajr + '، ' + L.p.dhuhr + '، ' + L.p.asr + '، ' + L.p.maghrib + '، ' + L.p.isha)}${sw('n:duha', n.duha, L.p.duha)}${sw('n:qiyam', n.qiyam, L.p.qiyam)}${sw('n:am', n.am, L.morning)}${sw('n:pm', n.pm, L.evening)}
      ${sw('share', p.share !== 0, L.share)}${window.PublicKeyCredential && !DEMO ? sw('lockset', prefs.lock, L.lock) : ''}</div>
      ${par ? `<h2>البيت</h2><button class="li" data-a="city"><span class="grow">المدينة</span><b>${esc(cityName())}</b></button>
      <button class="li" data-a="restdays"><span class="grow">يوم راحة ${esc(ar(person('helper').name))}</span><b>${rest().map((d) => DAYS[d]).join('، ') || 'لم يحدد'}</b></button>
      <button class="li" data-a="begin"><span class="grow stack"><span>تاريخ بدء ${esc(ar(person('helper').name))}</span><span class="xs dim">لا تُحسب عليها مهام قبله</span></span><b>${dayName(rows('tasks').map((t) => t.start).sort()[0] || today())}</b></button>
      <button class="li" data-a="mail"><span class="grow stack"><span>بريد المهام المتأخرة</span><span class="xs dim">كل ليلة 9:00 إن وُجد متأخر</span></span><b dir="ltr" class="s" style="max-width:55%;overflow-wrap:anywhere">${esc(p.email || 'أضف بريدك')}</b></button>` : ''}
      ${DEMO ? '' : `<button class="btn quiet" data-a="logout">${L.out}</button>`}<p class="xs dim" style="text-align:center">${VERSION}${queue.length && !DEMO ? ' · ' + queue.length : ''}</p></main>`;
  },
  worship() {
    const L = S(), rtl = lang() === 'ar', bk = `<button class="icon plain" data-a="hub" aria-label="${L.prev}">${svg(rtl ? 'back' : 'backl', 24, 2.5)}</button>`;
    if (ui.wv === 'count') {
      const n = wn(ui.ctr);
      return `<div class="head">${bk}<h1 class="grow" style="font-size:22px">${L[ui.ctr]}</h1><button class="btn quiet small" data-a="minus">${L.minus}</button></div><main style="padding-top:6px"><div class="beads" id="beads">${beads(n)}</div><button class="tap full b tint" data-a="plus"><span lang="ar" dir="rtl" style="font-size:28px;font-weight:500;line-height:1.7">${ui.ctr === 'ist' ? 'أستغفر الله وأتوب إليه' : 'اللهم صلِّ وسلِّم على نبينا محمد'}</span><span class="num" id="num">${n}</span><span id="left">${left(n)}</span></button></main>`;
    }
    if (ui.wv === 'dhikr') {
      const l = ADHKAR[ui.dk], d = l[ui.dki], long = d[0].length, fs = d[3] ? (long > 500 ? 22 : long > 160 ? 25 : 30) : long > 230 ? 20 : long > 120 ? 23 : 27;
      return `<div class="head">${bk}<h1 class="grow" style="font-size:22px">${ui.dk === 'm' ? L.morning : L.evening}</h1><span class="s">${ui.dki + 1} ${L.of} ${l.length}</span></div><main style="padding-top:6px"><button class="tap full ${ui.dk === 'm' ? 'k' : 'h'} tint" data-a="dtap"><span lang="ar" dir="rtl" class="${d[3] ? 'q' : ''}" style="font-size:${fs}px;line-height:${d[3] ? 2.15 : 1.9};${d[3] ? '' : 'font-weight:500'}">${esc(d[0])}</span><span class="s" lang="ar" dir="rtl">${esc(d[2])}</span></button>
      <div class="row between"><button class="btn quiet" data-a="dmove" data-v="-1">${L.prev}</button><b style="font-size:20px" id="dn">${ui.dkn} ${L.of} ${d[1]}</b><button class="btn" data-a="dmove" data-v="1">${L.next}</button></div></main>`;
    }
    const tm = myTimes(), mk = row('marks', me.who);
    const mates = ['abu', 'um', 'helper'].filter((w) => w !== me.who && row('people', w) && person(w).share !== 0);
    const keyName = (k) => L.p[k] || { am: L.morning, pm: L.evening, quran: L.quran, ist: L.ist, sal: L.sal }[k] || '';
    const c = (k) => `<button class="box stack" style="background:var(--soft);align-items:center;gap:6px" data-a="count" data-v="${k}"><b style="font-size:15px">${L[k]}</b><span class="s">${wn(k)} ${L.of} 1000</span><span class="bar"><i style="width:${wn(k) / 10}%"></i></span></button>`;
    return `<main>${offBar()}<div class="row"><h1 class="grow">${L.worship}</h1><button class="btn quiet small" data-a="city">${svg('pin', 20, 2)}${esc(cityName())}</button></div>
      <div class="sky">${SKY.map(([k, bg, fg]) => `<button data-a="pray" data-v="${k}" aria-pressed="${wn(k) > 0}" style="background:${bg};color:${fg}"><span class="ring">${svg('check', 16, 3)}</span><b class="grow" style="font-size:18px">${L.p[k]}</b><span class="s">${k === 'duha' ? L.after + ' ' : k === 'qiyam' ? L.third + ' ' : ''}${hm(tm[k])}</span></button>`).join('')}</div>
      ${mates.length ? `<p class="xs dim">${L.see}</p><div class="g2">${mates.map((w) => { const l = rows('worship').filter((r) => r.who === w && r.date === today() && r.n > 0).sort((a, b) => b.ts - a.ts), sent = row('msgs', 'cheer|' + today() + '|' + me.who + '|' + w); return `<button class="box ${sent ? 'w' : 'b'} tint stack" style="text-align:start;padding:10px 12px" data-a="${l.length ? 'cheer' : ''}" data-v="${w}"><b style="font-size:15px">${esc(loc(person(w).name))}</b><span class="xs">${l.length ? l.slice(0, 2).map((r) => keyName(r.key) + (r.key === 'ist' || r.key === 'sal' ? ' ' + r.n : '')).join('، ') : L.none}</span>${l.length ? `<b class="s accent">${sent ? L.thanks : L.cheer}</b>` : ''}</button>`; }).join('')}</div>` : ''}
      <button class="box w tint row" style="min-height:58px;text-align:start" data-a="readQ">${svg('book', 28)}<b class="grow" style="font-size:18px">${L.quran}</b><span class="s">${mk ? esc(surahName(mk.surah)) + '، ' + L.ayah + ' ' + mk.ayah : ''}</span></button>
      <div class="g2"><button class="btn k tint" style="font-size:16px" data-a="dhikr" data-v="m">${L.morning}${wn('am') ? svg('check', 18, 3) : ''}</button><button class="btn h tint" style="font-size:16px" data-a="dhikr" data-v="e">${L.evening}${wn('pm') ? svg('check', 18, 3) : ''}</button>${c('ist')}${c('sal')}</div></main>`;
  },
  surahs() {
    return head(S().quran, 'worship') + `<main style="padding-top:6px"><input id="find" type="search" dir="rtl" placeholder="ابحث عن سورة" aria-label="ابحث عن سورة"><div id="slist" dir="rtl">${QURAN ? surahList('') : '<p class="empty">…</p>'}</div></main>`;
  },
  quran() {
    const L = S(), b = (a, t, x) => `<button class="icon" data-a="${a}" aria-label="${t}">${x}</button>`;
    return `<div class="head" dir="rtl"><button class="icon plain" data-a="go" data-v="surahs" aria-label="السور">${svg('back', 24, 2.5)}</button><h1 class="grow" style="font-size:22px">${QURAN ? 'سورة ' + QURAN[ui.surah - 1][0] : ''}</h1>${b('qs:-3', 'تصغير', '<b>أ−</b>')}${b('qs:3', 'تكبير', '<b style="font-size:20px">أ+</b>')}<button class="icon" data-a="band" aria-label="ألوان الأسطر"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26"><rect x="2" y="3" width="22" height="6" rx="2" fill="var(--b)"/><rect x="2" y="10" width="22" height="6" rx="2" fill="var(--k)"/><rect x="2" y="17" width="22" height="6" rx="2" fill="var(--w)"/></svg></button></div>
      <main class="mushaf" id="mushaf" dir="rtl" lang="ar"></main><div class="foot"><span class="accent">${svg('mark', 28, 2)}</span><span class="grow stack"><b id="mtext"></b><span class="xs dim">${L.markHint}</span></span><button class="btn small" data-a="toMark">${L.cont}</button></div>`;
  }
};

function jar(s, a, cls, name, size, short) { const g = { k: 'w', f: 'w', c: 'w' }[s.group] || 'w', c = s.level === 2 ? 'b' : s.level === 1 ? 'k' : g, tag = a ? 'button' : 'span'; return `<${tag} class="jar ${cls} ${c} v${s.level || 0}" ${a ? `data-a="${a}" data-v="${esc(s.id)}" aria-label="${esc(name)}، ${S().lv[s.level || 0]}"` : ''}>${svg(s.icon, size, 1.6)}${name ? `<span>${esc(name)}</span>` : ''}${name && !short ? `<small>${S().lv[s.level || 0]}</small>` : ''}</${tag}>`; }
function roomColor(t) { const p = val('plan', null) || [], r = p.find((x) => x[0] === (t.rooms || [])[0]); if (r && r[2] !== 'n') return r[2]; return { dishes: 'k', pot: 'k', trash: 'k', cupboard: 'k', bin: 'k', fridge: 'k', bed: 'b', toys: 'b', laundry: 'l', bath: 'w', sofa: 'h', frame: 'h', floor: 'h', ac: 'l' }[t.icon] || 'h'; }
function dayName(s) { const n = diffDays(s, today()); if (n === 0) return 'اليوم'; if (n === 1) return 'غدًا'; if (n === -1) return 'أمس'; const [y, m, d] = s.split('-').map(Number); return (Math.abs(n) < 7 ? DAYS[weekday(s)] + ' ' : '') + d + '/' + m + (y !== +today().slice(0, 4) ? '/' + y : ''); }
function freqName(t) { return t.freq === 'd' ? 'يوميًا' : t.freq === 'w' ? (t.days || []).map((d) => DAYS[d]).join('، ') : t.freq === 'n' ? 'كل ' + (t.days || [7])[0] + ' يومًا' : dayName(t.start); }
function when(ts) { const d = new Date(ts); return new Intl.DateTimeFormat(lang() === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', today(ts) === today() ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d); }
function cityName() { const p = person(me.who); return p.city === 'gps' ? (lang() === 'ar' ? 'موقعي' : 'GPS') : (CITIES[p.city] || CITIES.jed)[lang() === 'ar' ? 0 : 3]; }
const left = (n) => (n >= 1000 ? S().full : S().tap + ' ' + (1000 - n));
const beads = (n) => Array.from({ length: 10 }, (_, i) => `<i class="${n >= (i + 1) * 100 ? 'on' : n > i * 100 ? 'half' : ''}"></i>`).join('');

// ---------- القرآن ----------
let QURAN = null;
async function loadQuran() { if (QURAN) return true; try { QURAN = await (await fetch('quran.json')).json(); return true; } catch (e) { toast(S().offline); return false; } }
const surahName = (n) => (QURAN ? QURAN[n - 1][0] : store.get('sname', {})[n] || '');
const plain = (s) => s.replace(/[\u064b-\u0652\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function surahList(f) { const q = plain(f.trim()); return QURAN.map((s, i) => [s, i + 1]).filter(([s, n]) => !q || plain(s[0]).includes(q) || String(n) === q).map(([s, n]) => `<button class="li" data-a="surah" data-v="${n}"><span class="sw w" style="width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px">${n}</span><b class="grow" style="font-size:19px">${s[0]}</b><span class="xs dim">${s[1].length} آية</span></button>`).join('') || '<p class="empty">لا توجد سورة بهذا الاسم.</p>'; }
function bands() { const h = Math.round(prefs.size * 2.2), P = [['b', 'k', 'w', 'l'], ['l', '']][prefs.band - 1], e = $('.ayat'); if (!e) return; e.style.cssText = `font-size:${prefs.size}px;line-height:${h}px;` + (P ? `background-image:repeating-linear-gradient(to bottom,${P.map((c, i) => { const v = c ? `color-mix(in srgb,var(--${c}) var(--tp),var(--bg))` : 'var(--bg)'; return `${v} ${i * h}px ${(i + 1) * h}px`; }).join(',')})` : ''); }
function openMushaf() {
  if (!QURAN) return; const s = QURAN[ui.surah - 1], bas = QURAN[0][1][0], mk = row('marks', me.who);
  $('#mushaf').innerHTML = `${ui.surah === 1 || ui.surah === 9 ? '' : `<div class="q" style="font-size:25px;line-height:2.3;text-align:center">${bas}</div>`}<div class="ayat q">${s[1].map((t, i) => `<span>${t} </span><button data-a="ayah" data-v="${i + 1}" aria-label="ضع العلامة عند الآية ${i + 1}" aria-pressed="${!!mk && mk.surah === ui.surah && mk.ayah === i + 1}">${i + 1}</button> `).join('')}</div>`;
  bands(); markText(); if (ui.jump) { ui.jump = 0; requestAnimationFrame(() => toMark()); }
}
function markText() { const m = row('marks', me.who), e = $('#mtext'); if (e) e.textContent = m ? (m.surah === ui.surah ? '' : surahName(m.surah) + '، ') + S().ayah + ' ' + m.ayah : '…'; }
function toMark() { const b = $('.ayat button[aria-pressed=true]'), m = $('#mushaf'); if (b && m) m.scrollTop += b.getBoundingClientRect().top - m.getBoundingClientRect().top - 150; }

// ---------- النماذج ----------
const dlg = () => $('#dlg');
function openD(h) { const d = dlg(); d.innerHTML = h; d.scrollTop = 0; if (!d.open) d.showModal(); }
function closeD() { if (dlg().open) dlg().close(); }
const chips = (name, list, sel, multi) => `<div class="chips" data-chips="${name}" ${multi ? 'data-multi' : ''}>${list.map(([v, t]) => `<button type="button" class="chip" data-a="chip" data-v="${esc(v)}" aria-pressed="${[].concat(sel).map(String).includes(String(v))}">${t}</button>`).join('')}</div>`;
const chosen = (f, n) => [...f.querySelectorAll(`[data-chips=${n}] [aria-pressed=true]`)].map((b) => b.dataset.v);
const field = (n, t, v, x) => `<label>${t}<input id="f-${n}" name="${n}" value="${esc(v ?? '')}" ${x || ''}></label>`;
const actions = (del) => `<div class="row"><button class="btn grow">حفظ</button>${del ? `<button type="button" class="btn quiet" data-a="del" data-v="${del}">حذف</button>` : ''}<button type="button" class="btn quiet" data-a="close">إلغاء</button></div>`;

const FORMS = {
  editTask(id) {
    const t = row('tasks', id) || { title: {}, note: {}, freq: 'd', days: [], slot: 0, icon: 'star', rooms: [], active: 1, start: today() }, plan = val('plan', []).filter((r) => r[1] && r[2] !== 'n');
    openD(`<form data-f="task" data-id="${esc(id || '')}"><h2>${id ? 'تعديل المهمة' : 'مهمة جديدة'}</h2>${field('title', 'المهمة بالعربية', t.title.ar, 'required')}${field('note', 'توضيح (اختياري)', t.note.ar)}
      <div class="lab">التكرار${chips('freq', [['d', 'يوميًا'], ['w', 'أيام محددة'], ['n', 'كل عدة أيام'], ['o', 'مرة واحدة']], t.freq)}</div>
      <div data-if="w" class="lab">الأيام${chips('days', DAYS.map((d, i) => [i, d]), t.freq === 'w' ? t.days : [], 1)}</div><div data-if="n">${field('every', 'كل كم يوم؟', t.freq === 'n' ? t.days[0] : 14, 'type="number" min="2" max="365" inputmode="numeric"')}</div><div data-if="o">${field('start', 'التاريخ', t.freq === 'o' ? t.start : today(), 'type="date"')}</div>
      <div class="lab">الوقت${chips('slot', SLOTS.map((s, i) => [i, s]), t.slot)}</div><div class="lab">الرسم${chips('icon', Object.entries(ART_NAMES), t.icon)}</div><div class="lab">الغرف${chips('rooms', plan.map((r) => [r[0], esc(r[1])]), t.rooms || [], 1)}</div>
      ${id ? `<details><summary style="min-height:44px;font-weight:500">الترجمات</summary><div class="stack" style="gap:10px">${[['om', 'أورومو'], ['am', 'أمهرية'], ['en', 'إنجليزية']].map(([l, n]) => field('t_' + l, n, t.title[l], 'dir="ltr"')).join('')}</div></details><div class="lab">الحالة${chips('active', [[1, 'مفعلة'], [0, 'متوقفة']], t.active ? 1 : 0)}</div>` : ''}${actions(id ? 'tasks:' + id : '')}</form>`); showIf();
  },
  editOurs(id) {
    const o = row('ours', id) || { title: '', who: 'both', due: '', rep: 0 };
    openD(`<form data-f="ours" data-id="${esc(id || '')}"><h2>${id ? 'تعديل المهمة' : 'مهمة بيننا'}</h2>${field('title', 'المهمة', o.title, 'required')}<div class="lab">المسؤول${chips('who', [['abu', esc(ar(person('abu').name))], ['um', esc(ar(person('um').name))], ['both', 'معًا']], o.who)}</div>${field('due', 'الموعد (اختياري)', o.due, 'type="date"')}<div class="lab">التكرار${chips('rep', [[0, 'مرة واحدة'], [1, 'يوميًا'], [7, 'أسبوعيًا'], [30, 'شهريًا'], [90, 'كل 3 أشهر']], o.rep || 0)}</div>${actions(id ? 'ours:' + id : '')}</form>`);
  },
  editStock(id) {
    const s = row('stock', id) || { name: {}, group: 'k', monthly: 0, icon: 'box' }, icons = ['box'].concat(Object.keys(I).slice(Object.keys(I).indexOf('rice')).filter((k) => k !== 'box'));
    openD(`<form data-f="stock" data-id="${esc(id || '')}"><h2>${id ? 'تعديل الصنف' : 'صنف جديد'}</h2>${field('name', 'الاسم بالعربية', s.name.ar, 'required')}<div class="lab">المكان${chips('group', Object.entries(GROUPS), s.group)}</div><div class="lab">من مقاضي الشهر؟${chips('monthly', [[1, 'نعم'], [0, 'لا']], s.monthly ? 1 : 0)}</div><div class="lab">الرسم${chips('icon', icons.map((k) => [k, svg(k, 28, 1.6)]), s.icon)}</div>${actions(id ? 'stock:' + id : '')}</form>`);
  },
  pickStock() { openD(`<div class="in"><h2>أي صنف تعدّل؟</h2><div class="chips">${rows('stock').sort((a, b) => a.sort - b.sort).map((s) => `<button class="chip" data-a="editStock" data-v="${esc(s.id)}">${esc(ar(s.name))}</button>`).join('')}</div></div>`); },
  compose() {
    const L = S(), par = isPar(), li = { om: 3, am: 4, en: 5, ar: 0 }[lang()];
    openD(`<form data-f="msg"><h2>${par ? 'توجيه ل' + esc(ar(person('helper').name)) : L.write}</h2>${par ? '' : `<div class="chips">${[2, 5, 6, 7, 11].map((i) => `<button type="button" class="chip" data-a="phrase">${PHRASES[i][li]}</button>`).join('')}</div>`}<label>${par ? 'اكتب بالعربية، وتصلها بلغتها' : ''}<textarea id="f-text" name="text" rows="3" aria-label="${L.write}"></textarea></label>
      <label class="btn quiet small" style="flex-direction:row">${svg('cam', 24, 2)}<span id="pname">${L.photo}</span><input id="f-photo" name="photo" type="file" accept="image/*" style="position:absolute;opacity:0;width:1px;min-height:1px;padding:0"></label>
      ${par ? sw('chiptoggle', false, 'أضفها مهمة لليوم أيضًا') : ''}<div class="row"><button class="btn grow">${L.send}</button><button type="button" class="btn quiet" data-a="close">${L.close}</button></div></form>`);
  },
  langs() { openD(`<div class="in">${LANGS.map(([k, t]) => `<button class="btn ${lang() === k ? '' : 'quiet'}" data-a="lang" data-v="${k}">${t}</button>`).join('')}</div>`); },
  city() { openD(`<div class="in"><h2>${S().city}</h2><div class="chips">${Object.entries(CITIES).map(([k, c]) => `<button class="chip" data-a="setCity" data-v="${k}" aria-pressed="${person(me.who).city === k}">${c[lang() === 'ar' ? 0 : 3]}</button>`).join('')}</div><button class="btn" data-a="gps">${svg('pin', 22, 2)}${lang() === 'ar' ? 'حسب موقعي، ويتغير مع السفر' : 'GPS'}</button></div>`); },
  restdays() { openD(`<form data-f="rest"><h2>يوم الراحة الأسبوعي</h2><p class="s dim">لا تظهر لها مهام في هذا اليوم.</p>${chips('days', DAYS.map((d, i) => [i, d]), rest(), 1)}${actions()}</form>`); },
  begin() { openD(`<form data-f="begin"><h2>متى تبدأ ${esc(ar(person('helper').name))}؟</h2>${field('date', 'التاريخ', today(), 'type="date" required')}${actions()}</form>`); },
  mail() { openD(`<form data-f="mail"><h2>بريد المهام المتأخرة</h2>${field('email', 'بريدك', person(me.who).email, 'type="email" dir="ltr"')}${actions()}</form>`); }
};
function showIf() { const f = $('#dlg form'), v = chosen(f, 'freq')[0]; f.querySelectorAll('[data-if]').forEach((e) => { e.hidden = e.dataset.if !== v; }); }

const SUBMIT = {
  async login(f) {
    const err = $('#lerr'), m = /([\w-]{30,})\.(\d{8})/.exec(f.code.value.trim()); if (!m) { err.textContent = 'الرمز غير مكتمل. انسخه كاملًا من الرسالة.'; return; }
    err.textContent = 'لحظة…'; const url = 'https://script.google.com/macros/s/' + m[1] + '/exec';
    try {
      const r = await api({ url, a: 'login', code: m[2] });
      if (r.err) { err.textContent = r.err === 'wait' ? 'محاولات كثيرة. حاول بعد ربع ساعة.' : 'الرمز غير صحيح.'; return; }
      me = { url, token: r.token, who: r.who, vapid: r.vapid }; store.set('me', me); pos = { rev: 0, epoch: '' }; await sync(); view = isPar() ? 'home' : 'today'; render();
    } catch (e) { err.textContent = 'تعذر الاتصال. تأكد من الإنترنت ومن خطوة النشر.'; me = null; }
  },
  task(f, id) {
    const old = row('tasks', id), freq = chosen(f, 'freq')[0], title = { ...(old ? old.title : {}) }, note = { ...(old ? old.note : {}) }, ti = f.title.value.trim(), no = f.note.value.trim();
    if (freq === 'w' && !chosen(f, 'days').length) return toast('اختر يومًا واحدًا على الأقل');
    if (id) ['om', 'am', 'en'].forEach((l) => { title[l] = f['t_' + l].value.trim(); });
    if (ti !== title.ar) { const kept = old && ['om', 'am', 'en'].some((l) => title[l] !== old.title[l]); title.ar = ti; if (!kept) title.om = title.am = title.en = ''; }
    if (no !== (note.ar || '')) { note.ar = no; note.om = note.am = note.en = ''; }
    put('tasks', { id: id || uid(), title, note, freq, days: freq === 'w' ? chosen(f, 'days').map(Number) : freq === 'n' ? [Math.max(2, +f.every.value || 14)] : [], start: freq === 'o' ? f.start.value || today() : old && old.freq !== 'o' ? old.start : today(), slot: +(chosen(f, 'slot')[0] || 0), icon: chosen(f, 'icon')[0] || 'star', rooms: chosen(f, 'rooms'), active: id ? +chosen(f, 'active')[0] : 1, sort: old ? old.sort : rows('tasks').length + 1 }); closeD();
  },
  ours(f, id) { put('ours', { id: id || uid(), title: f.title.value.trim(), who: chosen(f, 'who')[0] || 'both', due: f.due.value, rep: +(chosen(f, 'rep')[0] || 0), ...(id ? {} : { done: '', by: me.who }) }); closeD(); },
  stock(f, id) { const o = row('stock', id), n = f.name.value.trim(); put('stock', { id: id || uid(), name: o && o.name.ar === n ? o.name : { ar: n, om: '', am: '', en: '' }, group: chosen(f, 'group')[0] || 'k', monthly: +chosen(f, 'monthly')[0], icon: chosen(f, 'icon')[0] || 'box', ...(o ? {} : { level: 0, sort: rows('stock').length + 1 }) }); closeD(); },
  async msg(f) {
    const text = f.text.value.trim(), file = f.photo.files[0], par = isPar(); if (!text && !file) return;
    const btn = $('.btn:not([type=button])', f); btn.disabled = true; let photo = '';
    try { if (file) { const data = await shrink(file); if (!DEMO) { const r = await api({ a: 'photo', data }, 60000); if (!r.id) throw new Error(r.err); photo = r.id; } } } catch (e) { btn.disabled = false; toast(S().err); return; }
    const o = { ar: '', om: '', am: '', en: '' }; o[lang()] = text;
    put('msgs', { id: uid(), from: me.who, to: par ? 'helper' : 'parents', kind: 'msg', text: o, photo, seen: 0 });
    if (par && text && $('.switch', f).getAttribute('aria-pressed') === 'true') put('tasks', { id: uid(), title: { ...o }, note: { ar: '', om: '', am: '', en: '' }, freq: 'o', days: [], start: today(), slot: 1, icon: 'star', rooms: [], active: 1, sort: 900 });
    closeD(); toast(S().saved);
  },
  rest(f) { put('settings', { id: 'rest', value: chosen(f, 'days').map(Number) }); closeD(); },
  begin(f) { rows('tasks').filter((t) => t.freq !== 'o').forEach((t, i) => put('tasks', { id: t.id, start: addDays(f.date.value, t.freq === 'n' ? 3 + i % 7 : 0) }, true)); closeD(); render(); },
  mail(f) { put('people', { id: me.who, email: f.email.value.trim() }); closeD(); }
};
async function shrink(file) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u; await im.decode(); URL.revokeObjectURL(u);
  const k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7).split(',')[1];
}

// ---------- الأوامر ----------
const go = (v) => { view = v; if (v === 'worship') ui.wv = 'hub'; render(); };
function bump(d) { const n = Math.max(0, Math.min(1000, wn(ui.ctr) + d)); setW(ui.ctr, n, true); $('#num').textContent = n; $('#left').textContent = left(n); if (n % 100 < 2 || d < 0) $('#beads').innerHTML = beads(n); if (n === 1000 && d > 0) toast(S().full); }
const A = {
  go(v) { go(v); if (v === 'surahs') loadQuran().then((ok) => ok && view === 'surahs' && render()); }, close: closeD,
  as(v) { me.who = v; view = v === 'helper' ? 'today' : 'home'; ui.wv = 'hub'; render(); },
  done(id) { put('log', { id: id + '|' + today(), task: id, date: today(), by: me.who, state: 'done' }); },
  undo(id) { if (id) put('log', { id, deleted: 1 }); }, later(id) { if (!id) return; ui.later = ui.later.filter((x) => x !== id).concat(id); render(); },
  skip(id) { put('log', { id: id + '|' + today(), task: id, date: today(), by: me.who, state: 'skip' }); },
  remind(id) { const t = row('tasks', id).title; put('msgs', { id: uid(), from: me.who, to: 'helper', kind: 'msg', text: { ...t }, photo: '', seen: 0 }); toast('أُرسل التذكير'); },
  lvl(id) { const s = row('stock', id); put('stock', { id, level: ((s.level || 0) + 1) % 3 }); }, bought(id) { put('stock', { id, level: 0 }); }, stab(v) { ui.stock = v; render(); },
  room(v) { ui.room = v; render(); }, sub(v) { ui.sub = v; render(); },
  oursDone(id) { const o = row('ours', id), d = today(), on = o.done && (!o.rep || o.done === d); put('ours', on ? { id, done: '', ...(o.rep ? { due: d } : {}) } : { id, done: d, ...(o.rep ? { due: addDays(d, o.rep) } : {}) }); },
  swap(id) { const k = ['abu', 'um', 'both']; put('ours', { id, who: k[(k.indexOf(row('ours', id).who) + 1) % 3] }); },
  learn(v) { ui.learn = v; ui.pick = -1; render(); }, word(v) { ui.w = (ui.w + +v + WORDS.length) % WORDS.length; render(); }, pick(v) { ui.pick = +v; render(); }, nextq() { ui.q++; ui.pick = -1; render(); },
  say(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'ar-SA'; u.rate = 0.75; const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('ar')); if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {} },
  phrase(_, b) { $('#f-text').value = b.textContent; },
  chip(v, b) { const g = b.parentElement; if ('multi' in g.dataset) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); else g.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', x === b)); if (g.dataset.chips === 'freq') showIf(); },
  chiptoggle(_, b) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); },
  del(v) { const [t, id] = v.split(':'); if (A.del.sure !== v) { A.del.sure = v; const b = $(`[data-a=del]`, dlg()); b.textContent = 'تأكيد الحذف'; return; } A.del.sure = ''; put(t, { id, deleted: 1 }); closeD(); },
  async photo(id) { openD('<div class="in"><p class="empty">…</p></div>'); try { const r = await api({ a: 'getphoto', id }); if (!r.data) throw 0; $('.in', dlg()).innerHTML = `<img class="photo" alt="" src="data:image/jpeg;base64,${r.data.replace(/[^\w+/=]/g, '')}"><button class="btn quiet" data-a="close">${S().close}</button>`; } catch (e) { closeD(); toast(S().err); } },
  // العبادة
  hub() { flush(); go('worship'); if (dirty) render(); }, pray(k) { setW(k, wn(k) ? 0 : 1); },
  cheer(w) { const id = 'cheer|' + today() + '|' + me.who + '|' + w; if (row('msgs', id)) return; put('msgs', { id, from: me.who, to: w, kind: 'cheer', text: { ar: T.ar.thanks, om: T.om.thanks, am: T.am.thanks, en: T.en.thanks }, photo: '', seen: 0 }); },
  count(k) { ui.ctr = k; ui.wv = 'count'; render(); }, plus() { bump(1); }, minus() { bump(-1); },
  dhikr(k) { ui.dk = k; const s = prefs.dk[k]; ui.dki = s && s[0] === today() && s[1] < ADHKAR[k].length ? s[1] : 0; ui.dkn = 0; ui.wv = 'dhikr'; render(); },
  dtap() { const n = ADHKAR[ui.dk][ui.dki][1]; ui.dkn = Math.min(n, ui.dkn + 1); if (ui.dkn >= n) return A.dmove(1); $('#dn').textContent = ui.dkn + ' ' + S().of + ' ' + n; },
  dmove(v) { const l = ADHKAR[ui.dk]; if (+v > 0 && ui.dki === l.length - 1) { setPref({ dk: { ...prefs.dk, [ui.dk]: [today(), 0] } }); setW(ui.dk === 'm' ? 'am' : 'pm', 1, true); return A.hub(); } ui.dki = Math.max(0, ui.dki + +v); ui.dkn = 0; setPref({ dk: { ...prefs.dk, [ui.dk]: [today(), ui.dki] } }); render(); },
  async readQ() { const m = row('marks', me.who); if (!(await loadQuran())) return; if (m) { ui.surah = m.surah; ui.jump = 1; go('quran'); } else go('surahs'); },
  surah(n) { ui.surah = +n; go('quran'); }, toMark() { const m = row('marks', me.who); if (!m) return; if (m.surah !== ui.surah) { ui.surah = m.surah; ui.jump = 1; render(); } else toMark(); },
  ayah(n) { put('marks', { id: me.who, surah: ui.surah, ayah: +n, date: today() }, true); store.set('sname', { [ui.surah]: QURAN[ui.surah - 1][0] }); if (!wn('quran')) setW('quran', 1, true); document.querySelectorAll('.ayat button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(n))); markText(); },
  qs(v) { const m = $('#mushaf'), r = m.scrollTop / m.scrollHeight; setPref({ size: Math.max(23, Math.min(44, prefs.size + +v)) }); bands(); m.scrollTop = r * m.scrollHeight; }, band() { setPref({ band: (prefs.band + 1) % 3 }); bands(); },
  // الإعدادات
  lang(v) { closeD(); put('people', { id: me.who, lang: v }); }, theme(v) { setPref({ theme: v }); render(); }, mode(v) { setPref({ mode: v }); render(); },
  n(k) { const p = person(me.who).notify || {}; put('people', { id: me.who, notify: { ...p, [k]: p[k] ? 0 : 1 } }); }, share() { put('people', { id: me.who, share: person(me.who).share === 0 ? 1 : 0 }); },
  setCity(k) { closeD(); put('people', { id: me.who, city: k, lat: CITIES[k][1], lon: CITIES[k][2] }); },
  gps() { closeD(); if (!navigator.geolocation) return toast(S().err); navigator.geolocation.getCurrentPosition((p) => put('people', { id: me.who, city: 'gps', lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }), () => toast(lang() === 'ar' ? 'لم يُسمح بالموقع. اختر المدينة يدويًا.' : S().err), { maximumAge: 6e5, timeout: 15000 }); },
  async notifOn() { try { if (DEMO) return toast('تعمل في التطبيق الفعلي'); if (!('PushManager' in window)) return toast(lang() === 'ar' ? 'افتح التطبيق من الشاشة الرئيسية أولًا' : S().err); if ((await Notification.requestPermission()) !== 'granted') return toast(lang() === 'ar' ? 'فعّل الإشعارات من إعدادات الجوال' : S().err); const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription(); const key = Uint8Array.from(atob(me.vapid.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); if (s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) !== String(key)) { await s.unsubscribe(); s = null; } s = s || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); const r = await api({ a: 'sub', sub: s.toJSON() }); if (!r.ok) throw 0; setPref({ sub: 1 }); render(); } catch (e) { toast(S().err); } },
  async lockset() { if (prefs.lock) { setPref({ lock: '' }); return render(); } try { const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Beitna' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'beitna', displayName: 'Beitna' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } }); setPref({ lock: btoa(String.fromCharCode(...new Uint8Array(c.rawId))) }); render(); } catch (e) { toast(S().err); } },
  unlock, async logout() { if (!A.logout.sure) { A.logout.sure = 1; toast(lang() === 'ar' ? 'اضغط مرة أخرى للتأكيد' : S().out + '?'); setTimeout(() => { A.logout.sure = 0; }, 3000); return; } A.logout.sure = 0; let endpoint = ''; try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { endpoint = s.endpoint; await s.unsubscribe(); } } catch (e) {} try { await sync(); await api({ a: 'logout', endpoint }, 8000); } catch (e) {} setPref({ sub: 0, lock: '' }); signedOut(); }
};
Object.keys(FORMS).forEach((k) => { A[k] = (v) => FORMS[k](v); });

document.addEventListener('click', (e) => {
  if (e.target === dlg()) return closeD();
  const b = e.target.closest('[data-a]'); if (!b || !b.dataset.a) return;
  let [a, v] = b.dataset.a.split(':'); if (v === undefined) v = b.dataset.v; if (A[a]) A[a](v, b);
});
document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; if (SUBMIT[f.dataset.f]) SUBMIT[f.dataset.f](f, f.dataset.id || ''); });
document.addEventListener('input', (e) => { if (e.target.id === 'find' && QURAN) $('#slist').innerHTML = surahList(e.target.value); });
document.addEventListener('change', (e) => { if (e.target.id === 'f-photo') $('#pname').textContent = e.target.files[0] ? '✓ ' + S().photo : S().photo; });

// ---------- القفل بالبصمة ----------
function maybeLock() { if (me && prefs.lock && (!hiddenAt || Date.now() - hiddenAt > 300000)) { $('#lock').hidden = false; $('#lock').innerHTML = `<img src="icon-192.png" width="96" height="96" alt="" style="border-radius:22px"><button class="btn" data-a="unlock" style="min-width:200px">${S().open}</button>`; unlock(); } }
async function unlock() { try { await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: Uint8Array.from(atob(prefs.lock), (c) => c.charCodeAt(0)), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } }); $('#lock').hidden = true; $('#lock').innerHTML = ''; } catch (e) {} }

// تحديث الموقع تلقائيًا لمن اختار ذلك وسمح به
function autoCity() { if (!me || person(me.who).city !== 'gps' || !navigator.permissions) return; navigator.permissions.query({ name: 'geolocation' }).then((s) => { if (s.state === 'granted') navigator.geolocation.getCurrentPosition((p) => { const o = person(me.who); if (Math.abs(o.lat - p.coords.latitude) + Math.abs(o.lon - p.coords.longitude) > 0.3) put('people', { id: me.who, lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }, true); }, () => {}, { maximumAge: 18e5 }); }).catch(() => {}); }

// ---------- البداية ----------
if (DEMO) { me = { who: 'abu' }; if (!db.people) { db = {}; for (const t in DEMO) { db[t] = {}; DEMO[t].forEach((r) => { db[t][r.id] = { ts: 1, ...r }; }); } } queue = []; }
if (me) { const v = new URLSearchParams(location.search).get('v'); view = isPar() ? 'home' : 'today'; if (v) view = v === 'msgs' || v === 'worship' ? v : v === 'stock' && isPar() ? 'stock' : v === 'tasks' && isPar() ? 'tasks' : view; }
render(); maybeLock(); sync(); autoCity();
if (!DEMO && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.sync) sync(); if (e.data && e.data.view && me) { const v = e.data.view; go(V[v] && (isPar() || !['stock', 'tasks', 'home'].includes(v)) && (!isPar() || v !== 'today') ? v : isPar() ? 'home' : 'today'); } });
}
