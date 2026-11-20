/* Цифровой двойник стенда «Теоретические основы электротехники».
   Расчётное ядро: метод узловых потенциалов (MNA), модель экземпляра стенда
   (разброс номиналов миниблоков и источников), модель мультиметра MY60. */
(function (root) {
  'use strict';
  const SIM = root.SIM || (root.SIM = {});

  /* ---------- Детерминированный генератор случайных чисел ---------- */
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (const ch of String(s)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Набор миниблоков (по фото контейнера) ---------- */
  const INVENTORY = [
    ['R10a', 'R', 10], ['R22a', 'R', 22], ['R22b', 'R', 22], ['R33a', 'R', 33], ['R47a', 'R', 47],
    ['R100a', 'R', 100], ['R150a', 'R', 150], ['R220a', 'R', 220], ['R330a', 'R', 330],
    ['R470a', 'R', 470], ['R680a', 'R', 680], ['R1ka', 'R', 1000], ['R1kb', 'R', 1000], ['R1kc', 'R', 1000],
    ['R2k2a', 'R', 2200], ['R4k7a', 'R', 4700], ['R4k7b', 'R', 4700], ['R10ka', 'R', 1e4], ['R10kb', 'R', 1e4],
    ['R22ka', 'R', 22e3], ['R33ka', 'R', 33e3], ['R47ka', 'R', 47e3], ['R100ka', 'R', 1e5], ['R100kb', 'R', 1e5],
    ['R1Ma', 'R', 1e6],
    ['C001', 'C', 0.01e-6], ['C01', 'C', 0.1e-6], ['C022', 'C', 0.22e-6], ['C047', 'C', 0.47e-6],
    ['C1', 'C', 1e-6], ['C10', 'C', 10e-6], ['C100', 'C', 100e-6], ['C470', 'C', 470e-6],
    ['P1k', 'P', 1000]
  ].map(([id, kind, nom]) => ({ id, kind, nom }));
  const INV = {};
  INVENTORY.forEach(it => { INV[it.id] = it; });

  /* ---------- Форматирование ---------- */
  function trimNum(x, sig) {
    if (!isFinite(x)) return '∞';
    const s = Number(x.toPrecision(sig || 3));
    return String(s).replace('.', ',');
  }
  function fmtR(ohm) {
    if (ohm === Infinity) return '∞';
    if (ohm >= 1e6) return trimNum(ohm / 1e6) + ' МОм';
    if (ohm >= 1000) return trimNum(ohm / 1000) + ' кОм';
    return trimNum(ohm) + ' Ом';
  }
  function fmtC(f) { return trimNum(f * 1e6) + ' мкФ'; }
  function fmtNum(x, dec) {
    if (x == null || !isFinite(x)) return '—';
    let s = x.toFixed(dec);
    if (Number(s) === 0) s = (0).toFixed(dec);
    return s.replace('.', ',').replace('-', '−');
  }
  function itemLabel(id) {
    const it = INV[id];
    if (!it) return '';
    const base = it.kind === 'C' ? fmtC(it.nom) : fmtR(it.nom);
    const same = INVENTORY.filter(x => x.kind === it.kind && x.nom === it.nom);
    if (same.length < 2) return base;
    return base + ' №' + (same.indexOf(it) + 1);
  }
  function pick(nom, n, kind) {
    const same = INVENTORY.filter(x => x.kind === (kind || 'R') && Math.abs(x.nom - nom) < 1e-12 * Math.max(1, nom));
    return same[(n || 1) - 1] ? same[(n || 1) - 1].id : null;
  }

  /* ---------- Экземпляр стенда: разброс номиналов ---------- */
  function makeTwin(seedStr) {
    const r = mulberry32(hashStr('toe-stand:' + seedStr));
    const k = {};
    for (const it of INVENTORY) {
      const tol = it.kind === 'R' ? 0.012 : it.kind === 'C' ? 0.04 : 0.02;
      k[it.id] = 1 + (r() * 2 - 1) * tol;
    }
    const src = {
      GU1: 15 * (1 + (r() * 2 - 1) * 0.006),
      GU2: 15 * (1 + (r() * 2 - 1) * 0.006),
      GU3max: 15.3 * (1 + (r() * 2 - 1) * 0.003),
      GENk: 1 + (r() * 2 - 1) * 0.005
    };
    return {
      seed: seedStr, k, src,
      value(id) { return INV[id] ? INV[id].nom * k[id] : NaN; }
    };
  }

  /* ---------- Линейная алгебра ---------- */
  function gauss(A, b) {
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let p = c, best = Math.abs(A[c][c]);
      for (let r = c + 1; r < n; r++) {
        const v = Math.abs(A[r][c]);
        if (v > best) { best = v; p = r; }
      }
      if (best < 1e-18) return null;
      if (p !== c) {
        const t = A[c]; A[c] = A[p]; A[p] = t;
        const tb = b[c]; b[c] = b[p]; b[p] = tb;
      }
      const piv = A[c][c];
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / piv;
        if (f === 0) continue;
        const Ar = A[r], Ac = A[c];
        for (let k = c; k < n; k++) Ar[k] -= f * Ac[k];
        b[r] -= f * b[c];
      }
    }
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
      x[r] = s / A[r][r];
    }
    return x;
  }

  function UnionFind() {
    const parent = new Map();
    function find(x) {
      if (!parent.has(x)) { parent.set(x, x); return x; }
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r);
      let c = x;
      while (parent.get(c) !== r) { const nx = parent.get(c); parent.set(c, r); c = nx; }
      return r;
    }
    function union(a, b) {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    }
    return { find, union };
  }

  /* Элементы: {t:'W',a,b} провод; {t:'R',id,a,b,R}; {t:'V',id,p,n,E,r} источник ЭДС
     с внутренним сопротивлением (ток I — входящий в «+», т.е. от p к n внутри элемента);
     {t:'I',id,a,b,I} источник тока: ток I выходит из узла a и входит в узел b. */
  function solveDC(elements) {
    const uf = UnionFind();
    for (const e of elements) if (e.t === 'W') uf.union(e.a, e.b);
    const els = [];
    for (const e of elements) {
      if (e.t === 'W') continue;
      const m = Object.assign({}, e);
      if (e.t === 'V') { m.p = uf.find(e.p); m.n = uf.find(e.n); }
      else { m.a = uf.find(e.a); m.b = uf.find(e.b); }
      els.push(m);
    }
    const comp = UnionFind();
    const nodes = [];
    const seen = new Set();
    for (const e of els) {
      const x = e.t === 'V' ? e.p : e.a, y = e.t === 'V' ? e.n : e.b;
      for (const nd of [x, y]) if (!seen.has(nd)) { seen.add(nd); nodes.push(nd); }
      comp.union(x, y);
    }
    const ground = new Set(), compSeen = new Set();
    for (const nd of nodes) {
      const c = comp.find(nd);
      if (!compSeen.has(c)) { compSeen.add(c); ground.add(nd); }
    }
    const idx = new Map();
    let N = 0;
    for (const nd of nodes) if (!ground.has(nd)) idx.set(nd, N++);
    const vs = els.filter(e => e.t === 'V');
    const S = N + vs.length;
    const A = [];
    for (let i = 0; i < S; i++) A.push(new Float64Array(S));
    const b = new Float64Array(S);
    for (let i = 0; i < N; i++) A[i][i] += 1e-12;
    const ix = nd => (idx.has(nd) ? idx.get(nd) : -1);
    for (const e of els) {
      if (e.t === 'R') {
        const g = 1 / e.R, i = ix(e.a), j = ix(e.b);
        if (i >= 0) A[i][i] += g;
        if (j >= 0) A[j][j] += g;
        if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
      } else if (e.t === 'I') {
        const i = ix(e.a), j = ix(e.b);
        if (i >= 0) b[i] -= e.I;
        if (j >= 0) b[j] += e.I;
      }
    }
    vs.forEach((e, k) => {
      const r = N + k, i = ix(e.p), j = ix(e.n);
      if (i >= 0) { A[i][r] += 1; A[r][i] += 1; }
      if (j >= 0) { A[j][r] -= 1; A[r][j] -= 1; }
      A[r][r] -= e.r || 0;
      b[r] = e.E;
    });
    const x = S ? gauss(A, b) : new Float64Array(0);
    const byId = new Map();
    els.forEach(e => { if (e.id != null) byId.set(e.id, e); });
    const vIndex = new Map();
    vs.forEach((e, k) => vIndex.set(e, N + k));
    function v(name) {
      if (!x) return NaN;
      const nd = uf.find(name);
      const i = ix(nd);
      return i >= 0 ? x[i] : 0;
    }
    function i(id) {
      const e = byId.get(id);
      if (!e || !x) return 0;
      if (e.t === 'R') return (v(e.a) - v(e.b)) / e.R;
      if (e.t === 'V') return x[vIndex.get(e)];
      if (e.t === 'I') return e.I;
      return 0;
    }
    return { ok: !!x, v, i, has: id => byId.has(id) };
  }

  /* ---------- Переходные процессы: периодический установившийся режим ----------
     Конденсаторы — неявная схема Эйлера (проводимость C/h и источник тока предыстории).
     Матрица постоянна, поэтому LU-разложение делается один раз. Установившийся режим
     находится как неподвижная точка отображения «состояние за период». */
  function luFactor(A) {
    const n = A.length;
    const M = A.map(r => Float64Array.from(r));
    const perm = new Int32Array(n);
    for (let i = 0; i < n; i++) perm[i] = i;
    for (let c = 0; c < n; c++) {
      let p = c, best = Math.abs(M[c][c]);
      for (let r = c + 1; r < n; r++) { const v = Math.abs(M[r][c]); if (v > best) { best = v; p = r; } }
      if (best < 1e-18) return null;
      if (p !== c) { const t = M[c]; M[c] = M[p]; M[p] = t; const tp = perm[c]; perm[c] = perm[p]; perm[p] = tp; }
      const piv = M[c][c];
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / piv;
        M[r][c] = f;
        if (f === 0) continue;
        const Mr = M[r], Mc = M[c];
        for (let k = c + 1; k < n; k++) Mr[k] -= f * Mc[k];
      }
    }
    return { M, perm, n };
  }
  function luSolve(lu, b) {
    const { M, perm, n } = lu;
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = b[perm[i]];
      const Mi = M[i];
      for (let k = 0; k < i; k++) s -= Mi[k] * y[k];
      y[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = y[i];
      const Mi = M[i];
      for (let k = i + 1; k < n; k++) s -= Mi[k] * y[k];
      y[i] = s / Mi[i];
    }
    return y;
  }
  function assemble(elements, h) {
    const uf = UnionFind();
    for (const e of elements) if (e.t === 'W') uf.union(e.a, e.b);
    const els = [];
    for (const e of elements) {
      if (e.t === 'W') continue;
      const m = Object.assign({}, e);
      if (e.t === 'V') { m.p = uf.find(e.p); m.n = uf.find(e.n); }
      else { m.a = uf.find(e.a); m.b = uf.find(e.b); }
      els.push(m);
    }
    const comp = UnionFind();
    const nodes = [], seen = new Set();
    for (const e of els) {
      const x = e.t === 'V' ? e.p : e.a, y = e.t === 'V' ? e.n : e.b;
      for (const nd of [x, y]) if (!seen.has(nd)) { seen.add(nd); nodes.push(nd); }
      if (e.t !== 'C' || h) comp.union(x, y);
    }
    const ground = new Set(), compSeen = new Set();
    for (const nd of nodes) {
      const c = comp.find(nd);
      if (!compSeen.has(c)) { compSeen.add(c); ground.add(nd); }
    }
    const idx = new Map();
    let N = 0;
    for (const nd of nodes) if (!ground.has(nd)) idx.set(nd, N++);
    const ix = nd => (idx.has(nd) ? idx.get(nd) : -1);
    const vs = els.filter(e => e.t === 'V');
    const S = N + vs.length;
    const A = [];
    for (let i = 0; i < S; i++) A.push(new Float64Array(S));
    for (let i = 0; i < N; i++) A[i][i] += 1e-12;
    const stampG = (a, b, g) => {
      const i = ix(a), j = ix(b);
      if (i >= 0) A[i][i] += g;
      if (j >= 0) A[j][j] += g;
      if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
    };
    for (const e of els) {
      if (e.t === 'R') stampG(e.a, e.b, 1 / e.R);
      else if (e.t === 'C' && h) stampG(e.a, e.b, e.C / h);
    }
    const vRow = new Map();
    vs.forEach((e, k) => {
      const r = N + k, i = ix(e.p), j = ix(e.n);
      if (i >= 0) { A[i][r] += 1; A[r][i] += 1; }
      if (j >= 0) { A[j][r] -= 1; A[r][j] -= 1; }
      A[r][r] -= e.r || 0;
      vRow.set(e, r);
    });
    const byId = new Map();
    els.forEach(e => { if (e.id != null) byId.set(e.id, e); });
    return { uf, els, ix, N, S, A, vs, vRow, byId, caps: h ? els.filter(e => e.t === 'C') : [] };
  }
  function rhsBase(sys, t, drive) {
    const b = new Float64Array(sys.S);
    if (!drive) return b;
    for (const e of sys.vs) b[sys.vRow.get(e)] = e.Efn ? e.Efn(t) : e.E;
    for (const e of sys.els) {
      if (e.t !== 'I') continue;
      const i = sys.ix(e.a), j = sys.ix(e.b);
      if (i >= 0) b[i] -= e.I;
      if (j >= 0) b[j] += e.I;
    }
    return b;
  }
  /* Единый интерфейс результата: steps отсчётов за период (1 — постоянный ток). */
  function makeResult(sys, X, T) {
    const steps = X.length;
    const vn = (nd, k) => { const i = sys.ix(nd); return i >= 0 ? X[k][i] : 0; };
    const v = (name, k) => vn(sys.uf.find(name), k || 0);
    const cur = (id, k) => {
      const e = sys.byId.get(id);
      if (!e) return 0;
      k = k || 0;
      if (e.t === 'R') return (vn(e.a, k) - vn(e.b, k)) / e.R;
      if (e.t === 'V') return X[k][sys.vRow.get(e)];
      if (e.t === 'I') return e.I;
      return 0;
    };
    const agg = f => {
      let s = 0, s2 = 0, mx = -Infinity, mn = Infinity;
      for (let k = 0; k < steps; k++) { const y = f(k); s += y; s2 += y * y; if (y > mx) mx = y; if (y < mn) mn = y; }
      return { mean: s / steps, rms: Math.sqrt(s2 / steps), max: mx, min: mn };
    };
    return {
      ok: X.every(x => x && x.every(isFinite)), steps, T: T || 0, h: T ? T / steps : 0, periodic: steps > 1,
      v, i: cur, has: id => sys.byId.has(id), elements: sys.els,
      vAt: (a, b, k) => v(a, k) - v(b, k),
      statV: (a, b) => agg(k => v(a, k) - v(b, k)),
      statI: id => agg(k => cur(id, k)),
      maxAbsI: id => { let m = 0; for (let k = 0; k < steps; k++) m = Math.max(m, Math.abs(cur(id, k))); return m; },
      powerR: id => { const e = sys.byId.get(id); if (!e || e.t !== 'R') return 0; let s = 0; for (let k = 0; k < steps; k++) { const u = vn(e.a, k) - vn(e.b, k); s += u * u / e.R; } return s / steps; }
    };
  }
  function simulate(elements, opt) {
    opt = opt || {};
    if (!opt.period) {
      const sys = assemble(elements, 0);
      const x = sys.S ? gauss(sys.A.map(r => Float64Array.from(r)), rhsBase(sys, 0, true)) : new Float64Array(0);
      return makeResult(sys, [x || new Float64Array(sys.S).fill(NaN)], 0);
    }
    const T = opt.period, steps = opt.steps || 1000, h = T / steps;
    const sys = assemble(elements, h);
    const lu = luFactor(sys.A);
    if (!lu) return makeResult(sys, [new Float64Array(sys.S).fill(NaN)], 0);
    const caps = sys.caps.map(c => [sys.ix(c.a), sys.ix(c.b), c.C / h]);
    const m = caps.length;
    const run = (s0, drive, record) => {
      const s = Float64Array.from(s0);
      const X = record ? new Array(steps) : null;
      for (let k = 0; k < steps; k++) {
        const b = rhsBase(sys, (k + 1) * h, drive);
        for (let j = 0; j < m; j++) {
          const [ia, ib, G] = caps[j], inj = G * s[j];
          if (ia >= 0) b[ia] += inj;
          if (ib >= 0) b[ib] -= inj;
        }
        const x = luSolve(lu, b);
        for (let j = 0; j < m; j++) { const [ia, ib] = caps[j]; s[j] = (ia >= 0 ? x[ia] : 0) - (ib >= 0 ? x[ib] : 0); }
        if (record) X[k] = x;
      }
      return { s, X };
    };
    let s0 = new Float64Array(m);
    if (m) {
      const g = run(new Float64Array(m), true, false).s;
      const cols = [];
      for (let j = 0; j < m; j++) { const e = new Float64Array(m); e[j] = 1; cols.push(run(e, false, false).s); }
      const M = [];
      for (let i = 0; i < m; i++) { const row = new Float64Array(m); for (let j = 0; j < m; j++) row[j] = (i === j ? 1 : 0) - cols[j][i]; M.push(row); }
      const sol = gauss(M, Float64Array.from(g));
      if (sol && sol.every(x => isFinite(x) && Math.abs(x) < 1e4)) s0 = sol;
      else { let s = new Float64Array(m); for (let p = 0; p < 30; p++) s = run(s, true, false).s; s0 = s; }
    }
    return makeResult(sys, run(s0, true, true).X, T);
  }

  /* ---------- Мультиметр MY60 ---------- */
  const MODES = {
    off: { kind: 'off', label: 'Выкл.' },
    v200m: { kind: 'V', range: 0.2, unit: 'мВ', mul: 1000, dec: 1, label: '200 мВ' },
    v2: { kind: 'V', range: 2, unit: 'В', mul: 1, dec: 3, label: '2 В' },
    v20: { kind: 'V', range: 20, unit: 'В', mul: 1, dec: 2, label: '20 В' },
    v200: { kind: 'V', range: 200, unit: 'В', mul: 1, dec: 1, label: '200 В' },
    vac20: { kind: 'V', ac: true, range: 20, unit: 'В', mul: 1, dec: 2, label: '20 В' },
    a2m: { kind: 'A', range: 0.002, unit: 'мА', mul: 1000, dec: 3, rsh: 10, label: '2 мА' },
    a20m: { kind: 'A', range: 0.02, unit: 'мА', mul: 1000, dec: 2, rsh: 1, label: '20 мА' },
    a200m: { kind: 'A', range: 0.2, unit: 'мА', mul: 1000, dec: 1, rsh: 0.1, label: '200 мА' },
    a10: { kind: 'A', range: 10, unit: 'А', mul: 1, dec: 2, rsh: 0.002, label: '10 А' },
    r200: { kind: 'R', range: 200, unit: 'Ом', mul: 1, dec: 1, label: '200 Ом' },
    r2k: { kind: 'R', range: 2000, unit: 'кОм', mul: 1e-3, dec: 3, label: '2 кОм' },
    r20k: { kind: 'R', range: 2e4, unit: 'кОм', mul: 1e-3, dec: 2, label: '20 кОм' },
    r200k: { kind: 'R', range: 2e5, unit: 'кОм', mul: 1e-3, dec: 1, label: '200 кОм' },
    r2M: { kind: 'R', range: 2e6, unit: 'МОм', mul: 1e-6, dec: 3, label: '2 МОм' }
  };
  const MODE_GROUPS = [
    ['', ['off']],
    ['Напряжение V⎓', ['v200m', 'v2', 'v20', 'v200']],
    ['Напряжение V~', ['vac20']],
    ['Ток A⎓', ['a2m', 'a20m', 'a200m', 'a10']],
    ['Сопротивление Ω', ['r200', 'r2k', 'r20k', 'r200k', 'r2M']]
  ];
  const VM_R = 10e6;
  const SRC_LIMIT = 0.2;
  const SRC_R = 0.02;

  function formatReading(mode, value) {
    if (!isFinite(value)) return { text: '1', over: true };
    const disp = value * mode.mul;
    const maxD = 1999 / Math.pow(10, mode.dec);
    if (Math.abs(disp) > maxD + 1e-9) return { text: disp < 0 ? '−1' : '1', over: true };
    let t = disp.toFixed(mode.dec);
    if (Number(t) === 0) t = (0).toFixed(mode.dec);
    return { text: t.replace('-', '−'), over: false, num: Number(t) };
  }

  /* ---------- Сборка схемы стенда в список элементов ---------- */
  function sourceValue(name, st, twin) {
    if (name === 'GU3') {
      const g = st.gu && st.gu.GU3;
      const set = g ? Math.min(1, Math.max(0, g.set || 0)) : 0;
      return set * twin.src.GU3max;
    }
    return twin.src[name];
  }

  function addSlot(els, p, val, twin) {
    if (!val) return;
    if (val === 'short') { els.push({ t: 'W', a: p.a, b: p.b }); return; }
    if (typeof val === 'string') { els.push({ t: 'R', id: p.id, a: p.a, b: p.b, R: twin.value(val) }); return; }
    const ids = (val.parts || []).filter(Boolean);
    if (!ids.length) return;
    if (val.mode === 'par') {
      ids.forEach((id, k) => els.push({ t: 'R', id: p.id + ':' + k, a: p.a, b: p.b, R: twin.value(id) }));
    } else {
      let prev = p.a;
      ids.forEach((id, k) => {
        const nx = k === ids.length - 1 ? p.b : p.id + '#' + k;
        els.push({ t: 'R', id: p.id + ':' + k, a: prev, b: nx, R: twin.value(id) });
        prev = nx;
      });
    }
  }

  function addMeter(els, m, k, a, b) {
    const mode = MODES[m.mode];
    if (!mode) return;
    if (mode.kind === 'V') els.push({ t: 'R', id: 'M' + k, a, b, R: VM_R });
    else if (mode.kind === 'A') els.push({ t: 'V', id: 'M' + k, p: a, n: b, E: 0, r: mode.rsh });
  }

  function buildNetlist(bench, st, twin, opt) {
    opt = opt || {};
    const els = [];
    const tripped = opt.tripped || new Set();
    const occupied = {};
    (st.meters || []).forEach((m, k) => {
      if (m.conn && m.conn.type === 'ser') occupied[m.conn.j] = k;
    });
    for (const p of bench.parts) {
      switch (p.t) {
        case 'wire':
          els.push({ t: 'W', a: p.a, b: p.b });
          break;
        case 'src': {
          const g = st.gu && st.gu[p.src];
          if (!opt.E) {
            if (!st.power || !g || !g.on || tripped.has(p.id)) break;
          }
          const E = opt.E && opt.E[p.src] != null ? opt.E[p.src] : sourceValue(p.src, st, twin);
          const flip = p.flip && st.flip && st.flip[p.flip];
          els.push({ t: 'V', id: p.id, p: flip ? p.n : p.p, n: flip ? p.p : p.n, E, r: SRC_R, limit: SRC_LIMIT, src: p.src });
          break;
        }
        case 'res':
          addSlot(els, p, st.slots ? st.slots[p.slot] : null, twin);
          break;
        case 'jmp': {
          const k = occupied[p.id];
          if (k != null) addMeter(els, st.meters[k], k, p.a, p.b);
          else if (!(st.jumpersOff && st.jumpersOff[p.id])) els.push({ t: 'V', id: p.id, p: p.a, n: p.b, E: 0, r: 1e-6 });
          break;
        }
        case 'pot': {
          const Rp = twin.value(p.item);
          const pos = st.pot && st.pot[p.id] != null ? st.pot[p.id] : 0;
          const kk = Math.min(1, Math.max(0, pos / 10));
          els.push({ t: 'R', id: p.id + ':aw', a: p.a, b: p.w, R: Math.max((1 - kk) * Rp, 1e-3) });
          els.push({ t: 'R', id: p.id + ':wb', a: p.w, b: p.b, R: Math.max(kk * Rp, 1e-3) });
          break;
        }
        default:
          break;
      }
    }
    (st.meters || []).forEach((m, k) => {
      if (m.conn && m.conn.type === 'par') addMeter(els, m, k, m.conn.p, m.conn.n);
    });
    if (opt.extra) els.push(...opt.extra);
    return els;
  }

  function meterNodes(bench, m) {
    if (!m.conn) return null;
    if (m.conn.type === 'par') return [m.conn.p, m.conn.n];
    const j = bench.parts.find(p => p.id === m.conn.j);
    return j ? [j.a, j.b] : null;
  }

  /* Полный расчёт стенда: защита источников (самовосстанавливающийся предохранитель 0,2 А)
     и показания мультиметров. */
  function evaluate(bench, st, twin) {
    const tripped = new Set();
    let els = [], sol = null;
    for (let it = 0; it < 5; it++) {
      els = buildNetlist(bench, st, twin, { tripped });
      sol = solveDC(els);
      let changed = false;
      for (const e of els) {
        if (e.t === 'V' && e.limit && Math.abs(sol.i(e.id)) > e.limit && !tripped.has(e.id)) {
          tripped.add(e.id);
          changed = true;
        }
      }
      if (!changed) break;
    }
    const srcCurrent = {};
    for (const e of els) if (e.t === 'V' && e.src) srcCurrent[e.id] = -sol.i(e.id);
    const active = els.some(e => e.t === 'V' && e.src && Math.abs(e.E) > 1e-9);
    const readings = (st.meters || []).map((m, k) => readMeter(bench, st, twin, m, k, sol, active, tripped));
    return { sol, els, tripped, readings, srcCurrent, active };
  }

  function readMeter(bench, st, twin, m, k, sol, active, tripped) {
    const mode = MODES[m.mode] || MODES.off;
    const out = { mode, kind: mode.kind, text: '', unit: mode.unit || '', over: false, warn: [], err: null, value: null };
    if (mode.kind === 'off') return out;
    const nodes = meterNodes(bench, m);
    let value;
    if (mode.kind === 'V') value = nodes ? sol.v(nodes[0]) - sol.v(nodes[1]) : 0;
    else if (mode.kind === 'A') value = nodes ? sol.i('M' + k) : 0;
    else {
      if (!nodes) value = Infinity;
      else if (active) {
        out.err = 'Нельзя измерять сопротивление в цепи под напряжением. Выключите «СЕТЬ» блока генераторов.';
        out.text = 'Err';
        return out;
      } else {
        const extra = [{ t: 'I', id: 'ohm', a: nodes[1], b: nodes[0], I: 1e-3 }];
        const s2 = solveDC(buildNetlist(bench, st, twin, { tripped, extra }));
        value = (s2.v(nodes[0]) - s2.v(nodes[1])) / 1e-3;
        if (!isFinite(value) || value > 1e10) value = Infinity;
      }
    }
    out.value = value;
    const f = formatReading(mode, value);
    out.text = f.text;
    out.over = f.over;
    if (!nodes) out.warn.push('Прибор не подключён к схеме.');
    if (m.conn && m.conn.type === 'par' && mode.kind === 'A') {
      out.warn.push('Амперметр подключён параллельно участку — это короткое замыкание. Включайте амперметр в разрыв цепи вместо перемычки.');
    }
    if (m.conn && m.conn.type === 'ser' && mode.kind === 'V') {
      out.warn.push('Вольтметр включён в разрыв цепи: его сопротивление 10 МОм почти размыкает цепь. Вольтметр подключают параллельно участку.');
    }
    if (f.over && mode.kind !== 'R') out.warn.push('Перегрузка: переключите прибор на больший предел.');
    if (f.over && mode.kind === 'R' && isFinite(value)) out.warn.push('Перегрузка: переключите прибор на больший предел.');
    if (!f.over && nodes && isFinite(value) && Math.abs(value) > mode.range * 1e-4) {
      const smaller = Object.values(MODES).filter(x => x.kind === mode.kind && x.range < mode.range && Math.abs(value) < x.range * 0.999);
      if (smaller.length) out.warn.push('Можно перейти на меньший предел — показания будут точнее.');
    }
    return out;
  }

  /* Расчёт «эталонной» схемы для проверки таблиц: идеальные приборы,
     все перемычки на месте, напряжения источников заданы точно. */
  function idealSolve(bench, twin, cfg) {
    const st = {
      power: true,
      gu: { GU1: { on: true }, GU2: { on: true }, GU3: { on: true, set: 0 } },
      slots: cfg.slots || {}, pot: cfg.pot || {}, flip: cfg.flip || {},
      meters: [], jumpersOff: cfg.jumpersOff || {}
    };
    return solveDC(buildNetlist(bench, st, twin, { E: cfg.E || {} }));
  }

  /* ---------- RC-цепь при питании от генератора специальной формы ---------- */
  function rcResponse(p, t) {
    const R = p.R, C = p.C, Um = p.Um, f = p.f;
    if (!(R > 0) || !(C > 0) || !(f > 0)) return { uin: 0, uc: 0, i: 0 };
    const T = 1 / f, tau = R * C;
    if (p.form === 'sine') {
      const w = 2 * Math.PI * f, wt = w * tau, k = 1 / Math.sqrt(1 + wt * wt), ph = Math.atan(wt);
      const uin = Um * Math.sin(w * t);
      const uc = Um * k * Math.sin(w * t - ph);
      const ic = C * Um * k * w * Math.cos(w * t - ph);
      return { uin, uc, i: ic };
    }
    const Vh = Um, Vl = p.form === 'bipolar' ? -Um : 0;
    const x = Math.exp(-T / (2 * tau));
    const a = (Vh + Vl * x) / (1 + x);
    const b = (Vl + Vh * x) / (1 + x);
    let tm = t % T;
    if (tm < 0) tm += T;
    let uin, uc;
    if (tm < T / 2) { uin = Vh; uc = Vh + (b - Vh) * Math.exp(-tm / tau); }
    else { uin = Vl; uc = Vl + (a - Vl) * Math.exp(-(tm - T / 2) / tau); }
    return { uin, uc, i: (uin - uc) / R };
  }

  /* ---------- Разбор чисел, введённых студентом ---------- */
  function parseNum(s) {
    if (s == null) return NaN;
    const t = String(s).trim().replace(/\s+/g, '').replace(',', '.').replace(/[−–—]/g, '-');
    if (t === '') return NaN;
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
    return Number(t);
  }

  Object.assign(SIM, {
    hashStr, mulberry32, INVENTORY, INV, itemLabel, pick, fmtR, fmtC, fmtNum, trimNum,
    makeTwin, solveDC, simulate, gauss, MODES, MODE_GROUPS, formatReading, buildNetlist, evaluate,
    idealSolve, meterNodes, rcResponse, parseNum, SRC_LIMIT
  });
})(typeof window !== 'undefined' ? window : globalThis);
