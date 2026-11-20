/* Интерактивная схема на наборной панели: элементы по ГОСТ, контрольные точки,
   перемычки для включения амперметра, щупы мультиметров. */
(function (root) {
  'use strict';
  const SIM = root.SIM;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function sub(s) {
    return esc(s).replace(/(^|[^A-Za-zА-Яа-я])(R|U|I|E)(вн\d*|н|\d+)/g, '$1$2<tspan baseline-shift="sub" font-size="72%">$3</tspan>');
  }

  function render(bench, view) {
    const P = n => bench.nodes[n];
    const out = [];
    const W = bench.w, H = bench.h;
    const deg = {};
    const bump = n => { deg[n] = (deg[n] || 0) + 1; };
    bench.parts.forEach(p => {
      if (p.t === 'pot') { bump(p.a); bump(p.b); bump(p.w); }
      else if (p.t === 'src' || p.t === 'gen') { bump(p.p); bump(p.n); }
      else { bump(p.a); bump(p.b); }
    });

    const axis = (a, b) => {
      const [x1, y1] = P(a), [x2, y2] = P(b);
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      return { x1, y1, x2, y2, len, ux, uy, mx: (x1 + x2) / 2, my: (y1 + y2) / 2, horiz: Math.abs(uy) < 0.5 };
    };
    const leads = (g, hl) => {
      out.push(`<line class="w" x1="${g.x1}" y1="${g.y1}" x2="${g.mx - g.ux * hl}" y2="${g.my - g.uy * hl}"/>`);
      out.push(`<line class="w" x1="${g.mx + g.ux * hl}" y1="${g.my + g.uy * hl}" x2="${g.x2}" y2="${g.y2}"/>`);
    };
    const partLabels = (g, name, value, side, off) => {
      off = off || 0;
      if (g.horiz) {
        const up = side !== 'b';
        if (name) out.push(`<text class="pl" x="${g.mx}" y="${g.my - 15 - off}" text-anchor="middle">${sub(name)}</text>`);
        if (value) out.push(`<text class="pv" x="${g.mx}" y="${g.my + 26 + off}" text-anchor="middle">${esc(value)}</text>`);
        void up;
      } else {
        const left = side === 'l';
        const x = left ? g.mx - 14 - off : g.mx + 14 + off;
        const an = left ? 'end' : 'start';
        if (name) out.push(`<text class="pl" x="${x}" y="${g.my - 6}" text-anchor="${an}">${sub(name)}</text>`);
        if (value) out.push(`<text class="pv" x="${x}" y="${g.my + 16}" text-anchor="${an}">${esc(value)}</text>`);
      }
    };
    const hitRect = (g, w, h, attrs) => {
      if (view.static) return;
      const rw = g.horiz ? w : h, rh = g.horiz ? h : w;
      out.push(`<rect class="hit" x="${g.mx - rw / 2}" y="${g.my - rh / 2}" width="${rw}" height="${rh}" ${attrs}/>`);
    };

    // провода
    bench.parts.filter(p => p.t === 'wire').forEach(p => {
      const [x1, y1] = P(p.a), [x2, y2] = P(p.b);
      if (x1 === x2 || y1 === y2) out.push(`<line class="w" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
      else out.push(`<polyline class="w" points="${x1},${y1} ${x2},${y1} ${x2},${y2}"/>`);
    });

    bench.parts.forEach(p => {
      switch (p.t) {
        case 'res': {
          const g = axis(p.a, p.b);
          const val = view.slotValue(p.slot);
          if (val === 'short') {
            out.push(`<line class="w" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>`);
            partLabels(g, p.label, 'перемычка (к.з.)', p.side);
          } else if (!val) {
            leads(g, 22);
            const bw = g.horiz ? 44 : 16, bh = g.horiz ? 16 : 44;
            out.push(`<rect class="body empty" x="${g.mx - bw / 2}" y="${g.my - bh / 2}" width="${bw}" height="${bh}" rx="2"/>`);
            out.push(`<text class="q" x="${g.mx}" y="${g.my + 4}" text-anchor="middle">?</text>`);
            partLabels(g, p.label, view.slotOpenText(p.slot), p.side);
          } else {
            leads(g, 22);
            const bw = g.horiz ? 44 : 16, bh = g.horiz ? 16 : 44;
            out.push(`<rect class="body" x="${g.mx - bw / 2}" y="${g.my - bh / 2}" width="${bw}" height="${bh}"/>`);
            partLabels(g, p.label, view.slotText(p.slot), p.side);
          }
          hitRect(g, 52, 28, `data-slot="${p.slot}" tabindex="0" role="button" aria-label="Миниблок ${esc(p.label)}"`);
          break;
        }
        case 'cap': {
          const g = axis(p.a, p.b);
          const val = view.slotValue(p.slot);
          leads(g, 5);
          const nx = -g.uy, ny = g.ux;
          for (const s of [-5, 5]) {
            const cx = g.mx + g.ux * s, cy = g.my + g.uy * s;
            out.push(`<line class="plate${val ? '' : ' empty'}" x1="${cx - nx * 14}" y1="${cy - ny * 14}" x2="${cx + nx * 14}" y2="${cy + ny * 14}"/>`);
          }
          partLabels(g, p.label, val ? view.slotText(p.slot) : 'не вставлен', p.side, 6);
          hitRect(g, 30, 40, `data-slot="${p.slot}" tabindex="0" role="button" aria-label="Миниблок ${esc(p.label)}"`);
          break;
        }
        case 'src': {
          const g = axis(p.n, p.p);
          const flipped = !!(p.flip && view.st.flip && view.st.flip[p.flip]);
          const on = view.srcOn(p);
          const tripped = view.tripped && view.tripped.has(p.id);
          leads(g, 17);
          out.push(`<g class="src${on ? '' : ' off'}${tripped ? ' trip' : ''}">`);
          out.push(`<circle class="body" cx="${g.mx}" cy="${g.my}" r="17"/>`);
          const d = flipped ? -1 : 1;
          const ax = g.mx - g.ux * 10 * d, ay = g.my - g.uy * 10 * d, bx = g.mx + g.ux * 10 * d, by = g.my + g.uy * 10 * d;
          out.push(`<line class="arrow" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" marker-end="url(#ah)"/>`);
          out.push('</g>');
          const pe = flipped ? [g.x1, g.y1] : [g.x2, g.y2];
          const plusY = pe[1] < g.my ? g.my - 16 : g.my + 26;
          out.push(`<text class="pol" x="${g.mx - 25}" y="${plusY}" text-anchor="middle">+</text>`);
          partLabels(g, p.label, p.sub, p.side || 'r', 8);
          if (tripped) out.push(`<text class="trip-t" x="${g.mx - 21}" y="${g.my + 32}" text-anchor="end">I&gt;</text>`);
          if (flipped) out.push(`<text class="pv warn-t" x="${g.mx + 22}" y="${g.my + 30}">полюса переставлены</text>`);
          break;
        }
        case 'gen': {
          const g = axis(p.n, p.p);
          leads(g, 17);
          out.push(`<g class="src${view.genOn ? '' : ' off'}"><circle class="body" cx="${g.mx}" cy="${g.my}" r="17"/>`);
          const wave = p.form === 'sine'
            ? `M${g.mx - 11} ${g.my} q5.5 -12 11 0 t11 0`
            : `M${g.mx - 10} ${g.my + 5} h4 v-10 h6 v10 h6 v-10 h4`;
          out.push(`<path class="glyph" d="${wave}"/></g>`);
          partLabels(g, p.label, p.sub, 'r', 8);
          break;
        }
        case 'mfix': {
          const g = axis(p.a, p.b);
          leads(g, 15);
          out.push(`<circle class="mfix" cx="${g.mx}" cy="${g.my}" r="15"/>`);
          out.push(`<text class="mfix-t" x="${g.mx}" y="${g.my + 4}" text-anchor="middle">${esc(p.label)}</text>`);
          break;
        }
        case 'pot': {
          const g = axis(p.a, p.b);
          leads(g, 32);
          out.push(`<rect class="body" x="${g.mx - 8}" y="${g.my - 32}" width="16" height="64"/>`);
          const k = Math.min(1, Math.max(0, (view.st.pot && view.st.pot[p.id] != null ? view.st.pot[p.id] : 0) / 10));
          const tipY = g.my + 29 - k * 58;
          const [wx, wy] = P(p.w);
          out.push(`<polyline class="w" points="${wx},${wy} ${g.mx + 28},${wy} ${g.mx + 28},${tipY} ${g.mx + 12},${tipY}"/>`);
          out.push(`<line class="arrow" x1="${g.mx + 14}" y1="${tipY}" x2="${g.mx + 9}" y2="${tipY}" marker-end="url(#ah)"/>`);
          out.push(`<text class="pv" x="${g.mx - 13}" y="${g.my - 22}" text-anchor="end">10</text>`);
          out.push(`<text class="pv" x="${g.mx - 13}" y="${g.my + 32}" text-anchor="end">0</text>`);
          out.push(`<text class="pl" x="${g.mx - 13}" y="${g.my + 4}" text-anchor="end">${esc(p.label)}</text>`);
          if (!view.static) {
            out.push(`<text class="pv" x="${g.mx + 34}" y="${g.my - 40}">α = ${SIM.trimNum(k * 10, 3)}</text>`);
            out.push(`<rect class="hit" x="${g.mx - 12}" y="${g.my - 36}" width="44" height="72" data-pot="${p.id}" tabindex="0" role="button" aria-label="Потенциометр"/>`);
          }
          break;
        }
        case 'jmp': {
          const g = axis(p.a, p.b);
          const mk = view.jumperMeter(p.id);
          const removed = view.st.jumpersOff && view.st.jumpersOff[p.id];
          if (mk != null) {
            leads(g, 15);
            out.push(`<circle class="meter-in" cx="${g.mx}" cy="${g.my}" r="15" style="stroke:var(--m${mk + 1})"/>`);
            out.push(`<text class="meter-t" x="${g.mx}" y="${g.my + 4}" text-anchor="middle">M${mk + 1}</text>`);
            const px = g.mx - g.ux * 21 + (g.horiz ? 0 : 9), py = g.my - g.uy * 21 + (g.horiz ? -7 : 4);
            out.push(`<text class="pol small" x="${px}" y="${py}" text-anchor="middle">+</text>`);
          } else {
            leads(g, 10);
            for (const s of [-10, 10]) out.push(`<circle class="peg" cx="${g.mx + g.ux * s}" cy="${g.my + g.uy * s}" r="3.5"/>`);
            if (!removed) out.push(`<line class="jbar" x1="${g.mx - g.ux * 10}" y1="${g.my - g.uy * 10}" x2="${g.mx + g.ux * 10}" y2="${g.my + g.uy * 10}"/>`);
          }
          if (p.label) {
            if (g.horiz) out.push(`<text class="jl" x="${g.mx}" y="${g.my + 30}" text-anchor="middle">${esc(p.label)}</text>`);
            else out.push(`<text class="jl" x="${g.mx + 20}" y="${g.my + 4}">${esc(p.label)}</text>`);
          }
          hitRect(g, 40, 30, `data-jmp="${p.id}" tabindex="0" role="button" aria-label="Перемычка ${esc(p.label || '')}"`);
          break;
        }
        default: break;
      }
    });

    // узлы
    Object.keys(bench.nodes).forEach(n => {
      const [x, y, o] = P(n);
      if (o && o.tp) return;
      if ((deg[n] || 0) >= 3) out.push(`<circle class="dot" cx="${x}" cy="${y}" r="3.2"/>`);
    });
    Object.keys(bench.nodes).forEach(n => {
      const [x, y, o] = P(n);
      if (!o || !o.tp) return;
      const lp = o.lp || 'n';
      const pos = { n: [x, y - 11, 'middle'], s: [x, y + 21, 'middle'], e: [x + 11, y + 5, 'start'], w: [x - 11, y + 5, 'end'] }[lp];
      const armedP = view.arm && view.arm.p === n;
      out.push(`<circle class="tp${armedP ? ' armed' : ''}" cx="${x}" cy="${y}" r="5"/>`);
      out.push(`<text class="tpl" x="${pos[0]}" y="${pos[1]}" text-anchor="${pos[2]}">${esc(o.tp)}</text>`);
      if (!view.static) out.push(`<circle class="tp-hit" cx="${x}" cy="${y}" r="14" data-tp="${n}" tabindex="0" role="button" aria-label="Точка ${esc(o.tp)}"/>`);
    });

    // щупы вольтметров
    const cx0 = W / 2, cy0 = H / 2;
    (view.st.meters || []).forEach((m, k) => {
      if (!m.conn || m.conn.type !== 'par') return;
      const a = P(m.conn.p), b = P(m.conn.n);
      if (!a || !b) return;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      // изгибаем провод щупа внутрь контура схемы — там обычно свободно
      const toward = nx * (cx0 - mx) + ny * (cy0 - my);
      if (toward < 0 || (Math.abs(toward) < 1e-6 && ny > 0)) { nx = -nx; ny = -ny; }
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const off = Math.min(60, 26 + 0.1 * len) + k * 14;
      const ax = Math.min(W - 16, Math.max(16, mx + nx * off)), ay = Math.min(H - 14, Math.max(14, my + ny * off));
      const qx = 2 * ax - mx, qy = 2 * ay - my;
      out.push(`<path class="probe" style="stroke:var(--m${k + 1})" d="M${a[0]} ${a[1]} Q${qx} ${qy} ${b[0]} ${b[1]}"/>`);
      out.push(`<circle class="probe-tip" cx="${a[0]}" cy="${a[1]}" r="6.5" style="stroke:var(--jack-red)"/>`);
      out.push(`<circle class="probe-tip" cx="${b[0]}" cy="${b[1]}" r="6.5" style="stroke:var(--ink)"/>`);
      out.push(`<circle class="meter-in" cx="${ax}" cy="${ay}" r="13" style="stroke:var(--m${k + 1})"/>`);
      out.push(`<text class="meter-t" x="${ax}" y="${ay + 4}" text-anchor="middle">M${k + 1}</text>`);
    });

    (bench.notes || []).forEach(t => out.push(`<text class="${t.cls || 'note'}" x="${t.x}" y="${t.y}" text-anchor="middle">${t.s}</text>`));

    const cls = 'schem' + (view.arm ? ' arming' : '');
    return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Схема опыта">
      <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" class="ahead"/></marker></defs>${out.join('')}</svg>`;
  }

  SIM.renderSchematic = render;
})(typeof window !== 'undefined' ? window : globalThis);
