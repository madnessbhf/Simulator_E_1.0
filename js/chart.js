/* Графики по данным таблиц (SVG, без внешних библиотек). */
(function (root) {
  'use strict';
  const SIM = root.SIM;
  const NS = 'http://www.w3.org/2000/svg';

  function niceStep(span, count) {
    const raw = span / Math.max(1, count);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function ticks(min, max, count) {
    const step = niceStep(max - min, count);
    const out = [];
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { list: out, step };
  }
  function fmtTick(v, step) {
    const dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
    return v.toFixed(dec).replace('.', ',').replace('-', '−');
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function label(s) {
    // «u_C» → u с нижним индексом C
    return esc(s).replace(/_([A-Za-zА-Яа-я0-9]+)/g, '<tspan baseline-shift="sub" font-size="80%">$1</tspan>');
  }
  function labelHtml(s) { return esc(s).replace(/_([A-Za-zА-Яа-я0-9]+)/g, '<sub>$1</sub>'); }

  function finitePt(p) { return p && isFinite(p[0]) && isFinite(p[1]); }

  function renderChart(host, spec, opt) {
    opt = opt || {};
    const showTheory = !!opt.showTheory;
    const W = Math.max(280, Math.round(host.clientWidth || 560));
    const Hh = spec.small ? 230 : 300;
    const series = spec.series || [];
    const main = series.filter(s => !s.neutral);
    const hasLabels = series.some(s => s.neutral && s.label && s.pts.some(finitePt));
    const m = { l: 50, r: hasLabels ? 92 : 18, t: 22, b: 40 };
    const pw = W - m.l - m.r, ph = Hh - m.t - m.b;

    const all = [];
    series.forEach(s => {
      (s.pts || []).forEach(p => { if (finitePt(p)) all.push(p); });
      (s.theory || []).forEach(p => { if (finitePt(p)) all.push(p); });
    });
    let x0 = spec.x.min, x1 = spec.x.max, y0 = spec.y.min, y1 = spec.y.max;
    if (x0 == null) x0 = Math.min(0, ...all.map(p => p[0]));
    if (x1 == null) x1 = all.length ? Math.max(...all.map(p => p[0])) : 1;
    if (y0 == null) y0 = all.length ? Math.min(0, ...all.map(p => p[1])) : 0;
    if (y1 == null) y1 = all.length ? Math.max(...all.map(p => p[1])) : 1;
    if (spec.y.max == null) y1 = y1 + (y1 - y0) * 0.06;
    if (spec.y.min == null && y0 < 0) y0 = y0 - (y1 - y0) * 0.04;
    if (!(x1 > x0)) x1 = x0 + 1;
    if (!(y1 > y0)) y1 = y0 + 1;
    const xt = ticks(x0, x1, Math.max(3, Math.floor(pw / 70)));
    const yt = ticks(y0, y1, Math.max(3, Math.floor(ph / 45)));
    if (spec.y.max == null) y1 = Math.max(y1, yt.list[yt.list.length - 1]);
    if (spec.y.min == null && y0 < 0) y0 = Math.min(y0, yt.list[0]);
    const X = v => m.l + (v - x0) / (x1 - x0) * pw;
    const Y = v => m.t + ph - (v - y0) / (y1 - y0) * ph;

    let svg = `<svg xmlns="${NS}" class="chart-svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(spec.title)}">`;
    svg += `<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" class="c-plot"/>`;
    yt.list.filter(v => v >= y0 - 1e-9 && v <= y1 + 1e-9).forEach(v => {
      svg += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(v)}" y2="${Y(v)}" class="${Math.abs(v) < 1e-12 ? 'c-base' : 'c-grid'}"/>`;
      svg += `<text x="${m.l - 7}" y="${Y(v) + 4}" class="c-tick" text-anchor="end">${fmtTick(v, yt.step)}</text>`;
    });
    xt.list.filter(v => v >= x0 - 1e-9 && v <= x1 + 1e-9).forEach(v => {
      svg += `<line y1="${m.t}" y2="${m.t + ph}" x1="${X(v)}" x2="${X(v)}" class="${Math.abs(v - x0) < 1e-12 ? 'c-base' : 'c-grid'}"/>`;
      svg += `<text x="${X(v)}" y="${m.t + ph + 16}" class="c-tick" text-anchor="middle">${fmtTick(v, xt.step)}</text>`;
    });
    svg += `<text x="${m.l + pw}" y="${Hh - 9}" class="c-axis" text-anchor="end">${label(spec.x.label)}</text>`;
    svg += `<text x="${m.l - 7}" y="${m.t - 9}" class="c-axis" text-anchor="start">${label(spec.y.label)}</text>`;

    (spec.vlines || []).forEach(vl => {
      if (vl.x < x0 || vl.x > x1) return;
      svg += `<line x1="${X(vl.x)}" x2="${X(vl.x)}" y1="${m.t}" y2="${m.t + ph}" class="c-vline"/>`;
      svg += `<text x="${X(vl.x) + 5}" y="${m.t + ph - 8}" class="c-vlabel">${label(vl.label)}</text>`;
    });

    svg += `<clipPath id="clip-${spec.id}"><rect x="${m.l}" y="${m.t - 6}" width="${pw}" height="${ph + 12}"/></clipPath>`;
    svg += `<g clip-path="url(#clip-${spec.id})">`;
    const pathOf = pts => {
      let d = '', pen = false;
      for (const p of pts) {
        if (!finitePt(p)) { if (p === null) pen = false; continue; }
        d += (pen ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1);
        pen = true;
      }
      return d;
    };
    let slot = 0;
    const colorOf = new Map();
    series.forEach(s => { if (!s.neutral) colorOf.set(s, `var(--s${(slot++ % 3) + 1})`); });
    if (showTheory) {
      main.forEach(s => {
        if (s.theory && s.theory.length) svg += `<path d="${pathOf(s.theory)}" class="c-theory" style="stroke:${colorOf.get(s)}"/>`;
      });
    }
    series.filter(s => s.neutral).forEach(s => {
      const d = pathOf(s.pts);
      if (d) svg += `<path d="${d}" class="c-neutral"/>`;
    });
    main.forEach(s => {
      const d = pathOf(s.pts);
      if (d) svg += `<path d="${d}" class="c-line" style="stroke:${colorOf.get(s)}"/>`;
    });
    svg += '</g>';
    series.filter(s => s.neutral && s.label).forEach(s => {
      const end = s.pts.filter(finitePt).slice(-1)[0];
      if (!end) return;
      const ex = Math.min(X(end[0]), m.l + pw), ey = Math.max(m.t + 8, Math.min(Y(end[1]), m.t + ph));
      svg += `<text x="${ex + 6}" y="${ey + 4}" class="c-direct">${label(s.name)}</text>`;
    });
    const hits = [];
    main.forEach(s => {
      s.pts.forEach(p => {
        if (!finitePt(p) || p[0] < x0 - 1e-9 || p[0] > x1 + 1e-9 || p[1] < y0 - 1e-9 || p[1] > y1 + 1e-9) return;
        const cx = X(p[0]), cy = Y(p[1]);
        svg += `<circle cx="${cx}" cy="${cy}" r="4" class="c-dot" style="fill:${colorOf.get(s)}"/>`;
        hits.push({ cx, cy, s, p });
      });
    });
    hits.forEach((h, k) => { svg += `<circle cx="${h.cx}" cy="${h.cy}" r="12" class="c-hit" data-k="${k}"/>`; });
    if (!hits.length) {
      svg += `<text x="${m.l + pw / 2}" y="${m.t + ph / 2}" class="c-empty" text-anchor="middle">Заполните таблицу — точки появятся на графике</text>`;
    }
    svg += '</svg>';

    let legend = '';
    if (main.length > 1 || showTheory) {
      legend = '<div class="c-legend">' + main.map(s =>
        `<span class="c-key"><svg width="22" height="10" aria-hidden="true"><line x1="1" x2="21" y1="5" y2="5" style="stroke:${colorOf.get(s)}" class="c-line"/><circle cx="11" cy="5" r="3.5" style="fill:${colorOf.get(s)}"/></svg>${labelHtml(s.name)}</span>`
      ).join('') + (showTheory ? '<span class="c-key"><svg width="22" height="10" aria-hidden="true"><line x1="1" x2="21" y1="5" y2="5" class="c-theory c-theory-key"/></svg>расчёт по номиналам</span>' : '') + '</div>';
    }
    host.innerHTML = legend + '<div class="c-wrap">' + svg + '<div class="c-tip" hidden></div></div>';
    const tip = host.querySelector('.c-tip');
    const wrap = host.querySelector('.c-wrap');
    const fmt = v => SIM.trimNum(v, 4);
    wrap.querySelectorAll('.c-hit').forEach(el => {
      el.addEventListener('pointerenter', () => {
        const h = hits[Number(el.dataset.k)];
        tip.innerHTML = `<b>${labelHtml(h.s.name)}</b><br>${labelHtml(spec.x.label)}: ${fmt(h.p[0])}<br>${labelHtml(spec.y.label)}: ${fmt(h.p[1])}`;
        tip.hidden = false;
        const left = Math.min(h.cx + 12, W - 150);
        tip.style.left = left + 'px';
        tip.style.top = Math.max(0, h.cy - 58) + 'px';
      });
      el.addEventListener('pointerleave', () => { tip.hidden = true; });
    });
  }

  SIM.renderChart = renderChart;
  SIM.chartTicks = ticks;
  SIM.fmtTick = fmtTick;
})(typeof window !== 'undefined' ? window : globalThis);
