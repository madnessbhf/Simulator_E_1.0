/* Модель стенда: наборная панель с гнёздами, миниблоки, провода, приборы.
   Из того, что собрал студент, строится электрическая цепь; считаются показания,
   нарушения правил работы и соответствие сборки рисунку методички. */
(function (root) {
  'use strict';
  const SIM = root.SIM;

  /* ---------- Наборная панель (модуль 305): 14 × 12 гнёзд + две шины ----------
     Верхние две и нижние две полосы — узлы из 4 гнёзд (квадраты), средние 4 ряда — пары. */
  const PITCH = 40, COLS = 14, ROWS = 12, BUS = 12;
  const X0 = 44, Y0 = 100;
  const TOPY = 46, BOTY = Y0 + (ROWS - 1) * PITCH + 54;
  const PANEL_W = X0 * 2 + (COLS - 1) * PITCH;
  const PANEL_H = BOTY + 40;
  const BAND_START = [0, 2, 8, 10];
  const bandOf = r => (r < 2 ? 0 : r < 4 ? 1 : r < 8 ? -1 : r < 10 ? 2 : 3);
  const socketNode = (c, r) => { const g = c >> 1, b = bandOf(r); return b >= 0 ? `N:Q${b}_${g}` : `N:P${r}_${g}`; };
  const SOCKETS = [], SOCK = {};
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const s = { id: `p:${c}:${r}`, c, r, x: X0 + c * PITCH, y: Y0 + r * PITCH, node: socketNode(c, r) };
      SOCKETS.push(s); SOCK[s.id] = s;
    }
  }
  const busStep = (COLS - 1) * PITCH / (BUS - 1);
  for (let i = 0; i < BUS; i++) {
    const t = { id: `p:T:${i}`, x: X0 + i * busStep, y: TOPY, node: 'N:TOP', bus: true };
    const b = { id: `p:B:${i}`, x: X0 + i * busStep, y: BOTY, node: 'N:BOT', bus: true };
    SOCKETS.push(t, b); SOCK[t.id] = t; SOCK[b.id] = b;
  }
  const plugNode = p => (SOCK[p] ? SOCK[p].node : p);
  function nodeLines() {
    const L = [];
    const at = (c, r) => [X0 + c * PITCH, Y0 + r * PITCH];
    for (let b = 0; b < 4; b++) {
      const r0 = BAND_START[b];
      for (let g = 0; g < 7; g++) L.push([at(2 * g, r0), at(2 * g + 1, r0), at(2 * g + 1, r0 + 1), at(2 * g, r0 + 1), at(2 * g, r0)]);
    }
    for (let r = 4; r < 8; r++) for (let g = 0; g < 7; g++) L.push([at(2 * g, r), at(2 * g + 1, r)]);
    L.push([[X0, TOPY], [X0 + (COLS - 1) * PITCH, TOPY]]);
    L.push([[X0, BOTY], [X0 + (COLS - 1) * PITCH, BOTY]]);
    return L;
  }

  /* ---------- Гнёзда приборов ---------- */
  const JACKS = {};
  const jack = (id, label, color, title) => { JACKS[id] = { id, label, color, title }; };
  ['GU1', 'GU2', 'GU3'].forEach(s => { jack(`j:${s}+`, '+', 'red', `${s} «+»`); jack(`j:${s}-`, '−', 'blue', `${s} «−»`); });
  jack('j:GEN+', 'вых', 'yellow', 'Генератор специальной формы — выход');
  jack('j:GEN-', '0 В', 'black', 'Генератор специальной формы — 0 В');
  [1, 2, 3].forEach(k => {
    jack(`j:M${k}:mA`, 'mA', 'red', `Мультиметр M${k}, гнездо mA`);
    jack(`j:M${k}:COM`, 'COM', 'black', `Мультиметр M${k}, гнездо COM`);
    jack(`j:M${k}:V`, 'VΩ', 'red', `Мультиметр M${k}, гнездо VΩ`);
  });
  ['V0', 'V1', 'A1', 'A2', 'A3', 'A4'].forEach(c => { jack(`j:${c}+`, '+', 'red', `Коннектор ${c} «+»`); jack(`j:${c}-`, '−', 'black', `Коннектор ${c} «−»`); });
  const JACK_MAX = 4;

  /* ---------- Миниблоки ---------- */
  const JMP_COUNT = 12;
  const POLAR = { C10: true, C100: true, C470: true };
  const CAP_VMAX = { C001: 100, C01: 100, C022: 100, C047: 63, C1: 63, C10: 63, C100: 63, C470: 35 };
  const P_MAX = { R: 2, P: 1 };
  function itemKind(item) {
    if (item === 'JMP') return 'J';
    if (item === 'SW') return 'S';
    const it = SIM.INV[item];
    return it ? it.kind : null;
  }
  function itemText(item) {
    const k = itemKind(item);
    if (k === 'J') return 'перемычка';
    if (k === 'S') return 'выключатель';
    if (k === 'P') return 'потенциометр 1 кОм';
    return SIM.itemLabel(item);
  }
  const OFFS = { P: [[0, 0], [0, 2], [1, 1]], D: [[0, 0], [1, 0]] };
  const rotate = (o, k) => { const x = o[0], y = o[1]; return [[x, y], [-y, x], [-x, -y], [y, -x]][k & 3]; };
  function pinsAt(item, c, r, k) {
    const offs = OFFS[itemKind(item) === 'P' ? 'P' : 'D'];
    const out = [];
    for (const o of offs) {
      const d = rotate(o, k), cc = c + d[0], rr = r + d[1];
      if (cc < 0 || cc >= COLS || rr < 0 || rr >= ROWS) return null;
      out.push(`p:${cc}:${rr}`);
    }
    return out;
  }
  function occupancy(stand) {
    const m = new Map();
    stand.wires.forEach(w => [w.a, w.b].forEach(p => { if (SOCK[p]) m.set(p, { type: 'wire', uid: w.uid }); }));
    stand.blocks.forEach(b => b.pins.forEach(p => m.set(p, { type: 'pin', uid: b.uid })));
    return m;
  }
  const jackUse = (stand, id) => stand.wires.filter(w => w.a === id || w.b === id).length;
  const wired = (stand, id) => stand.wires.some(w => w.a === id || w.b === id);
  function canPlace(stand, item, c, r, k, ignoreUid) {
    const pins = pinsAt(item, c, r, k);
    if (!pins) return { ok: false, pins: null, reason: 'Миниблок не помещается на панели в этом месте.' };
    const occ = occupancy(stand);
    for (const p of pins) {
      const o = occ.get(p);
      if (o && !(o.type === 'pin' && o.uid === ignoreUid)) return { ok: false, pins, reason: o.type === 'pin' ? 'Гнездо занято другим миниблоком.' : 'В гнезде уже стоит штекер провода.' };
    }
    return { ok: true, pins };
  }
  function available(stand, item) {
    if (item === 'JMP') return JMP_COUNT - stand.blocks.filter(b => b.item === 'JMP').length;
    return stand.blocks.some(b => b.item === item) ? 0 : 1;
  }
  function canPlug(stand, plug) {
    if (!SOCK[plug] && !JACKS[plug]) return false;
    if (SOCK[plug] && stand.blocks.some(b => b.pins.includes(plug))) return false;
    return jackUse(stand, plug) < JACK_MAX;
  }
  function emptyStand() { return { blocks: [], wires: [], sw: {}, seq: 1 }; }

  /* ---------- Источники ---------- */
  function sourceValue(name, ls, twin) {
    if (name === 'GU3') return Math.min(1, Math.max(0, ls.gu.GU3.set || 0)) * twin.src.GU3max;
    return twin.src[name];
  }
  function genSpec(ls, twin) { return { form: ls.gen.form, Um: ls.gen.amp * twin.src.GENk, f: ls.gen.f }; }
  function genWave(g, t) {
    if (g.form === 'sine') return g.Um * Math.sin(2 * Math.PI * g.f * t);
    const T = 1 / g.f;
    let tm = t % T; if (tm < 0) tm += T;
    return tm < T / 2 ? g.Um : (g.form === 'bipolar' ? -g.Um : 0);
  }
  const genAvg = g => (g.form === 'pulse' ? g.Um / 2 : 0);
  const acRms = s => Math.sqrt(Math.max(0, s.rms ** 2 - s.mean ** 2));

  function sineReadings(ev, voltage, current) {
    const r = ev.res;
    if (!r.ok || !r.periodic) return {};
    const v = k => r.vAt(`j:${voltage}+`, `j:${voltage}-`, k);
    const i = k => r.i('K:' + current, k);
    const u = acRms(r.statV(`j:${voltage}+`, `j:${voltage}-`));
    const a = acRms(r.statI('K:' + current));
    const values = {};
    if (u > 1e-6) Object.assign(values, { u, um: u * Math.SQRT2, t: 1000 * r.T, f: 1 / r.T });
    if (a > 1e-8) Object.assign(values, { i: a * 1000, im: a * Math.SQRT2 * 1000 });
    if (values.u == null || values.i == null) return values;
    let vs = 0, vc = 0, is = 0, ic = 0;
    for (let k = 0; k < r.steps; k++) {
      const angle = 2 * Math.PI * (k + 1) / r.steps;
      const s = Math.sin(angle), c = Math.cos(angle), vk = v(k), ik = i(k);
      vs += vk * s; vc += vk * c; is += ik * s; ic += ik * c;
    }
    const phase = Math.atan2(vc * is - vs * ic, vs * is + vc * ic);
    const x = u / a * Math.sin(phase);
    values.phase = phase * 180 / Math.PI;
    values.x = x / 1000;
    if (x < -1e-3) values.cap = -1e6 / (2 * Math.PI * values.f * x);
    return values;
  }

  /* ---------- Цепь из собранного ---------- */
  function buildNetlist(ls, twin, opt) {
    opt = opt || {};
    const st = ls.stand, tripped = opt.tripped || new Set();
    const els = [];
    const n = plugNode;
    st.wires.forEach(w => els.push({ t: 'W', a: n(w.a), b: n(w.b) }));
    st.blocks.forEach(b => {
      const k = itemKind(b.item), p = b.pins.map(n);
      if (k === 'J') els.push({ t: 'W', a: p[0], b: p[1] });
      else if (k === 'S') { if (st.sw && st.sw[b.uid]) els.push({ t: 'W', a: p[0], b: p[1] }); }
      else if (k === 'R') els.push({ t: 'R', id: 'B:' + b.uid, a: p[0], b: p[1], R: twin.value(b.item) });
      else if (k === 'C') els.push({ t: 'C', id: 'B:' + b.uid, a: p[0], b: p[1], C: twin.value(b.item) });
      else if (k === 'P') {
        const Rp = twin.value(b.item), pos = ls.pot && ls.pot[b.item] != null ? ls.pot[b.item] : 5;
        const kk = Math.min(1, Math.max(0, pos / 10));
        els.push({ t: 'R', id: 'B:' + b.uid + ':aw', a: p[0], b: p[2], R: Math.max((1 - kk) * Rp, 1e-3) });
        els.push({ t: 'R', id: 'B:' + b.uid + ':wb', a: p[2], b: p[1], R: Math.max(kk * Rp, 1e-3) });
      }
    });
    if (!opt.noSources && ls.power) {
      ['GU1', 'GU2', 'GU3'].forEach(s => {
        const g = ls.gu[s];
        if (!g || !g.on || tripped.has('S:' + s)) return;
        if (!wired(st, `j:${s}+`) && !wired(st, `j:${s}-`)) return;
        els.push({ t: 'V', id: 'S:' + s, p: `j:${s}+`, n: `j:${s}-`, E: sourceValue(s, ls, twin), r: 0.02, limit: SIM.SRC_LIMIT, src: s });
      });
      if ((wired(st, 'j:GEN+') || wired(st, 'j:GEN-')) && !tripped.has('S:GEN')) {
        const g = genSpec(ls, twin);
        els.push({ t: 'V', id: 'S:GEN', p: 'j:GEN+', n: 'j:GEN-', E: genAvg(g), Efn: t => genWave(g, t), r: 0.05, limit: SIM.SRC_LIMIT, src: 'GEN' });
      }
    }
    ls.meters.forEach((m, k) => {
      const J = `j:M${k + 1}:`, mode = SIM.MODES[m.mode] || SIM.MODES.off;
      els.push({ t: 'V', id: `M${k}:A`, p: J + 'mA', n: J + 'COM', E: 0, r: mode.kind === 'A' ? mode.rsh : 1 });
      if (mode.kind === 'V') els.push({ t: 'R', id: `M${k}:V`, a: J + 'V', b: J + 'COM', R: 10e6 });
    });
    ['V0', 'V1'].forEach(c => els.push({ t: 'R', id: 'K:' + c, a: `j:${c}+`, b: `j:${c}-`, R: 10e6 }));
    ['A1', 'A2', 'A3', 'A4'].forEach(c => els.push({ t: 'V', id: 'K:' + c, p: `j:${c}+`, n: `j:${c}-`, E: 0, r: 0.1 }));
    if (opt.extra) els.push(...opt.extra);
    return els;
  }

  const STEPS = 1200;
  function evaluate(ls, twin, ac) {
    const st = ls.stand;
    const tripped = new Set();
    let els = [], res = null, res0 = null;
    for (let it = 0; it < 4; it++) {
      els = buildNetlist(ls, twin, { tripped });
      const periodic = els.some(e => e.Efn);
      res = periodic ? SIM.simulate(els, { period: 1 / ls.gen.f, steps: STEPS }) : SIM.simulate(els);
      if (!res0) res0 = res;
      let changed = false;
      for (const e of els) {
        if (e.limit && !tripped.has(e.id) && res.maxAbsI(e.id) > e.limit) { tripped.add(e.id); changed = true; }
      }
      if (!changed) break;
    }
    const active = els.some(e => e.t === 'V' && e.src);
    const readings = ls.meters.map((m, k) => readMeter(ls, twin, k, res, active, tripped, res0));
    const conn = {};
    const connectorValue = s => ac ? acRms(s) : s.mean;
    ['V0', 'V1'].forEach(c => { conn[c] = connectorValue(res.statV(`j:${c}+`, `j:${c}-`)); });
    ['A1', 'A2', 'A3', 'A4'].forEach(c => { conn[c] = connectorValue(res.statI('K:' + c)); });
    const blocks = {};
    const issues = [];
    st.blocks.forEach(b => {
      const k = itemKind(b.item), info = {};
      if (k === 'R' || k === 'P') {
        const P = k === 'R' ? res.powerR('B:' + b.uid) : res.powerR('B:' + b.uid + ':aw') + res.powerR('B:' + b.uid + ':wb');
        info.P = P;
        info.over = P > P_MAX[k];
        if (info.over) issues.push({ key: 'over:' + b.uid, text: `${itemText(b.item)}: рассеиваемая мощность ${SIM.fmtNum(P, 2)} Вт больше допустимой ${P_MAX[k]} Вт — на реальном стенде миниблок перегреется.` });
      } else if (k === 'C') {
        const s = res.statV(plugNode(b.pins[0]), plugNode(b.pins[1]));
        info.vmax = Math.max(Math.abs(s.max), Math.abs(s.min));
        if (POLAR[b.item] && s.min < -0.5) {
          info.rev = true;
          issues.push({ key: 'rev:' + b.uid, text: `Электролитический конденсатор ${itemText(b.item)} включён в обратной полярности (вывод «+» должен быть со стороны большего потенциала).` });
        }
        if (info.vmax > CAP_VMAX[b.item]) {
          info.over = true;
          issues.push({ key: 'cv:' + b.uid, text: `Напряжение на конденсаторе ${itemText(b.item)} превышает номинальное ${CAP_VMAX[b.item]} В.` });
        }
      }
      blocks[b.uid] = info;
    });
    tripped.forEach(id => issues.push({ key: 'trip:' + id, text: `Сработала защита ${id === 'S:GEN' ? 'генератора' : 'источника ' + id.slice(2)} (I > 0,2 А): короткое замыкание или слишком малое сопротивление нагрузки.` }));
    readings.forEach((r, k) => {
      if (r.err) issues.push({ key: 'ohm:' + k, text: `M${k + 1}: попытка измерить сопротивление в цепи под напряжением — так можно испортить мультиметр.` });
      if (r.mAshort) issues.push({ key: 'mA:' + k, text: `M${k + 1}: щуп стоит в гнезде mA, а прибор не в режиме амперметра — участок цепи закорочен через шунт.` });
    });
    return { els, res, tripped, readings, conn, blocks, issues, active, periodic: res.periodic };
  }

  function readMeter(ls, twin, k, res, active, tripped, res0) {
    const st = ls.stand, m = ls.meters[k], mode = SIM.MODES[m.mode] || SIM.MODES.off;
    const J = `j:M${k + 1}:`;
    const wV = wired(st, J + 'V'), wA = wired(st, J + 'mA'), wC = wired(st, J + 'COM');
    const out = { mode, kind: mode.kind, text: '', unit: mode.unit || '', over: false, warn: [], err: null, value: null, mAshort: false };
    const ishunt = Math.max(res.statI(`M${k}:A`).rms, (res0 || res).statI(`M${k}:A`).rms);
    if (mode.kind !== 'A' && wA && wC && ishunt > 2e-3) { out.mAshort = true; out.warn.push('Щуп в гнезде mA: через шунт амперметра течёт ток — участок цепи закорочен.'); }
    if (mode.kind === 'off') return out;
    let value;
    if (mode.kind === 'V') {
      const v = res.statV(J + 'V', J + 'COM');
      value = mode.ac ? acRms(v) : v.mean;
      if (!wV && wA) out.warn.push('Для измерения напряжения щуп должен быть в гнезде VΩ, а не mA.');
      if (!wV || !wC) out.warn.push('Подключите провода к гнёздам VΩ и COM.');
    } else if (mode.kind === 'A') {
      value = res.statI(`M${k}:A`).mean;
      if (!wA && wV) out.warn.push('Для измерения тока щуп должен быть в гнезде mA, а не VΩ.');
      else if (!wA || !wC) out.warn.push('Подключите провода к гнёздам mA и COM.');
    } else {
      if (!wV || !wC) value = Infinity;
      else {
        const u0 = res.statV(J + 'V', J + 'COM').rms;
        if (u0 > 0.02) {
          out.err = 'Нельзя измерять сопротивление в цепи под напряжением. Выключите «СЕТЬ» или отсоедините источник.';
          out.text = 'Err';
          return out;
        }
        const extra = [{ t: 'I', id: 'ohm', a: J + 'COM', b: J + 'V', I: 1e-3 }];
        const s2 = SIM.simulate(buildNetlist(ls, twin, { tripped, extra, noSources: !active }));
        const s1 = active ? SIM.simulate(buildNetlist(ls, twin, { tripped })) : null;
        value = ((s2.v(J + 'V') - s2.v(J + 'COM')) - (s1 ? s1.v(J + 'V') - s1.v(J + 'COM') : 0)) / 1e-3;
        if (!isFinite(value) || value > 1e10) value = Infinity;
      }
    }
    out.value = value;
    const f = SIM.formatReading(mode, value);
    out.text = f.text;
    out.over = f.over;
    if (f.over && isFinite(value)) out.warn.push('Перегрузка: переключите прибор на больший предел.');
    if (!f.over && isFinite(value) && Math.abs(value) > mode.range * 1e-4) {
      const smaller = Object.values(SIM.MODES).filter(x => x.kind === mode.kind && x.ac === mode.ac && x.range < mode.range && Math.abs(value) < x.range * 0.999);
      if (smaller.length) out.warn.push('Можно перейти на меньший предел — показания будут точнее.');
    }
    return out;
  }

  /* ---------- Электрические цепи (для подсветки при наведении) ---------- */
  function nets(ls) {
    const st = ls.stand;
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); let r = x; while (parent.get(r) !== r) r = parent.get(r); return r; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    SOCKETS.forEach(s => union(s.id, s.node));
    st.wires.forEach(w => union(w.a, w.b));
    st.blocks.forEach(b => {
      const k = itemKind(b.item);
      if (k === 'J' || (k === 'S' && st.sw && st.sw[b.uid])) union(b.pins[0], b.pins[1]);
    });
    return { find };
  }

  /* ---------- Проверка сборки: сравнение топологии с рисунком ---------- */
  const SRC_LABELS = { E: 1, G: 1 };
  function graphFrom(edges) {
    const shorted = edges.filter(e => e.a === e.b);
    let rest = edges.filter(e => e.a !== e.b);
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); let r = x; while (parent.get(r) !== r) r = parent.get(r); return r; };
    rest.forEach(e => { const ra = find(e.a), rb = find(e.b); if (ra !== rb) parent.set(ra, rb); });
    const comps = new Map();
    rest.forEach(e => { const c = find(e.a); if (!comps.has(c)) comps.set(c, []); comps.get(c).push(e); });
    const keep = [], dropped = [];
    comps.forEach(list => {
      const hasSrc = list.some(e => SRC_LABELS[e.l]);
      const lone = list.length === 1 && SRC_LABELS[list[0].l];
      (hasSrc && !lone ? keep : dropped).push(...list);
    });
    rest = keep;
    const nodes = [...new Set(rest.flatMap(e => [e.a, e.b]))];
    const adj = new Map(nodes.map(nd => [nd, new Map()]));
    const add = (u, v, lab) => { const m = adj.get(u); if (!m.has(v)) m.set(v, []); m.get(v).push(lab); };
    rest.forEach(e => {
      if (e.dir) { add(e.a, e.b, e.l + '>'); add(e.b, e.a, e.l + '<'); }
      else { add(e.a, e.b, e.l); add(e.b, e.a, e.l); }
    });
    adj.forEach(m => m.forEach(list => list.sort()));
    return { nodes, edges: rest, adj, shorted, dropped };
  }
  function undirected(g) {
    return graphFrom(g.edges.map(e => Object.assign({}, e, { dir: false, l: e.l })));
  }
  function iso(G, H) {
    if (G.nodes.length !== H.nodes.length || G.edges.length !== H.edges.length) return null;
    const sig = (g, nd) => { const out = []; g.adj.get(nd).forEach(list => out.push(...list)); return out.sort().join(','); };
    const gs = new Map(G.nodes.map(nd => [nd, sig(G, nd)]));
    const hs = new Map(H.nodes.map(nd => [nd, sig(H, nd)]));
    const cand = new Map(H.nodes.map(h => [h, G.nodes.filter(g => gs.get(g) === hs.get(h))]));
    if ([...cand.values()].some(c => !c.length)) return null;
    const order = H.nodes.slice().sort((a, b) => cand.get(a).length - cand.get(b).length);
    const map = new Map(), used = new Set();
    const same = (x, y) => { const a = x || [], b = y || []; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    let budget = 200000;
    const bt = i => {
      if (i === order.length) return true;
      const h = order[i];
      for (const g of cand.get(h)) {
        if (used.has(g)) continue;
        if (--budget < 0) return false;
        let ok = true;
        for (const [h2, g2] of map) { if (!same(H.adj.get(h).get(h2), G.adj.get(g).get(g2))) { ok = false; break; } }
        if (!ok) continue;
        map.set(h, g); used.add(g);
        if (bt(i + 1)) return true;
        map.delete(h); used.delete(g);
      }
      return false;
    };
    return bt(0) ? map : null;
  }
  const labelOf = (kind, nom) => (kind === 'C' ? 'C' + nom : 'R' + nom);
  function studentGraph(ls, channels = []) {
    const st = ls.stand;
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); let r = x; while (parent.get(r) !== r) r = parent.get(r); return r; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    const n = p => plugNode(p);
    st.wires.forEach(w => union(n(w.a), n(w.b)));
    st.blocks.forEach(b => { const k = itemKind(b.item); if (k === 'J' || (k === 'S' && st.sw && st.sw[b.uid])) union(n(b.pins[0]), n(b.pins[1])); });
    [1, 2, 3].forEach(k => union(`j:M${k}:mA`, `j:M${k}:COM`));
    ['A1', 'A2', 'A3', 'A4'].filter(c => !channels.includes(c)).forEach(c => union(`j:${c}+`, `j:${c}-`));
    const N = p => find(n(p));
    const edges = [];
    st.blocks.forEach(b => {
      const k = itemKind(b.item);
      if (k === 'R' || k === 'C') edges.push({ l: labelOf(k, SIM.INV[b.item].nom), a: N(b.pins[0]), b: N(b.pins[1]), uid: b.uid, item: b.item });
      else if (k === 'P') {
        edges.push({ l: 'Pa', a: N(b.pins[0]), b: N(b.pins[2]), dir: true, uid: b.uid, item: b.item });
        edges.push({ l: 'Pb', a: N(b.pins[2]), b: N(b.pins[1]), dir: true, uid: b.uid, item: b.item });
      }
    });
    ['GU1', 'GU2', 'GU3'].forEach(s => {
      if (wired(st, `j:${s}+`) || wired(st, `j:${s}-`)) edges.push({ l: 'E', a: find(`j:${s}-`), b: find(`j:${s}+`), dir: true, src: s });
    });
    if (wired(st, 'j:GEN+') || wired(st, 'j:GEN-')) edges.push({ l: 'G', a: find('j:GEN-'), b: find('j:GEN+'), dir: true, src: 'GEN' });
    channels.forEach(c => {
      const a = `j:${c}+`, b = `j:${c}-`;
      if (wired(st, a) && wired(st, b)) edges.push({ l: c, a: N(a), b: N(b), dir: true });
    });
    return graphFrom(edges);
  }
  function refGraph(bench, slots, flips, channels = []) {
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); let r = x; while (parent.get(r) !== r) r = parent.get(r); return r; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    const raw = [];
    bench.parts.forEach(p => {
      if (p.t === 'wire' || p.t === 'jmp') union(p.a, p.b);
      else if (p.t === 'mfix' && channels.includes(p.label)) raw.push({ l: p.label, a: p.a, b: p.b, dir: true });
      else if (p.t === 'mfix' && /^A/.test(p.label)) union(p.a, p.b);
      else if (p.t === 'res' || p.t === 'cap') {
        const v = slots[p.slot];
        const kind = p.t === 'cap' ? 'C' : 'R';
        if (!v) return;
        if (v === 'short') { union(p.a, p.b); return; }
        if (typeof v === 'string') { raw.push({ l: labelOf(kind, SIM.INV[v].nom), a: p.a, b: p.b }); return; }
        const ids = (v.parts || []).filter(Boolean);
        if (v.mode === 'par') ids.forEach(id => raw.push({ l: labelOf(kind, SIM.INV[id].nom), a: p.a, b: p.b }));
        else {
          let prev = p.a;
          ids.forEach((id, k) => { const nx = k === ids.length - 1 ? p.b : `${p.id}#${k}`; raw.push({ l: labelOf(kind, SIM.INV[id].nom), a: prev, b: nx }); prev = nx; });
        }
      } else if (p.t === 'pot') {
        raw.push({ l: 'Pa', a: p.a, b: p.w, dir: true });
        raw.push({ l: 'Pb', a: p.w, b: p.b, dir: true });
      } else if (p.t === 'src') {
        const f = p.flip && flips && flips[p.flip];
        raw.push({ l: 'E', a: f ? p.p : p.n, b: f ? p.n : p.p, dir: true });
      } else if (p.t === 'gen') raw.push({ l: 'G', a: p.n, b: p.p, dir: true });
    });
    return graphFrom(raw.map(e => Object.assign({}, e, { a: find(e.a), b: find(e.b) })));
  }
  function descr(v) {
    if (!v) return '∞ (нет)';
    if (v === 'short') return '0 (перемычка)';
    if (typeof v === 'string') return itemText(v);
    const ids = (v.parts || []).filter(Boolean);
    return ids.map(id => SIM.trimNum(SIM.INV[id].nom)).join(v.mode === 'par' ? ' ∥ ' : ' + ') + ' Ом';
  }
  function variants(lab, ls) {
    let list = [{ slots: {}, flips: {}, desc: [] }];
    lab.slots.forEach(s => {
      const opts = s.configs
        ? s.configs.map(v => ({ v, d: `${s.label} = ${descr(v)}` }))
        : s.nominal(ls).map(nm => {
          const v = nm === Infinity ? null : nm === 0 ? 'short' : SIM.pick(nm, 1, s.kind === 'cap' ? 'C' : 'R');
          return { v, d: `${s.label} = ${descr(v)}` };
        });
      const next = [];
      list.forEach(base => opts.forEach(o => next.push({ slots: Object.assign({}, base.slots, { [s.id]: o.v }), flips: base.flips, desc: base.desc.concat(opts.length > 1 ? [o.d] : []) })));
      list = next;
    });
    (lab.flips || []).forEach(f => {
      const next = [];
      list.forEach(base => [false, true].forEach(on => next.push({ slots: base.slots, flips: Object.assign({}, base.flips, { [f.id]: on }), desc: base.desc.concat([on ? f.on : f.off]) })));
      list = next;
    });
    return list;
  }
  function labelText(l) {
    if (l === 'E') return 'источник постоянного напряжения';
    if (l === 'G') return 'генератор специальной формы';
    if (/^[AV]\d$/.test(l)) return 'канал ' + l;
    if (l === 'Pa' || l === 'Pb') return 'потенциометр';
    const nom = Number(l.slice(1));
    return l[0] === 'C' ? 'конденсатор ' + SIM.fmtC(nom) : 'резистор ' + SIM.fmtR(nom);
  }
  function checkTopology(lab, ls) {
    const channels = lab.ac ? lab.bench.parts.filter(p => p.t === 'mfix').map(p => p.label) : [];
    const S = studentGraph(ls, channels);
    const notes = S.shorted.filter(e => e.uid).map(e => `${itemText(e.item)}: оба вывода в одном узле панели — элемент закорочен и в цепи не работает.`);
    const vars = variants(lab, ls);
    const refs = vars.map(v => ({ v, g: refGraph(lab.bench, v.slots, v.flips, channels) }));
    for (const r of refs) if (iso(S, r.g)) return { ok: true, variant: r.v.desc.join(', '), notes };
    const msgs = [];
    if (!S.edges.some(e => SRC_LABELS[e.l])) msgs.push('Источник не подключён: соедините проводами гнёзда «+» и «−» источника с узлами схемы на панели.');
    const counts = g => { const m = new Map(); g.edges.forEach(e => { const l = e.l === 'Pb' ? null : e.l; if (l) m.set(l, (m.get(l) || 0) + 1); }); return m; };
    const cS = counts(S);
    let best = null;
    refs.forEach(r => {
      const cR = counts(r.g);
      const keys = new Set([...cS.keys(), ...cR.keys()]);
      let diff = 0;
      keys.forEach(k => { diff += Math.abs((cS.get(k) || 0) - (cR.get(k) || 0)); });
      if (!best || diff < best.diff) best = { r, cR, diff };
    });
    const missing = [], extra = [];
    new Set([...cS.keys(), ...best.cR.keys()]).forEach(k => {
      const d = (best.cR.get(k) || 0) - (cS.get(k) || 0);
      const t = labelText(k);
      if (d > 0) missing.push(t + (d > 1 ? ` × ${d}` : ''));
      if (d < 0) extra.push(t + (-d > 1 ? ` × ${-d}` : ''));
    });
    if (missing.length) msgs.push('Не хватает в цепи: ' + missing.join(', ') + '.');
    if (extra.length) msgs.push('Лишнее в цепи: ' + extra.join(', ') + '.');
    if (!missing.length && !extra.length && S.edges.some(e => SRC_LABELS[e.l])) {
      if (refs.some(r => iso(undirected(S), undirected(r.g)))) msgs.push(channels.length
        ? 'Проверьте полярность выводов генератора и каналов коннектора.'
        : 'Элементы соединены правильно, но перепутана полярность источника или выводы потенциометра.');
      else {
        msgs.push('Все элементы на месте, но соединены не так, как на рисунке. Сравните узлы схемы с узлами панели.');
        const deg = new Map();
        S.edges.forEach(e => { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); });
        const hanging = S.edges.filter(e => e.uid && (deg.get(e.a) === 1 || deg.get(e.b) === 1));
        [...new Set(hanging.map(e => e.item))].slice(0, 3).forEach(it => msgs.push(`${itemText(it)}: один вывод ни к чему не подключён.`));
      }
    }
    return { ok: false, msgs, notes };
  }

  /* ---------- Приборы в цепи ---------- */
  function meterUse(ls, ev) {
    const st = ls.stand;
    let amm = false, volt = false;
    ls.meters.forEach((m, k) => {
      const J = `j:M${k + 1}:`, kind = (SIM.MODES[m.mode] || SIM.MODES.off).kind;
      if (kind === 'A' && wired(st, J + 'mA') && wired(st, J + 'COM')) amm = true;
      if (kind === 'V' && wired(st, J + 'V') && wired(st, J + 'COM')) volt = true;
    });
    ['A1', 'A2', 'A3', 'A4'].forEach(c => { if (wired(st, `j:${c}+`) && wired(st, `j:${c}-`)) amm = true; });
    ['V0', 'V1'].forEach(c => { if (wired(st, `j:${c}+`) && wired(st, `j:${c}-`)) volt = true; });
    void ev;
    return { amm, volt };
  }

  SIM.Stand = {
    PITCH, COLS, ROWS, X0, Y0, TOPY, BOTY, PANEL_W, PANEL_H, SOCKETS, SOCK, JACKS, JACK_MAX, JMP_COUNT, POLAR,
    plugNode, nodeLines, itemKind, itemText, pinsAt, canPlace, canPlug, available, occupancy, wired, emptyStand,
    buildNetlist, evaluate, nets, checkTopology, studentGraph, refGraph, iso, variants, meterUse, genSpec, genWave, sineReadings, descr
  };
})(typeof window !== 'undefined' ? window : globalThis);
