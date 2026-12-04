/* Интерфейс цифрового двойника: навигация, стенд с наборной панелью, приборы,
   осциллограф, проверка сборки, журнал нарушений, таблицы, графики, вопросы и отчёт. */
(function () {
  'use strict';
  const SIM = window.SIM;
  const ST = SIM.Stand, SV = SIM.StandView;
  const LABS = SIM.LABS;
  const STORE = 'toe-twin-v1';
  const IN_FRAME = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ---------- Состояние ---------- */
  function defaultLab(lab) {
    const ac = lab && lab.ac;
    return {
      power: false,
      gu: { GU1: { on: true }, GU2: { on: true }, GU3: { on: true, set: 0 } },
      gen: { form: 'sine', amp: 0, f: 1000 },
      stand: ST.emptyStand(), pot: {},
      meters: [0, 1, 2].map(() => ({ mode: 'off' })),
      incidents: [],
      entries: {}, marks: {}, attempts: 0,
      revealed: {}, answers: {}, qChecked: false, conclusion: '', variant: 'print', showTheory: false,
      scope: ac
        ? { tdiv: 0.2, vdiv: 5, idiv: 20, vpos: 0, ipos: 0, v0: false, c1: 0, c2: 0.25 }
        : { tdiv: 0.5, vdiv: 2, idiv: 10, vpos: -3, ipos: 0, v0: true, c1: 0.5, c2: 2.5 },
      acMeters: ac ? { voltage: lab.scopeVoltage, current: 'A1' } : null
    };
  }
  function fixLab(saved, lab) {
    const defaults = defaultLab(lab);
    const ls = Object.assign(defaults, saved || {});
    if (!ls.stand || !Array.isArray(ls.stand.blocks) || !Array.isArray(ls.stand.wires)) ls.stand = ST.emptyStand();
    if (!ls.stand.sw) ls.stand.sw = {};
    if (!Array.isArray(ls.meters) || ls.meters.length !== 3) ls.meters = defaultLab().meters;
    ls.meters = ls.meters.map(m => ({ mode: m && SIM.MODES[m.mode] ? m.mode : 'off' }));
    if (!Array.isArray(ls.incidents)) ls.incidents = [];
    if (!ls.pot || typeof ls.pot !== 'object') ls.pot = {};
    if (lab.ac) {
      const m = ls.acMeters || {};
      ls.acMeters = {
        voltage: ['V0', 'V1'].includes(m.voltage) ? m.voltage : lab.scopeVoltage,
        current: ['A1', 'A2', 'A3', 'A4'].includes(m.current) ? m.current : 'A1'
      };
    }
    return ls;
  }
  function freshState() {
    return { v: 1, student: { name: '', group: '' }, stand: String(1000 + Math.floor(Math.random() * 9000)), labs: {}, view: 'about' };
  }
  function load() {
    let s = null;
    try { const raw = localStorage.getItem(STORE); if (raw) s = JSON.parse(raw); } catch (e) { s = null; }
    if (!s || s.v !== 1 || typeof s.labs !== 'object') s = freshState();
    LABS.forEach(l => { s.labs[l.id] = fixLab(s.labs[l.id], l); });
    return s;
  }
  let S = load();
  let twin = SIM.makeTwin(S.stand);
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* хранилище недоступно */ } }, 250);
  }

  const ui = { lab: null, ev: null, confirm: {}, issues: new Set() };
  const labById = id => LABS.find(l => l.id === id);

  /* ---------- Утилиты ---------- */
  function fmtSmart(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    return SIM.fmtNum(v, a >= 100 ? 1 : a >= 10 ? 2 : 3);
  }
  function nomText(n) { return n === Infinity ? '∞' : n === 0 ? '0 (перемычка)' : n < 1e-3 ? SIM.fmtC(n) : SIM.fmtR(n); }
  function inputCells(lab) {
    const out = [];
    lab.tables.forEach(t => t.rows.forEach(r => r.forEach(c => { if (c.in) out.push(c); })));
    return out;
  }
  function makeCtx(lab, ls) {
    const memo = new Map();
    return {
      twin, lab, st: ls,
      val: id => twin.value(id),
      num: k => SIM.parseNum(ls.entries[k]),
      ideal: cfg => {
        const key = JSON.stringify(cfg);
        if (!memo.has(key)) memo.set(key, SIM.idealSolve(lab.bench, twin, cfg));
        return memo.get(key);
      }
    };
  }
  function timeText(t) { const d = new Date(t); return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }

  /* ---------- Проверка значений ---------- */
  function diagnose(v, e) {
    if (e !== 0 && v !== 0) {
      const r = v / e;
      if (Math.abs(r + 1) < 0.05) return ['знак?', 'Знак противоположный — проверьте полярность подключения прибора.'];
      const tests = [[1000, 'ед. изм.?', 'В 1000 раз больше ожидаемого — проверьте единицы (мА или А, мВ или В).'],
        [0.001, 'ед. изм.?', 'В 1000 раз меньше ожидаемого — проверьте единицы (мА или А, мВ или В).'],
        [10, '×10?', 'В 10 раз больше ожидаемого — проверьте запятую или предел прибора.'],
        [0.1, '÷10?', 'В 10 раз меньше ожидаемого — проверьте запятую или предел прибора.']];
      for (const [k, s, l] of tests) if (Math.abs(r / k - 1) < 0.12) return [s, l];
    }
    if (e === 0 || Math.abs(e) < 1e-9) return ['≠ 0', 'Значение должно быть близко к нулю.'];
    const dev = (v - e) / Math.abs(e) * 100;
    const sd = (dev > 0 ? '+' : '') + SIM.fmtNum(dev, Math.abs(dev) >= 10 ? 0 : 1) + ' %';
    return [sd, `Отличается от ожидаемого на ${sd}. Перепроверьте измерение или расчёт.`];
  }
  function checkCell(cell, raw, ctx) {
    if (raw == null || String(raw).trim() === '') return { state: 'empty', s: 'пусто', l: 'Ячейка не заполнена.' };
    const v = SIM.parseNum(raw);
    if (!isFinite(v)) return { state: 'bad', s: 'не число', l: 'Введите число, например 12,5.' };
    if (cell.check) {
      const r = cell.check(v, ctx) || {};
      return { state: r.state, s: r.state === 'ok' ? '' : (r.state === 'dep' ? 'нет данных' : 'неверно'), l: r.hint || '' };
    }
    const e = cell.exp(ctx);
    if (!isFinite(e)) return { state: 'dep', s: 'нет данных', l: cell.kind === 'err' ? 'Сначала заполните измеренное и расчётное значения.' : 'Недостаточно данных для проверки.' };
    const tol = cell.tol || { rel: 0.03, abs: 0.01 };
    if (Math.abs(v - e) <= Math.max(tol.abs, tol.rel * Math.abs(e))) return { state: 'ok', s: '', l: '' };
    const [s, l] = diagnose(v, e);
    return { state: 'bad', s, l };
  }
  function runCheck(lab, ls, countAttempt = true) {
    const ctx = makeCtx(lab, ls);
    const marks = {};
    inputCells(lab).forEach(c => { marks[c.in] = checkCell(c, ls.entries[c.in], ctx); });
    ls.marks = marks;
    if (countAttempt) ls.attempts = (ls.attempts || 0) + 1;
  }
  function labStats(lab) {
    const ls = S.labs[lab.id];
    const cells = inputCells(lab);
    const keys = new Set(cells.map(c => c.in));
    const filled = cells.filter(c => ls.entries[c.in] != null && String(ls.entries[c.in]).trim() !== '').length;
    const ok = Object.keys(ls.marks || {}).filter(k => keys.has(k) && ls.marks[k].state === 'ok').length;
    const qOk = ls.qChecked ? lab.questions.filter((q, i) => Number(ls.answers[i]) === q.ok && ls.answers[i] != null).length : null;
    const revealed = Object.keys(ls.revealed || {}).filter(k => ls.revealed[k]).length;
    const done = ok === cells.length && qOk === lab.questions.length;
    return { total: cells.length, filled, ok, checked: (ls.attempts || 0) > 0, attempts: ls.attempts || 0, qOk, qTotal: lab.questions.length, done, revealed, incidents: ls.incidents.length };
  }

  /* ---------- Каркас ---------- */
  const app = $('#app');
  function shell() {
    const groups = SIM.GROUPS.map(g => {
      const items = LABS.filter(l => l.group === g.id).map(l =>
        `<a class="nav-item" href="#${l.id}" data-nav="${l.id}"><span class="nav-code">${l.code}</span><span class="nav-t">${esc(l.title)}</span><span class="nav-st" data-navst="${l.id}"></span></a>`).join('');
      return `<div class="nav-group"><div class="nav-gt">${g.id} · ${esc(g.title)}</div>${items}</div>`;
    }).join('');
    const opts = [['about', 'О стенде']].concat(LABS.map(l => [l.id, `${l.code}. ${l.title}`]), [['report', 'Отчёт']])
      .map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    app.innerHTML = `
      <header class="top">
        <a class="brand" href="#about"><span class="brand-mark" aria-hidden="true"></span><span><b>Стенд ТОЭ</b><small>цифровой двойник лабораторного стенда</small></span></a>
        <div class="top-meta" id="top-meta"></div>
      </header>
      <div class="layout">
        <nav class="side" aria-label="Разделы">
          <a class="nav-item solo" href="#about" data-nav="about"><span class="nav-t">О стенде и симуляторе</span></a>
          ${groups}
          <a class="nav-item solo" href="#report" data-nav="report"><span class="nav-t">Отчёт</span></a>
          <div class="student">
            <label for="st-name">Студент</label>
            <input id="st-name" data-act="student" data-f="name" placeholder="Фамилия И. О." value="${esc(S.student.name)}">
            <label for="st-group">Группа</label>
            <input id="st-group" data-act="student" data-f="group" placeholder="Например, ЭТ-21" value="${esc(S.student.group)}">
          </div>
        </nav>
        <div class="mobile-nav"><label for="nav-select">Раздел</label><select id="nav-select" data-act="nav-select">${opts}</select></div>
        <main id="main" tabindex="-1"></main>
      </div>`;
  }
  function updateTopMeta() {
    const n = S.student.name ? esc(S.student.name) + (S.student.group ? ', ' + esc(S.student.group) : '') : 'Студент не указан';
    $('#top-meta').innerHTML = `<span>${n}</span><span class="dotsep">·</span><span>Стенд № ${esc(S.stand)}</span>`;
  }
  function updateNav() {
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === S.view));
    const sel = $('#nav-select');
    if (sel) sel.value = S.view;
    LABS.forEach(l => {
      const el = $(`[data-navst="${l.id}"]`);
      if (!el) return;
      const st = labStats(l);
      el.className = 'nav-st' + (st.done ? ' done' : st.checked ? ' work' : '');
      el.textContent = st.done ? '✓' : st.checked ? `${st.ok}/${st.total}` : st.filled ? `${st.filled}/${st.total}` : '';
      el.title = st.done ? 'Работа выполнена' : st.checked ? 'Верно по последней проверке' : st.filled ? 'Заполнено ячеек' : '';
    });
  }

  /* ---------- Маршрутизация ---------- */
  function route() {
    const h = (location.hash || '').replace('#', '');
    const v = h === 'report' || h === 'about' || labById(h) ? h : (S.view || 'about');
    S.view = v;
    save();
    const main = $('#main');
    if (v === 'about') renderAbout(main);
    else if (v === 'report') renderReport(main);
    else renderLab(main, labById(v));
    updateNav();
    updateTopMeta();
    window.scrollTo(0, 0);
  }

  /* =====================================================================
     Страница лабораторной работы
     ===================================================================== */
  function renderLab(main, lab) {
    ui.lab = lab;
    const ls = S.labs[lab.id];
    const variant = lab.variants ? `
      <div class="variant"><label for="variant">Номиналы схемы</label>
      <select id="variant" data-act="variant">${Object.keys(lab.variants).map(k =>
        `<option value="${k}" ${ls.variant === k ? 'selected' : ''}>${esc(lab.variants[k].label)}</option>`).join('')}</select>
      <p class="muted">На фото методички номиналы на рис. 3.8 исправлены от руки. Выберите вариант, который задал преподаватель.</p></div>` : '';
    main.innerHTML = `
      <article class="lab" data-lab="${lab.id}">
        <header class="lab-head">
          <div class="eyebrow">${lab.group} · лабораторная работа ${lab.code}</div>
          <h1>${esc(lab.title)}</h1>
          <p class="task"><b>Задание.</b> ${lab.task}</p>
          ${variant}
        </header>
        <div class="docs">
          <details class="doc" ${ls.attempts ? '' : 'open'}><summary>Общие сведения</summary><div class="doc-body theory">${lab.theory}</div></details>
          <details class="doc" open><summary>Порядок выполнения эксперимента</summary><div class="doc-body"><ol class="proc">${lab.procedure.map(p => `<li>${p}</li>`).join('')}</ol></div></details>
        </div>
        <section class="bench" aria-label="Стенд">
          <h2 class="sec-h">Схема опыта и сборка</h2>
          <div class="ref-row">
            <figure class="module ref-fig"><div class="m-title">Схема опыта по методичке</div><div class="schem-host" id="schem"></div>
              <figcaption class="muted small-note">${lab.ac ? 'Каналы A включают последовательно в измеряемую ветвь, каналы V — параллельно участку.' : 'Буквы — точки, между которыми измеряют величины из таблиц. Перемычка — место включения амперметра.'}</figcaption></figure>
            <div class="module m-asm">
              <div class="m-title">Проверка сборки</div>
              <ul class="checklist" id="checklist"></ul>
              <div class="m-subtitle">Журнал нарушений <span class="inc-count" id="inc-count"></span></div>
              <ul class="incidents" id="incidents"></ul>
            </div>
          </div>
          <p class="stand-hint muted">Щёлкните по двум гнёздам, чтобы подключить провод. Чтобы переподключить один конец, выберите провод и перетащите кружок у нужного конца. На узком экране стенд прокручивается вбок.</p>
          ${SV.html(lab, ls)}
          ${lab.transient ? scopePanel(ls, lab) : ''}
          ${lab.ac ? acMeterPanel(ls) : ''}
        </section>
        <section class="results" aria-label="Таблицы и графики">
          <div class="sec-row"><h2 class="sec-h">Таблицы${lab.charts.length ? ' и графики' : ''}</h2>
            ${lab.charts.length ? `<label class="switch"><input type="checkbox" data-act="theory-curves" ${ls.showTheory ? 'checked' : ''}><span>Расчётные кривые</span></label>` : ''}</div>
          <p class="muted hint-line">Вводите числа с запятой или точкой. Значения сохраняются в этом браузере. Графики строятся по мере заполнения.</p>
          ${lab.tables.map(t => tableHtml(lab, ls, t, false)).join('')}
          ${lab.charts.length ? `<div class="charts">${lab.charts.map(c => `<figure class="chart${c.small ? ' small' : ''}" data-chart="${c.id}"><figcaption>${chartTitle(c.title)}</figcaption><div class="chart-host"></div></figure>`).join('')}</div>` : ''}
          <div class="check-bar">
            <button class="btn primary" data-act="check">Проверить таблицы</button>
            <span class="score" id="score"></span>
          </div>
        </section>
        <section class="quiz" aria-label="Контрольные вопросы">
          <h2 class="sec-h">Контрольные вопросы</h2>
          <ol class="qs">${lab.questions.map((q, i) => questionHtml(lab, ls, q, i)).join('')}</ol>
          <div class="check-bar"><button class="btn" data-act="q-check">Проверить ответы</button><span class="score" id="qscore"></span></div>
        </section>
        <section class="concl" aria-label="Вывод">
          <h2 class="sec-h">Вывод по работе</h2>
          <textarea id="concl-${lab.id}" data-act="concl" rows="4" placeholder="Сформулируйте вывод: какие закономерности подтвердил эксперимент и каковы расхождения с расчётом.">${esc(ls.conclusion)}</textarea>
          <nav class="lab-pager">${pager(lab)}</nav>
        </section>
      </article>`;
    renderRef(lab, ls);
    SV.mount($('#stand'), {
      lab, ls, twin,
      changed: () => benchChanged(),
      getEv: () => ui.ev,
      loadDemo: () => loadDemo(lab)
    });
    ui.issues = null;
    refreshBench();
    renderCharts(lab, ls, main);
    updateScore();
    updateQuiz(lab, ls);
  }
  function loadDemo(lab) {
    const ls = S.labs[lab.id], d = lab.demo;
    if (!d) return;
    ls.stand = JSON.parse(JSON.stringify(d.stand));
    d.meters.forEach((m, k) => { ls.meters[k].mode = m; });
    if (d.gen) Object.assign(ls.gen, d.gen);
    if (lab.dynamicReference && ls.attempts) runCheck(lab, ls, false);
    save();
    renderLab($('#main'), lab);
    SV.ui.msg = d.note;
    SV.update(ui.ev);
  }
  function chartTitle(t) { return esc(t).replace(/_([A-Za-zА-Яа-я0-9]+)/g, '<sub>$1</sub>'); }
  function pager(lab) {
    const i = LABS.indexOf(lab);
    const prev = LABS[i - 1], next = LABS[i + 1];
    return (prev ? `<a class="btn ghost" href="#${prev.id}">← ${prev.code}. ${esc(prev.title)}</a>` : '<span></span>') +
      (next ? `<a class="btn ghost" href="#${next.id}">${next.code}. ${esc(next.title)} →</a>` : '<a class="btn ghost" href="#report">Отчёт →</a>');
  }

  /* ---------- Схема опыта (рисунок методички) ---------- */
  function renderRef(lab, ls) {
    const host = $('#schem');
    if (!host) return;
    const slotText = id => {
      const s = lab.slots.find(x => x.id === id);
      if (!s) return '';
      if (s.kind === 'combo') return 'по табл. 3.3';
      const noms = s.nominal(ls);
      if (noms.every(n => isFinite(n) && n >= 1 && n < 1000)) return noms.map(n => SIM.trimNum(n)).join(' / ') + ' Ом';
      return noms.map(n => (n === Infinity ? '∞' : n === 0 ? '0' : nomText(n))).join(' / ');
    };
    host.innerHTML = SIM.renderSchematic(lab.bench, {
      static: true, st: { pot: { RP: 5 }, flip: {}, jumpersOff: {}, meters: [] }, arm: null,
      slotValue: id => (lab.slots.some(x => x.id === id) ? 'x' : null),
      slotText, slotOpenText: () => '', srcOn: () => true, tripped: new Set(), jumperMeter: () => null, genOn: true
    });
  }

  /* ---------- Осциллограф ---------- */
  const TDIV = [0.05, 0.1, 0.2, 0.5, 1, 2], VDIV = [0.5, 1, 2, 5], IDIV = [1, 2, 5, 10, 20], POS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
  function scopePanel(ls, lab) {
    const sc = ls.scope;
    const v = lab.scopeVoltage || 'V1';
    if (sc.vpos == null) sc.vpos = -3;
    if (sc.ipos == null) sc.ipos = 0;
    const sel = (arr, v, act, unit, label) => `<select data-act="${act}" aria-label="${label}">${arr.map(x => `<option value="${x}" ${x === v ? 'selected' : ''}>${x > 0 && unit === 'дел' ? '+' : ''}${SIM.trimNum(x).replace('-', '−')} ${unit}</option>`).join('')}</select>`;
    return `<div class="module m-scope">
      <div class="m-title">Виртуальный осциллограф · каналы коннектора</div>
      <div class="scope-grid">
        <div class="scope-screen-wrap"><svg class="scope-screen" id="scope" viewBox="0 0 500 400" role="img" aria-label="Осциллограмма"></svg></div>
        <div class="scope-ctl">
          <div class="ch-row"><span class="ch-l">Развёртка</span>${sel(TDIV, sc.tdiv, 'sc-t', 'мс/дел', 'Развёртка')}</div>
          <div class="ch-row"><span class="ch-l"><span class="sw sw-v1"></span>${v} · напряжение</span>${sel(VDIV, sc.vdiv, 'sc-v', 'В/дел', 'Чувствительность ' + v)}${sel(POS, sc.vpos, 'sc-vp', 'дел', 'Положение нуля напряжения')}</div>
          <div class="ch-row"><span class="ch-l"><span class="sw sw-a1"></span>A1 · ток</span>${sel(IDIV, sc.idiv, 'sc-i', 'мА/дел', 'Чувствительность A1')}${sel(POS, sc.ipos, 'sc-ip', 'дел', 'Положение нуля A1')}</div>
          ${lab.ac ? '' : `<label class="chk"><input type="checkbox" data-act="sc-v0" ${sc.v0 ? 'checked' : ''}><span class="sw sw-v0"></span>V0 (масштаб и ноль как у V1)</label>`}
          <div class="cur-row"><label>Курсор 1, мс <input type="number" step="0.01" min="0" value="${sc.c1}" data-act="sc-c1"></label>
          <label>Курсор 2, мс <input type="number" step="0.01" min="0" value="${sc.c2}" data-act="sc-c2"></label></div>
          <p class="muted small-note">Перетащите курсор по экрану или введите время. ${lab.ac ? 'Отсчёт — от начала периода генератора.' : 'Отсчёт — от фронта импульса генератора (синхронизация).'}</p>
          <table class="readout" id="readout"></table>
        </div>
      </div></div>`;
  }
  function scopeSampler(ev) {
    const r = ev && ev.res;
    if (!r || !r.ok) return () => ({ v0: 0, v1: 0, a1: 0 });
    const idx = t => {
      if (!r.periodic) return 0;
      let tm = t % r.T; if (tm < 0) tm += r.T;
      let k = Math.round(tm / r.h) - 1;
      if (k < 0) k += r.steps;
      return Math.min(r.steps - 1, k);
    };
    return t => { const k = idx(t); return { v0: r.vAt('j:V0+', 'j:V0-', k), v1: r.vAt('j:V1+', 'j:V1-', k), a1: r.i('K:A1', k) }; };
  }
  function renderScope(ls) {
    const svg = $('#scope');
    if (!svg) return;
    const sc = ls.scope, smp = scopeSampler(ui.ev);
    const voltage = ui.lab.scopeVoltage || 'V1', vKey = voltage.toLowerCase();
    const showV0 = !ui.lab.ac && sc.v0;
    const span = sc.tdiv * 10;
    const z1 = 200 - (sc.vpos || 0) * 50, z2 = 200 - (sc.ipos || 0) * 50;
    const X = t => t / span * 500, Yv = v => z1 - v / sc.vdiv * 50, Yi = i => z2 - i / sc.idiv * 50;
    let g = '<rect x="0" y="0" width="500" height="400" class="scr-bg"/>';
    for (let i = 1; i < 10; i++) g += `<line x1="${i * 50}" x2="${i * 50}" y1="0" y2="400" class="scr-grid${i === 5 ? ' mid' : ''}"/>`;
    for (let j = 1; j < 8; j++) g += `<line y1="${j * 50}" y2="${j * 50}" x1="0" x2="500" class="scr-grid${j === 4 ? ' mid' : ''}"/>`;
    g += `<path d="M0 ${z1 - 6} L9 ${z1} L0 ${z1 + 6} z" class="zm zm-v1"/><path d="M0 ${z2 - 6} L9 ${z2} L0 ${z2 + 6} z" class="zm zm-a1"/>`;
    const N = 600, pv = [], pi = [], p0 = [];
    const clamp = y => Math.max(-4, Math.min(404, y));
    for (let k = 0; k <= N; k++) {
      const tms = span * k / N, r = smp(tms / 1000), x = X(tms).toFixed(1);
      pv.push(`${x},${clamp(Yv(r[vKey])).toFixed(1)}`);
      pi.push(`${x},${clamp(Yi(r.a1 * 1000)).toFixed(1)}`);
      p0.push(`${x},${clamp(Yv(r.v0)).toFixed(1)}`);
    }
    if (showV0) g += `<polyline points="${p0.join(' ')}" class="tr tr-v0"/>`;
    g += `<polyline points="${pi.join(' ')}" class="tr tr-a1"/><polyline points="${pv.join(' ')}" class="tr tr-v1"/>`;
    [sc.c1, sc.c2].forEach((c, k) => {
      if (c < 0 || c > span) return;
      g += `<line x1="${X(c)}" x2="${X(c)}" y1="0" y2="400" class="cur"/><text x="${X(c) + 4}" y="14" class="cur-t">${k + 1}</text>`;
    });
    g += `<text x="6" y="392" class="scr-t">${SIM.trimNum(sc.tdiv)} мс/дел · ${voltage} ${SIM.trimNum(sc.vdiv)} В/дел · A1 ${SIM.trimNum(sc.idiv)} мА/дел</text>`;
    if (!ls.power) g += '<text x="250" y="190" class="scr-t big" text-anchor="middle">Нет сигнала — включите «СЕТЬ»</text>';
    svg.innerHTML = g;
    const r1 = smp(sc.c1 / 1000), r2 = smp(sc.c2 / 1000);
    const f3 = v => SIM.fmtNum(v, Math.abs(v) >= 10 ? 2 : 3);
    $('#readout').innerHTML = `<thead><tr><th></th><th>Курсор 1</th><th>Курсор 2</th></tr></thead><tbody>
      <tr><th>t, мс</th><td>${f3(sc.c1)}</td><td>${f3(sc.c2)}</td></tr>
      <tr><th>${voltage}, В</th><td>${f3(r1[vKey])}</td><td>${f3(r2[vKey])}</td></tr>
      <tr><th>A1, мА</th><td>${f3(r1.a1 * 1000)}</td><td>${f3(r2.a1 * 1000)}</td></tr>
      ${ui.lab.ac ? '' : `<tr><th>V0, В</th><td>${f3(r1.v0)}</td><td>${f3(r2.v0)}</td></tr>`}
      <tr><th>Δt, мс</th><td colspan="2">${f3(sc.c2 - sc.c1)}</td></tr></tbody>`;
  }

  const AC_READINGS = [
    ['um', 'Амплитуда U<sub>m</sub>', 'В'], ['im', 'Амплитуда I<sub>m</sub>', 'мА'],
    ['u', 'Действующее напряжение U', 'В'], ['i', 'Действующий ток I', 'мА'],
    ['t', 'Период T', 'мс'], ['f', 'Частота f', 'Гц'], ['phase', 'Сдвиг фаз φ', '°'],
    ['x', 'Реактивное сопротивление X', 'кОм'], ['cap', 'Ёмкость C по X и f', 'мкФ']
  ];
  function acMeterPanel(ls) {
    const select = (key, channels) => `<select data-act="ac-meter-channel" data-channel="${key}">${channels.map(c =>
      `<option value="${c}" ${c === ls.acMeters[key] ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
    return `<div class="module m-scope">
      <div class="m-title">Приборы II</div>
      <div class="ac-controls scope-ctl">
        <label>Напряжение ${select('voltage', ['V0', 'V1'])}</label>
        <label>Ток ${select('current', ['A1', 'A2', 'A3', 'A4'])}</label>
      </div>
      <p id="ac-meter-status" class="muted small-note"></p>
      <table class="readout" aria-label="Показания приборов"><tbody>${AC_READINGS.map(([key, label, unit]) =>
        `<tr><th scope="row">${label}, ${unit}</th><td><output data-ac-reading="${key}">—</output></td></tr>`).join('')}</tbody></table>
    </div>`;
  }
  function renderAcMeters(ls) {
    const { voltage, current } = ls.acMeters;
    const connected = c => ST.wired(ls.stand, `j:${c}+`) && ST.wired(ls.stand, `j:${c}-`);
    const v = connected(voltage), i = connected(current);
    const sine = ls.gen.form === 'sine';
    const values = sine ? ST.sineReadings(ui.ev, voltage, current) : {};
    const status = !ls.power ? 'Включите «СЕТЬ».' : !sine ? 'Выберите синусоидальный сигнал.'
      : !v || !i ? 'Подключите выбранные каналы на стенде.'
      : values.phase == null ? 'На одном или обоих каналах нет сигнала.' : '';
    $('#ac-meter-status').textContent = status;
    $$('[data-ac-reading]').forEach(el => {
      const k = el.dataset.acReading;
      const valid = ['u', 'um', 't', 'f'].includes(k) ? v : ['i', 'im'].includes(k) ? i : v && i;
      el.textContent = valid ? fmtSmart(values[k]) : '—';
    });
  }

  /* ---------- Обновление стенда ---------- */
  function addIncident(ls, text) {
    ls.incidents.push({ t: Date.now(), text });
    if (ls.incidents.length > 80) ls.incidents = ls.incidents.slice(-80);
  }
  function refreshBench() {
    const lab = ui.lab, ls = S.labs[lab.id];
    if (!$('#stand')) return;
    const ev = ST.evaluate(ls, twin, lab.ac);
    ui.ev = ev;
    // новые нарушения — в журнал (уже существующие при открытии страницы не дублируем)
    const keys = new Set(ev.issues.map(i => i.key));
    if (ui.issues) ev.issues.forEach(i => { if (!ui.issues.has(i.key)) addIncident(ls, i.text); });
    ui.issues = keys;
    const led = $('#pwr-led');
    if (led) { led.classList.toggle('on', !!ls.power); $('#pwr-t').textContent = ls.power ? 'питание включено' : 'питание выключено'; }
    $$('[data-trip]').forEach(el => el.classList.toggle('on', ev.tripped.has('S:' + el.dataset.trip)));
    const turns = $('#gu3-turns');
    if (turns) turns.textContent = SIM.fmtNum(ls.gu.GU3.set * 10, 2) + ' об.';
    ev.readings.forEach((r, k) => {
      const val = $('#lcd-' + k);
      if (!val) return;
      val.textContent = r.kind === 'off' ? '' : r.text;
      $('#lcd-u-' + k).textContent = r.kind === 'off' ? '' : r.unit;
      $('#lcd-ann-' + k).textContent = r.kind === 'V' ? (r.mode.ac ? 'V~' : 'V⎓') : r.kind === 'A' ? 'A⎓' : r.kind === 'R' ? 'Ω' : '';
      val.closest('.lcd').classList.toggle('off', r.kind === 'off');
      const warns = (r.err ? [r.err] : []).concat(r.warn || []);
      $('#warn-' + k).innerHTML = warns.map(w => `<li>${esc(w)}</li>`).join('');
    });
    SV.update(ev);
    $('#checklist').innerHTML = assemblyItems(lab, ls, ev).map(it =>
      `<li class="${it.ok === true ? 'ok' : it.ok === false ? 'bad' : 'info'}"><span class="ic" aria-hidden="true">${it.ok === true ? '✓' : it.ok === false ? '✕' : '•'}</span><span>${it.text}${it.sub && it.sub.length ? `<ul class="sub">${it.sub.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</span></li>`).join('');
    renderIncidents(ls);
    if (lab.transient) renderScope(ls);
    if (lab.ac) renderAcMeters(ls);
  }
  function renderIncidents(ls) {
    const list = $('#incidents');
    if (!list) return;
    const n = ls.incidents.length;
    $('#inc-count').textContent = n ? `· ${n}` : '';
    list.innerHTML = n
      ? ls.incidents.slice(-6).reverse().map(i => `<li><time>${timeText(i.t)}</time> ${esc(i.text)}</li>`).join('') + (n > 6 ? `<li class="muted">…и ещё ${n - 6} в отчёте</li>` : '')
      : '<li class="muted">Нарушений нет. Короткие замыкания, перегрузки и ошибки с приборами записываются сюда — так, как они испортили бы настоящий стенд.</li>';
  }
  function benchChanged() { save(); refreshBench(); }

  function generatorChanged(ls) {
    const lab = ui.lab;
    if (lab.dynamicReference) {
      if (ls.attempts) {
        runCheck(lab, ls, false);
        applyMarks(lab, ls);
        updateScore();
        updateNav();
      }
      const ctx = makeCtx(lab, ls);
      inputCells(lab).forEach(cell => {
        const label = $(`[data-cell="${cell.in}"] .ref`);
        if (label) label.textContent = '≈ ' + fmtSmart(cell.exp(ctx));
      });
    }
    const amp = $('[data-act="gen-amp-exact"]'), f = $('[data-act="gen-f-exact"]');
    if (amp) amp.value = ls.gen.amp;
    if (f) f.value = ls.gen.f;
    benchChanged();
  }

  function assemblyItems(lab, ls, ev) {
    const items = [];
    const topo = ST.checkTopology(lab, ls);
    if (topo.ok) items.push({ ok: true, text: 'Цепь собрана по схеме опыта' + (topo.variant ? ` <span class="muted">(${esc(topo.variant)})</span>` : '') });
    else items.push({ ok: false, text: 'Цепь пока не совпадает со схемой опыта', sub: topo.msgs });
    topo.notes.forEach(t => items.push({ ok: null, text: esc(t) }));
    const use = ST.meterUse(ls, ev);
    for (const a of lab.assembly) {
      if (a.type === 'power') items.push({ ok: !!ls.power, text: ls.power ? 'Питание включено' : 'Включите «СЕТЬ» блока генераторов' });
      else if (a.type === 'ammeter') items.push({ ok: use.amm, text: use.amm ? 'Амперметр подключён (гнёзда mA и COM или A1…A4)' : 'Подключите амперметр: мультиметр в режиме A⎓, провода в гнёзда mA и COM' });
      else if (a.type === 'voltmeter') items.push({ ok: use.volt, text: use.volt ? 'Вольтметр подключён (гнёзда VΩ и COM или V0, V1)' : 'Подключите вольтметр: мультиметр в режиме V⎓, провода в гнёзда VΩ и COM' });
      else if (a.type === 'noerr') {
        const n = ev.issues.length;
        items.push({ ok: !n, text: n ? 'Есть нарушения — см. журнал ниже' : 'Аварийных режимов нет' });
      } else if (a.type === 'custom') {
        const r = a.fn(ls, ev, twin);
        items.push({ ok: r.ok, text: esc(r.text) });
      }
    }
    return items;
  }

  /* ---------- Таблицы ---------- */
  function tableHtml(lab, ls, t, readonly) {
    const head = [], body = [];
    let inBody = false;
    t.rows.forEach(r => { if (!inBody && r.every(c => c.h != null)) head.push(r); else { inBody = true; body.push(r); } });
    const ctx = readonly || ls.revealed[t.id] ? makeCtx(lab, ls) : null;
    const span = c => `${c.cs ? ` colspan="${c.cs}"` : ''}${c.rs ? ` rowspan="${c.rs}"` : ''}`;
    const cellHtml = (c, inHead) => {
      if (c.h != null) return inHead ? `<th${span(c)}>${c.h}</th>` : `<th scope="row" class="${c.left ? 'left' : ''}"${span(c)}>${c.h}</th>`;
      if (c.fixed != null) return `<td class="fixed"${span(c)}>${c.fixed}</td>`;
      const mk = ls.marks[c.in];
      const cls = mk ? mk.state : '';
      const raw = ls.entries[c.in] == null ? '' : ls.entries[c.in];
      let ref = '';
      if (ls.revealed[t.id] && ctx) {
        let e = NaN;
        try { e = c.exp ? c.exp(ctx) : NaN; } catch (err) { e = NaN; }
        ref = `<span class="ref" title="Эталонное значение">≈ ${isFinite(e) ? fmtSmart(e) : '—'}</span>`;
      }
      const hint = mk && mk.state !== 'ok' && mk.s ? `<span class="cell-hint" title="${esc(mk.l)}">${esc(mk.s)}</span>` : '';
      const pre = c.pre ? `<span class="pre">${c.pre}</span>` : '';
      if (readonly) return `<td class="inp ro ${cls}">${pre}<span class="val">${raw === '' ? '—' : esc(raw)}</span>${hint}</td>`;
      return `<td class="inp ${cls}" data-cell="${c.in}">${pre}<input class="cell-in" id="in-${lab.id}-${c.in}" data-key="${c.in}" inputmode="decimal" autocomplete="off" spellcheck="false" value="${esc(raw)}" aria-label="${esc(t.title)}: ${esc(c.in)}">${hint}${ref}</td>`;
    };
    const revealBtn = readonly ? '' : ls.revealed[t.id]
      ? '<span class="muted small-note">Эталон показан — это отмечено в отчёте.</span>'
      : `<button class="btn ghost tiny" data-act="reveal" data-t="${t.id}">${ui.confirm['reveal-' + t.id] ? 'Показать? Это отметится в отчёте' : 'Показать эталон'}</button>`;
    return `<figure class="tbl" data-table="${t.id}">
      <figcaption><b>${esc(t.title)}</b>${t.caption ? ` <span class="muted">— ${esc(t.caption)}</span>` : ''}</figcaption>
      <div class="tbl-wrap"><table class="lab-table">
        ${head.length ? `<thead>${head.map(r => `<tr>${r.map(c => cellHtml(c, true)).join('')}</tr>`).join('')}</thead>` : ''}
        <tbody>${body.map(r => `<tr>${r.map(c => cellHtml(c, false)).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <div class="tbl-foot">${revealBtn}</div></figure>`;
  }
  function updateScore() {
    const lab = ui.lab, el = $('#score');
    if (!el || !lab) return;
    const st = labStats(lab);
    if (!st.checked) { el.innerHTML = `<span class="muted">Заполнено ${st.filled} из ${st.total}</span>`; return; }
    const cls = st.ok === st.total ? 'good' : 'part';
    el.innerHTML = `<span class="pill ${cls}">${st.ok === st.total ? '✓ ' : ''}Верно ${st.ok} из ${st.total}</span><span class="muted">попыток: ${st.attempts}${st.revealed ? ' · эталон просмотрен' : ''}</span>`;
  }
  function applyMarks(lab, ls) {
    $$('td[data-cell]').forEach(td => {
      const mk = ls.marks[td.dataset.cell];
      td.classList.remove('ok', 'bad', 'dep', 'empty');
      const old = td.querySelector('.cell-hint');
      if (old) old.remove();
      if (!mk) return;
      td.classList.add(mk.state);
      if (mk.state !== 'ok' && mk.s) {
        const sp = document.createElement('span');
        sp.className = 'cell-hint';
        sp.title = mk.l;
        sp.textContent = mk.s;
        td.querySelector('input').after(sp);
      }
    });
  }

  /* ---------- Графики ---------- */
  function renderCharts(lab, ls, root) {
    if (!lab.charts.length) return;
    const ctx = makeCtx(lab, ls);
    lab.charts.forEach(ch => {
      const host = root.querySelector(`[data-chart="${ch.id}"] .chart-host`);
      if (!host) return;
      SIM.renderChart(host, Object.assign({}, ch, { series: ch.series(ctx) }), { showTheory: !!ls.showTheory });
    });
  }
  let chartTimer = null;
  function scheduleCharts() {
    clearTimeout(chartTimer);
    chartTimer = setTimeout(() => { if (ui.lab && S.view === ui.lab.id) renderCharts(ui.lab, S.labs[ui.lab.id], $('#main')); }, 120);
  }

  /* ---------- Вопросы ---------- */
  function questionHtml(lab, ls, q, i) {
    return `<li class="q" data-q="${i}"><p class="q-t">${esc(q.q)}</p><div class="opts">${q.a.map((a, j) =>
      `<label class="opt"><input type="radio" name="q-${lab.id}-${i}" value="${j}" data-act="answer" data-q="${i}" ${Number(ls.answers[i]) === j && ls.answers[i] != null ? 'checked' : ''}><span>${esc(a)}</span></label>`).join('')}</div>
      <p class="why" hidden></p></li>`;
  }
  function updateQuiz(lab, ls) {
    if (!ls.qChecked) { $('#qscore').textContent = ''; return; }
    let ok = 0;
    lab.questions.forEach((q, i) => {
      const li = $(`li.q[data-q="${i}"]`);
      const right = Number(ls.answers[i]) === q.ok && ls.answers[i] != null;
      if (right) ok++;
      li.classList.toggle('ok', right);
      li.classList.toggle('bad', !right);
      const why = li.querySelector('.why');
      why.hidden = false;
      why.innerHTML = (right ? '<b>Верно.</b> ' : ls.answers[i] == null ? '<b>Нет ответа.</b> ' : '<b>Неверно.</b> ') + esc(q.why);
    });
    $('#qscore').innerHTML = `<span class="pill ${ok === lab.questions.length ? 'good' : 'part'}">${ok === lab.questions.length ? '✓ ' : ''}Верно ${ok} из ${lab.questions.length}</span>`;
  }

  /* =====================================================================
     О стенде
     ===================================================================== */
  function renderAbout(main) {
    ui.lab = null;
    const inv = { R: [], C: [], P: [] };
    SIM.INVENTORY.forEach(it => inv[it.kind].push(SIM.itemLabel(it.id)));
    main.innerHTML = `
      <article class="about">
        <header class="lab-head">
          <div class="eyebrow">Комплект типового лабораторного оборудования</div>
          <h1>Теоретические основы электротехники</h1>
          <p class="lead">Цифровой двойник стенда «Учебная техника» для подготовки к лабораторным работам вне учебного времени.
          Собирайте цепи на наборной панели так же, как на настоящем стенде: втыкайте миниблоки в гнёзда, соединяйте их проводами
          с источниками и приборами. Двойник считает именно то, что вы собрали, и предупреждает об ошибках, которые на реальном стенде
          привели бы к короткому замыканию, перегреву или порче прибора.</p>
        </header>
        <div class="about-grid">
          <figure class="photo"><img src="img/stand.jpg" alt="Лабораторный стенд: блок генераторов напряжений, блок мультиметров, измеритель мощностей, коннектор, наборная панель и активная нагрузка" loading="lazy">
            <figcaption>Стенд в лаборатории: блок генераторов напряжений (212.2), блок мультиметров (508.2), измеритель мощностей (507.3), коннектор (335.1), наборная панель (305), активная нагрузка (306.1).</figcaption></figure>
          <section class="howto module">
            <div class="m-title">Как работать в симуляторе</div>
            <ol>
              <li>Выберите работу в меню и прочитайте «Общие сведения» и порядок выполнения.</li>
              <li>Щёлкните миниблок в наборе и затем гнездо на панели. Выводы миниблока встанут в два соседних гнезда — они должны принадлежать <b>разным</b> узлам. Клавиша R или правая кнопка поворачивает миниблок.</li>
              <li>Щёлкните по двум гнёздам, чтобы подключить провод. Одно гнездо вмещает до четырёх проводов. Для переподключения щёлкните по проводу и перетащите кружок у нужного конца в другое гнездо.</li>
              <li>Наведите курсор на гнездо — подсветятся гнёзда его узла и всё, что с ним соединено.</li>
              <li>Амперметр включают вместо перемычки (гнёзда mA и COM), вольтметр — параллельно участку (гнёзда VΩ и COM).</li>
              <li>«Проверка сборки» сравнивает собранную цепь со схемой опыта, «Журнал нарушений» записывает аварийные режимы.</li>
              <li>Запишите показания в таблицы и нажмите «Проверить таблицы». Графики строятся автоматически.</li>
            </ol>
          </section>
        </div>
        <section class="doc-sec">
          <h2 class="sec-h">Что считается нарушением</h2>
          <ul class="rules">
            <li>Короткое замыкание или перегрузка источника — срабатывает защита «I&gt;» (0,2 А).</li>
            <li>Рассеиваемая мощность резистора больше 2 Вт — на реальном стенде миниблок перегреется.</li>
            <li>Электролитический конденсатор в обратной полярности или выше номинального напряжения.</li>
            <li>Измерение сопротивления в цепи под напряжением.</li>
            <li>Щуп в гнезде mA при измерении напряжения — прибор закорачивает участок цепи.</li>
            <li>Смена рода работы мультиметра при подключённых щупах.</li>
          </ul>
        </section>
        <section class="doc-sec">
          <h2 class="sec-h">Блок генераторов напряжений</h2>
          <p>Генератор состоит из источника синусоидальных напряжений, генератора напряжений специальной формы и генератора постоянных напряжений.
          Все генераторы включаются общим выключателем «СЕТЬ» и защищены от внутренних коротких замыканий плавким предохранителем 2 А.
          Все источники гальванически изолированы друг от друга и защищены от перегрузок и внешних коротких замыканий самовосстанавливающимися
          предохранителями с номинальным током 0,2 А. О срабатывании предохранителя свидетельствует индикатор «I&gt;».</p>
          <p>Генератор напряжений специальной формы вырабатывает синусоидальный, прямоугольный двуполярный или прямоугольный однополярный сигнал
          в зависимости от положения переключателя «ФОРМА». Частота регулируется десятиоборотным потенциометром «ЧАСТОТА» и не зависит
          ни от формы и амплитуды сигнала, ни от тока нагрузки.</p>
          <p>Генератор постоянных напряжений содержит три источника стабилизированного напряжения 15 В, гальванически изолированных друг от друга.
          Напряжение одного из них регулируется от 0 до 15 В десятиоборотным потенциометром. Выходные сопротивления источников близки к нулю,
          все они допускают работу с обратным током. Для получения напряжений больше 15 В их можно соединять последовательно.
          Для исключения источников из собранной цепи используются тумблеры.</p>
        </section>
        <section class="doc-sec">
          <h2 class="sec-h">Наборная панель и миниблоки</h2>
          <div class="about-grid">
            <div>
              <p>Наборная панель служит для расположения миниблоков в соответствии со схемой опыта. Гнёзда панели соединены в узлы линиями:
              в двух верхних и двух нижних полосах — по четыре гнезда (квадраты), в четырёх средних рядах — по два, сверху и снизу — шины
              из двенадцати гнёзд. Часть соединений выполняется автоматически при установке миниблоков, остальные — проводами и перемычками.</p>
              <p>Для измерения тока в ветви удаляется одна из перемычек, и вместо неё в образовавшийся разрыв включается амперметр.
              Для измерения напряжения вольтметр включается параллельно рассматриваемому элементу.</p>
              <p>Миниблоки — отдельные элементы цепей в прозрачных корпусах со штырями для гнёзд наборной панели. В двойнике у каждого миниблока свой
              небольшой разброс номинала, как у настоящих деталей, поэтому измерения немного отличаются от расчёта.</p>
              <dl class="inv">
                <dt>Резисторы, 2 Вт</dt><dd>${inv.R.map(esc).join(', ')}</dd>
                <dt>Конденсаторы</dt><dd>${inv.C.map(esc).join(', ')} (10, 100 и 470 мкФ — электролитические, полярные)</dd>
                <dt>Прочее</dt><dd>потенциометр 1 кОм, выключатель, перемычки</dd>
              </dl>
            </div>
            <figure class="photo"><img src="img/miniblocks.jpg" alt="Контейнер с набором миниблоков" loading="lazy"><figcaption>Набор миниблоков по теории электрических цепей и основам электроники.</figcaption></figure>
          </div>
        </section>
        <section class="doc-sec">
          <h2 class="sec-h">Блок мультиметров</h2>
          <p>Блок предназначен для измерения напряжений, токов и сопротивлений. В нём установлены мультиметры MY60 с источником питания
          и предохранителями защиты токовых цепей. Для надёжной длительной работы мультиметров соблюдайте правила:</p>
          <ul class="rules">
            <li>Не превышайте допустимых перегрузочных значений для каждого рода работы.</li>
            <li>Когда порядок измеряемой величины неизвестен, устанавливайте переключатель пределов на наибольшую величину.</li>
            <li>Перед тем как повернуть переключатель для смены рода работы (не для изменения предела!), отключайте щупы от цепи.</li>
            <li>Не измеряйте сопротивление в цепи, к которой подведено напряжение.</li>
            <li>Не измеряйте ёмкость конденсаторов, не убедившись, что они разряжены.</li>
          </ul>
          <p>У каждого мультиметра три гнезда: <b>mA</b> — для измерения тока (внутри — шунт, соединённый с COM), <b>COM</b> — общее,
          <b>VΩ</b> — для напряжения и сопротивления. В двойнике дисплей при перегрузке показывает «1», как настоящий прибор.</p>
        </section>
        <section class="doc-sec">
          <h2 class="sec-h">Коннектор и виртуальные приборы</h2>
          <p>Коннектор служит для ввода измеряемых токов и напряжений в компьютер (программа «ВП ТОЭ»). Приборы V0, V1, A1…A4 на его панели
          включаются в цепь как обычные вольтметры и амперметры. В двойнике рядом с гнёздами показаны их средние значения, а в работе 4
          каналы V0, V1 и A1 выводятся на виртуальный осциллограф.</p>
        </section>
        <section class="doc-sec module settings">
          <div class="m-title">Номер стенда</div>
          <p>Номер задаёт разброс номиналов миниблоков и источников. У студентов с разными номерами получаются немного разные измерения.
          Преподаватель может назначить номер, чтобы воспроизвести эталонные значения.</p>
          <div class="inline-form"><label for="stand-no">Стенд №</label><input id="stand-no" value="${esc(S.stand)}" inputmode="numeric" maxlength="12">
          <button class="btn" data-act="stand-apply">${ui.confirm.stand ? 'Измерения изменятся — применить?' : 'Применить'}</button></div>
        </section>
      </article>`;
  }

  /* =====================================================================
     Отчёт
     ===================================================================== */
  function renderReport(main) {
    ui.lab = null;
    const rows = LABS.map(l => {
      const st = labStats(l);
      return `<tr><th scope="row" class="left"><a href="#${l.id}">${l.code}. ${esc(l.title)}</a></th>
        <td>${st.checked ? `${st.ok} / ${st.total}` : `<span class="muted">заполнено ${st.filled} / ${st.total}</span>`}</td>
        <td>${st.attempts || '—'}</td><td>${st.qOk == null ? '—' : `${st.qOk} / ${st.qTotal}`}</td>
        <td>${st.incidents || '—'}</td><td>${st.revealed ? 'да' : '—'}</td>
        <td>${st.done ? '<span class="pill good">✓ выполнена</span>' : st.checked || st.filled ? '<span class="pill part">в работе</span>' : '<span class="muted">не начата</span>'}</td></tr>`;
    }).join('');
    const details = LABS.filter(l => labStats(l).filled || S.labs[l.id].conclusion || S.labs[l.id].incidents.length).map(l => {
      const ls = S.labs[l.id];
      const qs = ls.qChecked ? `<p><b>Контрольные вопросы:</b> ${l.questions.filter((q, i) => Number(ls.answers[i]) === q.ok && ls.answers[i] != null).length} из ${l.questions.length} верно.</p>` : '';
      const inc = ls.incidents.length ? `<p><b>Нарушения при работе со стендом (${ls.incidents.length}):</b></p><ul class="incidents rep">${ls.incidents.slice(-10).map(i => `<li><time>${timeText(i.t)}</time> ${esc(i.text)}</li>`).join('')}</ul>` : '';
      return `<section class="rep-lab" data-replab="${l.id}">
        <h3>${l.code}. ${esc(l.title)}</h3>
        ${l.variants ? `<p class="muted">Номиналы: ${esc(l.variants[ls.variant || 'print'].label)}</p>` : ''}
        ${l.tables.map(t => tableHtml(l, ls, t, true)).join('')}
        ${l.charts.length ? `<div class="charts">${l.charts.map(c => `<figure class="chart${c.small ? ' small' : ''}" data-chart="${c.id}"><figcaption>${chartTitle(c.title)}</figcaption><div class="chart-host"></div></figure>`).join('')}</div>` : ''}
        ${qs}${inc}
        ${ls.conclusion ? `<p><b>Вывод.</b> ${esc(ls.conclusion)}</p>` : ''}
      </section>`;
    }).join('');
    main.innerHTML = `
      <article class="report">
        <header class="lab-head">
          <div class="eyebrow">Отчёт по лабораторным работам</div>
          <h1>${S.student.name ? esc(S.student.name) : 'Студент не указан'}</h1>
          <p class="lead">${S.student.group ? 'Группа ' + esc(S.student.group) + ' · ' : ''}стенд № ${esc(S.stand)} · ${new Date().toLocaleDateString('ru-RU')}</p>
          <div class="inline-form rep-student">
            <label for="rep-name">Студент</label><input id="rep-name" data-act="student" data-f="name" placeholder="Фамилия И. О." value="${esc(S.student.name)}">
            <label for="rep-group">Группа</label><input id="rep-group" data-act="student" data-f="group" placeholder="ЭТ-21" value="${esc(S.student.group)}">
          </div>
        </header>
        <div class="tbl-wrap"><table class="lab-table summary">
          <thead><tr><th>Работа</th><th>Таблицы, верно</th><th>Попыток</th><th>Вопросы</th><th>Нарушения</th><th>Эталон смотрели</th><th>Статус</th></tr></thead>
          <tbody>${rows}</tbody></table></div>
        <div class="report-actions">
          <button class="btn primary" data-act="copy-summary">Скопировать сводку</button>
          ${IN_FRAME ? '' : '<button class="btn" data-act="print">Печать / PDF</button><button class="btn" data-act="export">Сохранить прогресс в файл</button>'}
          <label class="btn file-btn">Загрузить прогресс из файла<input type="file" accept="application/json,.json" data-act="import" hidden></label>
          <button class="btn ghost danger" data-act="reset-all">${ui.confirm.reset ? 'Удалить все данные? Нажмите ещё раз' : 'Сбросить все данные'}</button>
        </div>
        <p class="muted" id="report-msg" aria-live="polite"></p>
        <textarea class="copy-area" id="copy-area" hidden readonly></textarea>
        ${details || '<p class="muted">Пока нет заполненных таблиц. Начните с <a href="#l1">работы 1 «Закон Ома»</a>.</p>'}
      </article>`;
    LABS.forEach(l => {
      const sec = main.querySelector(`[data-replab="${l.id}"]`);
      if (sec) renderCharts(l, S.labs[l.id], sec);
    });
  }
  function summaryText() {
    const lines = [`Стенд ТОЭ — отчёт по лабораторным работам`,
      `Студент: ${S.student.name || '—'}; группа: ${S.student.group || '—'}; стенд № ${S.stand}; ${new Date().toLocaleDateString('ru-RU')}`];
    LABS.forEach(l => {
      const st = labStats(l);
      lines.push(`${l.code}. ${l.title}: таблицы ${st.checked ? `${st.ok}/${st.total} верно, попыток ${st.attempts}` : `заполнено ${st.filled}/${st.total}`}; вопросы ${st.qOk == null ? '—' : `${st.qOk}/${st.qTotal}`}; нарушений ${st.incidents}${st.revealed ? '; эталон просмотрен' : ''}${st.done ? '; ВЫПОЛНЕНА' : ''}`);
    });
    return lines.join('\n');
  }

  /* =====================================================================
     События
     ===================================================================== */
  function curLab() { return ui.lab ? S.labs[ui.lab.id] : null; }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    const ls = curLab();
    switch (act) {
      case 'gu-fine': {
        const g = ls.gu.GU3;
        g.set = Math.min(1, Math.max(0, Math.round((g.set + Number(t.dataset.d)) * 20000) / 20000));
        const r = $('[data-act="gu-set"]'); if (r) r.value = g.set;
        benchChanged();
        break;
      }
      case 'pot-fine': {
        const id = t.dataset.pot;
        const cur = ls.pot[id] != null ? ls.pot[id] : 5;
        ls.pot[id] = Math.min(10, Math.max(0, Math.round((cur + Number(t.dataset.d)) * 100) / 100));
        const r = $(`#pot-${id}`); if (r) r.value = ls.pot[id];
        const o = $(`#potv-${id}`); if (o) o.textContent = SIM.fmtNum(ls.pot[id], 2);
        benchChanged();
        break;
      }
      case 'gen-form':
        ls.gen.form = t.dataset.v;
        $$('[data-act="gen-form"]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === ls.gen.form)));
        generatorChanged(ls);
        break;
      case 'gen-amp-fine':
        ls.gen.amp = Math.min(10.2, Math.max(0, Math.round((ls.gen.amp + Number(t.dataset.d)) * 100) / 100));
        $('[data-act="gen-amp"]').value = ls.gen.amp;
        generatorChanged(ls);
        break;
      case 'gen-f-fine': {
        const d = Number(t.dataset.d);
        const f = d === 0.95 || d === 1.05 ? ls.gen.f * d : ls.gen.f + d;
        ls.gen.f = Math.min(SV.FREQ_MAX, Math.max(SV.FREQ_MIN, Math.round(f)));
        $('[data-act="gen-f"]').value = SV.fToX(ls.gen.f);
        $('#freq-disp').textContent = SV.freqText(ls.gen.f);
        generatorChanged(ls);
        break;
      }
      case 'check':
        runCheck(ui.lab, ls);
        save();
        applyMarks(ui.lab, ls);
        updateScore();
        updateNav();
        break;
      case 'reveal': {
        const id = t.dataset.t, key = 'reveal-' + id;
        if (!ui.confirm[key]) { ui.confirm[key] = true; t.textContent = 'Показать? Это отметится в отчёте'; return; }
        ui.confirm[key] = false;
        ls.revealed[id] = true;
        save();
        const fig = t.closest('figure.tbl');
        const tdef = ui.lab.tables.find(x => x.id === id);
        const tmp = document.createElement('div');
        tmp.innerHTML = tableHtml(ui.lab, ls, tdef, false);
        fig.replaceWith(tmp.firstElementChild);
        updateScore();
        break;
      }
      case 'q-check':
        ls.qChecked = true;
        save();
        updateQuiz(ui.lab, ls);
        updateNav();
        break;
      case 'stand-apply': {
        const v = ($('#stand-no').value || '').trim();
        if (!v) return;
        if (!ui.confirm.stand && v !== S.stand) { ui.confirm.stand = true; t.textContent = 'Измерения изменятся — применить?'; return; }
        ui.confirm.stand = false;
        S.stand = v;
        twin = SIM.makeTwin(S.stand);
        save();
        updateTopMeta();
        t.textContent = 'Применено';
        break;
      }
      case 'copy-summary': {
        const text = summaryText();
        const msg = $('#report-msg');
        const fallback = () => { const ta = $('#copy-area'); ta.hidden = false; ta.value = text; ta.select(); msg.textContent = 'Скопируйте выделенный текст (Ctrl+C).'; };
        try { navigator.clipboard.writeText(text).then(() => { msg.textContent = 'Сводка скопирована — вставьте её в сообщение преподавателю.'; }, fallback); }
        catch (err) { fallback(); }
        break;
      }
      case 'print': window.print(); break;
      case 'export': {
        const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `стенд-тоэ-${(S.student.name || 'прогресс').replace(/\s+/g, '_')}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        break;
      }
      case 'reset-all': {
        if (!ui.confirm.reset) { ui.confirm.reset = true; t.textContent = 'Удалить все данные? Нажмите ещё раз'; return; }
        ui.confirm.reset = false;
        S = freshState();
        LABS.forEach(l => { S.labs[l.id] = fixLab(null, l); });
        twin = SIM.makeTwin(S.stand);
        S.view = 'report';
        save();
        shell();
        route();
        break;
      }
      default: break;
    }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    const ls = curLab();
    if (t.classList.contains('cell-in')) {
      ls.entries[t.dataset.key] = t.value;
      if (ls.marks[t.dataset.key]) {
        delete ls.marks[t.dataset.key];
        const td = t.closest('td');
        td.classList.remove('ok', 'bad', 'dep', 'empty');
        const h = td.querySelector('.cell-hint'); if (h) h.remove();
      }
      save();
      scheduleCharts();
      updateScore();
      updateNav();
      return;
    }
    const act = t.dataset.act;
    switch (act) {
      case 'student':
        S.student[t.dataset.f] = t.value;
        $$(`[data-act="student"][data-f="${t.dataset.f}"]`).forEach(el => { if (el !== t) el.value = t.value; });
        save();
        updateTopMeta();
        break;
      case 'gu-set': ls.gu.GU3.set = Number(t.value); benchChanged(); break;
      case 'pot': {
        ls.pot[t.dataset.pot] = Number(t.value);
        const o = $(`#potv-${t.dataset.pot}`); if (o) o.textContent = SIM.fmtNum(Number(t.value), 2);
        benchChanged();
        break;
      }
      case 'gen-amp': ls.gen.amp = Number(t.value); generatorChanged(ls); break;
      case 'gen-f': ls.gen.f = Math.round(SV.xToF(Number(t.value))); $('#freq-disp').textContent = SV.freqText(ls.gen.f); generatorChanged(ls); break;
      case 'sc-c1': case 'sc-c2': {
        const v = SIM.parseNum(t.value);
        if (isFinite(v)) { ls.scope[act === 'sc-c1' ? 'c1' : 'c2'] = Math.max(0, v); save(); renderScope(ls); }
        break;
      }
      case 'concl': ls.conclusion = t.value; save(); break;
      default: break;
    }
  });

  document.addEventListener('change', e => {
    const t = e.target;
    const act = t.dataset.act;
    const ls = curLab();
    switch (act) {
      case 'nav-select': location.hash = '#' + t.value; break;
      case 'power': ls.power = t.checked; benchChanged(); break;
      case 'gu-on': ls.gu[t.dataset.src].on = t.checked; benchChanged(); break;
      case 'gen-amp-exact':
        if (isFinite(t.valueAsNumber)) ls.gen.amp = Math.min(10.2, Math.max(0, Math.round(t.valueAsNumber * 100) / 100));
        $('[data-act="gen-amp"]').value = ls.gen.amp;
        generatorChanged(ls);
        break;
      case 'gen-f-exact':
        if (isFinite(t.valueAsNumber)) ls.gen.f = Math.min(SV.FREQ_MAX, Math.max(SV.FREQ_MIN, Math.round(t.valueAsNumber)));
        $('[data-act="gen-f"]').value = SV.fToX(ls.gen.f);
        $('#freq-disp').textContent = SV.freqText(ls.gen.f);
        generatorChanged(ls);
        break;
      case 'ac-meter-channel':
        ls.acMeters[t.dataset.channel] = t.value;
        save();
        renderAcMeters(ls);
        break;
      case 'mode': {
        const k = Number(t.dataset.m);
        const prev = SIM.MODES[ls.meters[k].mode] || SIM.MODES.off, next = SIM.MODES[t.value] || SIM.MODES.off;
        const J = `j:M${k + 1}:`;
        const wiredAny = ['mA', 'COM', 'V'].some(x => ST.wired(ls.stand, J + x));
        if ((prev.kind !== next.kind || prev.ac !== next.ac) && prev.kind !== 'off' && next.kind !== 'off' && wiredAny && ls.power) {
          addIncident(ls, `M${k + 1}: род работы переключён при подключённых щупах — по правилам перед сменой рода работы щупы отсоединяют от цепи.`);
        }
        ls.meters[k].mode = t.value;
        benchChanged();
        break;
      }
      case 'variant': ls.variant = t.value; save(); renderLab($('#main'), ui.lab); break;
      case 'theory-curves': ls.showTheory = t.checked; save(); renderCharts(ui.lab, ls, $('#main')); break;
      case 'answer': ls.answers[t.dataset.q] = Number(t.value); save(); break;
      case 'sc-t': ls.scope.tdiv = Number(t.value); save(); renderScope(ls); break;
      case 'sc-v': ls.scope.vdiv = Number(t.value); save(); renderScope(ls); break;
      case 'sc-i': ls.scope.idiv = Number(t.value); save(); renderScope(ls); break;
      case 'sc-vp': ls.scope.vpos = Number(t.value); save(); renderScope(ls); break;
      case 'sc-ip': ls.scope.ipos = Number(t.value); save(); renderScope(ls); break;
      case 'sc-v0': ls.scope.v0 = t.checked; save(); renderScope(ls); break;
      case 'import': {
        const f = t.files && t.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const s = JSON.parse(rd.result);
            if (!s || s.v !== 1 || typeof s.labs !== 'object') throw new Error('format');
            LABS.forEach(l => { s.labs[l.id] = fixLab(s.labs[l.id], l); });
            S = s; twin = SIM.makeTwin(S.stand); S.view = 'report'; save(); shell(); route();
            $('#report-msg').textContent = 'Прогресс загружен.';
          } catch (err) { $('#report-msg').textContent = 'Не удалось прочитать файл: нужен файл, сохранённый кнопкой «Сохранить прогресс в файл».'; }
        };
        rd.readAsText(f);
        break;
      }
      default: break;
    }
  });

  // перетаскивание курсоров осциллографа
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const svg = e.target.closest && e.target.closest('#scope');
    if (!svg) return;
    const ls = curLab();
    const rect = svg.getBoundingClientRect();
    const t = (e.clientX - rect.left) / rect.width * ls.scope.tdiv * 10;
    drag = Math.abs(t - ls.scope.c1) <= Math.abs(t - ls.scope.c2) ? 'c1' : 'c2';
    svg.setPointerCapture(e.pointerId);
    moveCursor(e, svg);
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const svg = $('#scope');
    if (svg) moveCursor(e, svg);
  });
  document.addEventListener('pointerup', () => { if (drag) { drag = null; save(); } });
  function moveCursor(e, svg) {
    const ls = curLab();
    const rect = svg.getBoundingClientRect();
    const span = ls.scope.tdiv * 10;
    const t = Math.max(0, Math.min(span, (e.clientX - rect.left) / rect.width * span));
    ls.scope[drag] = Math.round(t * 100) / 100;
    const inp = $(`[data-act="sc-${drag}"]`);
    if (inp) inp.value = ls.scope[drag];
    renderScope(ls);
  }

  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - lastW) < 8) return;
    lastW = window.innerWidth;
    clearTimeout(chartTimer);
    chartTimer = setTimeout(() => {
      if (ui.lab) renderCharts(ui.lab, S.labs[ui.lab.id], $('#main'));
      else if (S.view === 'report') LABS.forEach(l => { const sec = $(`[data-replab="${l.id}"]`); if (sec) renderCharts(l, S.labs[l.id], sec); });
    }, 150);
  });
  window.addEventListener('hashchange', route);

  shell();
  if (!location.hash && S.view) { try { history.replaceState(null, '', '#' + S.view); } catch (e) { /* без истории */ } }
  route();
})();
