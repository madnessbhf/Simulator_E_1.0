/* Вид стенда: модули с гнёздами, наборная панель, набор миниблоков, провода.
   Обрабатывает установку миниблоков, протягивание проводов, выбор и удаление. */
(function (root) {
  'use strict';
  const SIM = root.SIM, ST = SIM.Stand;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const WIRE_COLORS = [['red', 'красный'], ['black', 'чёрный'], ['blue', 'синий'], ['yellow', 'жёлтый'], ['green', 'зелёный']];

  let env = null;          // { lab, ls, twin, changed(), getEv() }
  let wireMarkup = '';
  const ui = { placing: null, wireFrom: null, drag: null, sel: null, hover: null, color: 'red', msg: '', pointer: null };

  function jackHtml(id) {
    const j = ST.JACKS[id];
    return `<span class="jk"><button type="button" class="jack ${j.color}" data-plug="${id}" title="${esc(j.title)}" aria-label="${esc(j.title)}"></button><small>${esc(j.label)}</small></span>`;
  }

  /* ---------- Модули ---------- */
  function genModule(ls, ac) {
    const g = ls.gen;
    const dc = ['GU1', 'GU2', 'GU3'].map(src => {
      const s = ls.gu[src];
      const knob = src === 'GU3' ? `
        <div class="knob-row"><input type="range" min="0" max="1" step="0.0005" value="${s.set}" data-act="gu-set" data-src="GU3" aria-label="Регулятор напряжения GU3">
        <output class="knob-val" id="gu3-turns">${SIM.fmtNum(s.set * 10, 2)} об.</output></div>
        <div class="fine">${[-0.05, -0.0005, 0.0005, 0.05].map(d => `<button type="button" class="btn tiny" data-act="gu-fine" data-d="${d}" aria-label="${d > 0 ? 'Прибавить' : 'Убавить'}">${Math.abs(d) > 0.01 ? (d > 0 ? '+ +' : '− −') : (d > 0 ? '+' : '−')}</button>`).join('')}</div>` : '';
      return `<div class="gu">
        <div class="gu-head"><span class="gu-name">${src}</span><span class="gu-spec">${src === 'GU3' ? '0…15 В · 0,2 А' : '15 В · 0,2 А'}</span>
          <label class="tumbler"><input type="checkbox" data-act="gu-on" data-src="${src}" ${s.on ? 'checked' : ''}><span>вкл.</span></label>
          <span class="trip-ind" title="Индикатор срабатывания защиты"><span class="led trip" data-trip="${src}"></span><span class="led-l">I&gt;</span></span>
          <span class="jacks">${jackHtml(`j:${src}+`)}${jackHtml(`j:${src}-`)}</span></div>${knob}</div>`;
    }).join('');
    const forms = [['sine', '∿ синус'], ['bipolar', 'меандр ±'], ['pulse', 'импульсы +']];
    return `<div class="module st-gen">
      <div class="m-title">Блок генераторов напряжений</div>
      <div class="gen-grid">
        <div class="gen-dc">
          <div class="power-row"><label class="pwr"><input type="checkbox" data-act="power" ${ls.power ? 'checked' : ''}><span class="pwr-key" aria-hidden="true"></span><span>СЕТЬ</span></label>
            <span class="led pwr-led ${ls.power ? 'on' : ''}" id="pwr-led"></span><span class="muted" id="pwr-t">${ls.power ? 'питание включено' : 'питание выключено'}</span></div>
          <div class="m-subtitle">Генератор постоянных напряжений</div>${dc}
          <p class="muted small-note">Шкалы в вольтах у GU3 нет — напряжение устанавливают по вольтметру.</p>
        </div>
        <div class="gen-sf">
          <div class="m-subtitle">Генератор напряжений специальной формы</div>
          <div class="seg" role="radiogroup" aria-label="Форма сигнала">${forms.map(([v, t]) => `<button type="button" class="seg-b" role="radio" aria-checked="${g.form === v}" data-act="gen-form" data-v="${v}">${t}</button>`).join('')}</div>
          <div class="ctl-l">Амплитуда 0…10 В</div>
          ${ac ? `<label class="gen-exact">U<sub>m</sub>, В <input type="number" inputmode="decimal" min="0" max="10.2" step="0.01" data-act="gen-amp-exact" value="${g.amp}"></label>` : ''}
          <div class="knob-row"><input type="range" min="0" max="10.2" step="0.01" value="${g.amp}" data-act="gen-amp" aria-label="Амплитуда"></div>
          <div class="fine">${[-0.5, -0.01, 0.01, 0.5].map(d => `<button type="button" class="btn tiny" data-act="gen-amp-fine" data-d="${d}">${d > 0 ? '+' : '−'}${SIM.trimNum(Math.abs(d))}</button>`).join('')}</div>
          <div class="ctl-l">Частота 0,2…20 кГц</div>
          <div class="seg7"><span id="freq-disp">${freqText(g.f)}</span><small>кГц</small></div>
          ${ac ? `<label class="gen-exact">f, Гц <input type="number" inputmode="numeric" min="${FREQ_MIN}" max="${FREQ_MAX}" step="1" data-act="gen-f-exact" value="${g.f}"></label>` : ''}
          <div class="knob-row"><input type="range" min="0" max="1" step="0.0005" value="${fToX(g.f)}" data-act="gen-f" aria-label="Частота"></div>
          <div class="fine">${[['÷', 0.95], ['−1 Гц', -1], ['+1 Гц', 1], ['×', 1.05]].map(([t, d]) => `<button type="button" class="btn tiny" data-act="gen-f-fine" data-d="${d}">${t}</button>`).join('')}</div>
          <div class="gen-out"><span class="trip-ind"><span class="led trip" data-trip="GEN"></span><span class="led-l">I&gt;</span></span><span class="jacks">${jackHtml('j:GEN+')}${jackHtml('j:GEN-')}</span></div>
        </div>
      </div>
      <div class="m-tag">212.2</div></div>`;
  }
  const FREQ_MIN = 200, FREQ_MAX = 20000;
  const fToX = f => Math.log(f / FREQ_MIN) / Math.log(FREQ_MAX / FREQ_MIN);
  const xToF = x => FREQ_MIN * Math.pow(FREQ_MAX / FREQ_MIN, x);
  const freqText = f => (f >= 10000 ? (f / 1000).toFixed(2) : (f / 1000).toFixed(3));

  function modeOptions(sel, ac) {
    return SIM.MODE_GROUPS.map(([g, ids]) => {
      ids = ids.filter(id => ac || !SIM.MODES[id].ac);
      if (!ids.length) return '';
      const o = ids.map(id => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(SIM.MODES[id].label)}</option>`).join('');
      return g ? `<optgroup label="${esc(g)}">${o}</optgroup>` : o;
    }).join('');
  }
  function metersModule(ls, ac) {
    return `<div class="module st-dmm">
      <div class="m-title">Блок мультиметров</div>
      <div class="dmms">${ls.meters.map((m, k) => `
        <div class="dmm" style="--mc: var(--m${k + 1})" data-dmm="${k}">
          <div class="dmm-head"><span class="chip">M${k + 1}</span><span>MY60</span></div>
          <div class="lcd" aria-live="polite"><span class="lcd-ann" id="lcd-ann-${k}"></span><span class="lcd-val" id="lcd-${k}"></span><span class="lcd-unit" id="lcd-u-${k}"></span></div>
          <label class="dmm-mode"><span>Род работы и предел</span><select id="mode-${k}" data-act="mode" data-m="${k}">${modeOptions(m.mode, ac)}</select></label>
          <div class="dmm-jacks">${jackHtml(`j:M${k + 1}:mA`)}${jackHtml(`j:M${k + 1}:COM`)}${jackHtml(`j:M${k + 1}:V`)}</div>
          <ul class="dmm-warn" id="warn-${k}"></ul>
        </div>`).join('')}</div>
      <div class="m-tag">508.2</div></div>`;
  }
  function connectorModule(ac) {
    const row = (c, unit) => `<div class="conn-row"><span class="conn-name">${c}</span><span class="jacks">${jackHtml(`j:${c}+`)}${jackHtml(`j:${c}-`)}</span><output class="vp" id="vp-${c}">—</output><small class="vp-u">${unit}</small></div>`;
    return `<div class="module st-conn">
      <div class="m-title">Коннектор</div>
      <p class="muted small-note conn-note">Виртуальные приборы «ВП ТОЭ» · ${ac ? 'действующие значения' : 'средние значения'}</p>
      ${row('V0', 'В')}${row('V1', 'В')}${row('A1', 'мА')}${row('A2', 'мА')}${row('A3', 'мА')}${row('A4', 'мА')}
      <div class="m-tag">335.1</div></div>`;
  }
  function panelModule() {
    const lines = ST.nodeLines().map(l => `<polyline class="nl" points="${l.map(p => p.join(',')).join(' ')}"/>`).join('');
    const socks = ST.SOCKETS.map(s => `<g class="sock${s.bus ? ' bus' : ''}" data-plug="${s.id}" data-node="${s.node}" transform="translate(${s.x} ${s.y})"><circle class="s-hit" r="17"/><circle class="s-outer" r="11.5"/><circle class="s-inner" r="5"/></g>`).join('');
    return `<div class="module st-panel">
      <div class="m-title">Наборная панель</div>
      <svg class="panel-svg" id="panel-svg" width="${ST.PANEL_W}" height="${ST.PANEL_H}" viewBox="0 0 ${ST.PANEL_W} ${ST.PANEL_H}" role="application" aria-label="Наборная панель с гнёздами">
        <g class="nl-g">${lines}</g><g id="pnl-socks">${socks}</g><g id="pnl-blocks"></g><g id="pnl-ghost"></g>
      </svg>
      <div class="m-tag">305</div></div>`;
  }
  function trayModule(lab) {
    const chip = id => `<button type="button" class="chip-blk" data-sv="pick" data-item="${id}">${esc(ST.itemText(id))}</button>`;
    const R = SIM.INVENTORY.filter(i => i.kind === 'R').map(i => chip(i.id)).join('');
    const C = SIM.INVENTORY.filter(i => i.kind === 'C').map(i => chip(i.id)).join('');
    return `<div class="module st-tray">
      <div class="m-title">Набор миниблоков</div>
      <div class="tool-box" id="tool-box" aria-live="polite"></div>
      <div class="tray-sec"><div class="tray-h">Перемычки и прочее</div><div class="chips">
        <button type="button" class="chip-blk" data-sv="pick" data-item="JMP">перемычка <b id="jmp-left"></b></button>${chip('SW')}${chip('P1k')}</div></div>
      <div class="tray-sec"><div class="tray-h">Резисторы, 2 Вт</div><div class="chips">${R}</div></div>
      <div class="tray-sec"><div class="tray-h">Конденсаторы</div><div class="chips">${C}</div></div>
      <div class="tray-sec"><div class="tray-h">Цвет провода</div><div class="colors">${WIRE_COLORS.map(([c, t]) => `<button type="button" class="wc ${c}" data-sv="color" data-c="${c}" aria-label="${t}" title="${t}"></button>`).join('')}</div></div>
      <div class="tray-actions">${lab.demo ? '<button type="button" class="btn small" data-sv="demo">Пример сборки</button>' : ''}<button type="button" class="btn ghost small" data-sv="clear">${ui.confirmClear ? 'Точно разобрать?' : 'Разобрать всё'}</button></div>
    </div>`;
  }

  function html(lab, ls) {
    return `<div class="stand-scroll"><div class="stand" id="stand">
      <div class="stand-row top">${genModule(ls, lab.ac)}${metersModule(ls, lab.ac)}</div>
      <div class="stand-row bottom">${connectorModule(lab.ac)}${panelModule()}${trayModule(lab)}</div>
      <svg class="wires-layer" id="wires" aria-hidden="true"></svg>
    </div></div>`;
  }

  /* ---------- Отрисовка миниблоков ---------- */
  function blockSvg(b, info, opt) {
    const k = ST.itemKind(b.item);
    const pts = b.pins.map(p => ST.SOCK[p]);
    const cls = ['blk', 'k-' + k];
    if (opt.sel) cls.push('sel');
    if (info && (info.over || info.rev)) cls.push('hot');
    if (opt.shorted) cls.push('shorted');
    if (opt.ghost) cls.push('ghost', opt.valid ? 'ok' : 'bad');
    let g = '';
    if (k === 'P') {
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const x1 = Math.min(...xs) - 17, x2 = Math.max(...xs) + 17, y1 = Math.min(...ys) - 17, y2 = Math.max(...ys) + 17;
      g += `<rect class="body" x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" rx="5"/>`;
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      g += `<text class="bt" x="${cx}" y="${cy - 2}" text-anchor="middle">1 кОм</text>`;
      const pos = env && env.ls.pot && env.ls.pot[b.item] != null ? env.ls.pot[b.item] : 5;
      g += `<text class="bt2" x="${cx}" y="${cy + 12}" text-anchor="middle">α = ${SIM.trimNum(pos, 3)}</text>`;
      ['10', '0', '▸'].forEach((t, i) => { g += `<text class="pin-l" x="${pts[i].x}" y="${pts[i].y - 9}" text-anchor="middle">${t}</text>`; });
    } else {
      const a = pts[0], c = pts[1];
      const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2, horiz = a.y === c.y;
      if (k === 'J') {
        const L = 48, W = 13;
        g += horiz ? `<rect class="body jb" x="${mx - L / 2}" y="${my - W / 2}" width="${L}" height="${W}" rx="6"/>` : `<rect class="body jb" x="${mx - W / 2}" y="${my - L / 2}" width="${W}" height="${L}" rx="6"/>`;
      } else {
        const L = 60, W = 28;
        g += horiz ? `<rect class="body" x="${mx - L / 2}" y="${my - W / 2}" width="${L}" height="${W}" rx="4"/>` : `<rect class="body" x="${mx - W / 2}" y="${my - L / 2}" width="${W}" height="${L}" rx="4"/>`;
        let t;
        if (k === 'S') t = env && env.ls.stand.sw && env.ls.stand.sw[b.uid] ? 'вкл' : 'выкл';
        else if (k === 'C') t = SIM.fmtC(SIM.INV[b.item].nom);
        else t = SIM.fmtR(SIM.INV[b.item].nom);
        const rotT = horiz ? '' : ` transform="rotate(-90 ${mx} ${my})"`;
        g += `<text class="bt" x="${mx}" y="${my - 4}" text-anchor="middle"${rotT}>${esc(t)}</text>`;
        if (k === 'C' && ST.POLAR[b.item]) g += `<text class="pol-t" x="${a.x + (horiz ? 0 : 12)}" y="${a.y + (horiz ? -16 : 4)}" text-anchor="middle">+</text>`;
      }
    }
    pts.forEach(p => { g += `<circle class="pin" cx="${p.x}" cy="${p.y}" r="3.5"/>`; });
    return `<g class="${cls.join(' ')}" ${opt.ghost ? '' : `data-block="${b.uid}" tabindex="0" role="button" aria-label="Миниблок ${esc(ST.itemText(b.item))}"`}>${g}</g>`;
  }

  /* ---------- Провода ---------- */
  function plugCenter(id, base) {
    const el = document.querySelector(`#stand [data-plug="${CSS.escape(id)}"]`);
    if (!el) return null;
    const t = el.querySelector('.s-outer') || el;
    const r = t.getBoundingClientRect();
    return [r.left + r.width / 2 - base.left, r.top + r.height / 2 - base.top];
  }
  function wireCurve(p, q) {
    const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
    const sag = Math.min(110, 18 + d * 0.22);
    const shift = dx * 0.2;
    return { d: `M${p[0]} ${p[1]} C${p[0] + shift} ${p[1] + sag} ${q[0] - shift} ${q[1] + sag} ${q[0]} ${q[1]}`, shift, sag };
  }
  function wireHandle(p, shift, sag, end) {
    const length = Math.hypot(shift, sag);
    return `<circle class="w-handle" data-wire-end="${end}" cx="${p[0] + 18 * shift / length}" cy="${p[1] + 18 * sag / length}" r="8"/>`;
  }
  function wirePlug(p, end, socket) {
    return `<circle class="w-plug" ${socket ? `data-wire-end="${end}" data-socket="${esc(socket)}"` : ''} cx="${p[0]}" cy="${p[1]}" r="7"/>`;
  }
  function drawWires() {
    const standEl = document.getElementById('stand'), svg = document.getElementById('wires');
    if (!standEl || !svg || !env) return;
    const base = standEl.getBoundingClientRect();
    svg.setAttribute('width', standEl.scrollWidth);
    svg.setAttribute('height', standEl.scrollHeight);
    let g = '', selected = '';
    env.ls.stand.wires.forEach(w => {
      let p = plugCenter(w.a, base), q = plugCenter(w.b, base);
      if (!p || !q) return;
      const sel = ui.sel && ui.sel.type === 'wire' && ui.sel.uid === w.uid;
      const drag = ui.drag && ui.drag.uid === w.uid ? ui.drag : null;
      if (drag) {
        const point = [drag.x - base.left, drag.y - base.top];
        if (drag.end === 'a') p = point;
        else q = point;
      }
      const { d, shift, sag } = wireCurve(p, q);
      const handles = sel && !drag ? wireHandle(p, shift, sag, 'a') + wireHandle(q, -shift, sag, 'b') : '';
      const wire = `<g class="wire w-${w.color}${sel ? ' sel' : ''}${drag ? ' rubber' : ''}" data-wire="${w.uid}">
        ${drag ? '' : `<path class="w-hit" d="${d}"/>`}<path class="w-out" d="${d}"/><path class="w-in" d="${d}"/>
        ${wirePlug(p, 'a', drag ? null : w.a)}${wirePlug(q, 'b', drag ? null : w.b)}${handles}</g>`;
      if (sel) selected = wire;
      else g += wire;
    });
    if (ui.wireFrom && ui.pointer) {
      const p = plugCenter(ui.wireFrom, base);
      if (p) g += `<g class="wire w-${ui.color} rubber"><path class="w-in" d="${wireCurve(p, [ui.pointer[0] - base.left, ui.pointer[1] - base.top]).d}"/><circle class="w-plug" cx="${p[0]}" cy="${p[1]}" r="7"/></g>`;
    }
    const markup = g + selected;
    if (markup !== wireMarkup) {
      wireMarkup = markup;
      svg.innerHTML = markup;
    }
  }

  /* ---------- Обновление ---------- */
  function shortedBlocks() {
    const n = ST.nets(env.ls);
    const out = new Set();
    env.ls.stand.blocks.forEach(b => {
      const k = ST.itemKind(b.item);
      if (k === 'R' || k === 'C') { if (n.find(b.pins[0]) === n.find(b.pins[1])) out.add(b.uid); }
    });
    return out;
  }
  function update(ev) {
    if (!env || !document.getElementById('stand')) return;
    const ls = env.ls;
    const shorted = shortedBlocks();
    const blocksG = document.getElementById('pnl-blocks');
    blocksG.innerHTML = ls.stand.blocks.map(b => blockSvg(b, ev && ev.blocks[b.uid], { sel: ui.sel && ui.sel.type === 'block' && ui.sel.uid === b.uid, shorted: shorted.has(b.uid) })).join('');
    drawGhost();
    // набор
    document.querySelectorAll('#stand .chip-blk').forEach(ch => {
      const item = ch.dataset.item;
      const left = ST.available(ls.stand, item);
      ch.classList.toggle('placed', left <= 0);
      ch.classList.toggle('active', !!(ui.placing && ui.placing.item === item));
    });
    const jl = document.getElementById('jmp-left');
    if (jl) jl.textContent = '× ' + ST.available(ls.stand, 'JMP');
    document.querySelectorAll('#stand .wc').forEach(b => b.classList.toggle('on', b.dataset.c === ui.color));
    // занятость гнёзд
    const occ = ST.occupancy(ls.stand);
    document.querySelectorAll('#pnl-socks .sock').forEach(s => s.classList.toggle('used', occ.has(s.dataset.plug)));
    // коннектор
    if (ev) {
      ['V0', 'V1'].forEach(c => { const o = document.getElementById('vp-' + c); if (o) o.textContent = SIM.fmtNum(ev.conn[c], Math.abs(ev.conn[c]) >= 10 ? 2 : 3); });
      ['A1', 'A2', 'A3', 'A4'].forEach(c => { const o = document.getElementById('vp-' + c); if (o) { const v = ev.conn[c] * 1000; o.textContent = SIM.fmtNum(v, Math.abs(v) >= 100 ? 1 : 2); } });
    }
    document.querySelectorAll('#stand .jack').forEach(j => j.classList.toggle('used', ST.wired(ls.stand, j.dataset.plug)));
    toolBox();
    drawWires();
  }
  function drawGhost() {
    const g = document.getElementById('pnl-ghost');
    if (!g) return;
    if (!ui.placing || !ui.hover || !ST.SOCK[ui.hover] || ST.SOCK[ui.hover].bus) { g.innerHTML = ''; return; }
    const s = ST.SOCK[ui.hover];
    const res = ST.canPlace(env.ls.stand, ui.placing.item, s.c, s.r, ui.placing.rot, ui.placing.move);
    if (!res.pins) { g.innerHTML = ''; return; }
    g.innerHTML = blockSvg({ uid: 'ghost', item: ui.placing.item, pins: res.pins }, null, { ghost: true, valid: res.ok });
  }
  function toolBox() {
    const box = document.getElementById('tool-box');
    if (!box) return;
    const ls = env.ls;
    let h = '';
    if (ui.placing) {
      h = `<p><b>Установка: ${esc(ST.itemText(ui.placing.item))}.</b> Наведите на гнездо панели и щёлкните. Выводы встанут в два соседних гнезда — они должны быть в <b>разных</b> узлах.</p>
        <div class="tb-btns"><button type="button" class="btn small" data-sv="rotate">Повернуть (R)</button><button type="button" class="btn ghost small" data-sv="cancel">Отмена (Esc)</button></div>`;
    } else if (ui.wireFrom) {
      h = `<p><b>Провод</b> от гнезда ${esc(plugName(ui.wireFrom))}. Щёлкните второе гнездо — на панели или на приборе.</p>
        <div class="tb-btns"><button type="button" class="btn ghost small" data-sv="cancel">Отмена (Esc)</button></div>`;
    } else if (ui.sel && ui.sel.type === 'block') {
      const b = ls.stand.blocks.find(x => x.uid === ui.sel.uid);
      if (b) {
        const k = ST.itemKind(b.item);
        const ev = env.getEv && env.getEv();
        const info = ev && ev.blocks[b.uid];
        h = `<p><b>${esc(ST.itemText(b.item))}</b>${info && info.P != null ? ` · P = ${SIM.fmtNum(info.P * 1000, info.P < 0.1 ? 1 : 0)} мВт` : ''}</p>`;
        if (k === 'P') {
          const v = ls.pot[b.item] != null ? ls.pot[b.item] : 5;
          h += `<div class="knob-row"><input id="pot-${b.item}" type="range" min="0" max="10" step="0.05" value="${v}" data-act="pot" data-pot="${b.item}" aria-label="Положение движка"><output class="knob-val" id="potv-${b.item}">${SIM.fmtNum(v, 2)}</output></div>
            <div class="fine">${[-1, -0.05, 0.05, 1].map(d => `<button type="button" class="btn tiny" data-act="pot-fine" data-pot="${b.item}" data-d="${d}">${d > 0 ? '+' : '−'}${SIM.trimNum(Math.abs(d))}</button>`).join('')}</div>
            <p class="muted small-note">Выводы: «10» и «0» — концы, «▸» — движок.</p>`;
        }
        h += `<div class="tb-btns">${k === 'S' ? `<button type="button" class="btn small" data-sv="toggle">${ls.stand.sw[b.uid] ? 'Выключить' : 'Включить'}</button>` : ''}
          <button type="button" class="btn small" data-sv="move">Переставить</button><button type="button" class="btn small danger" data-sv="remove">Вынуть</button></div>`;
      }
    } else if (ui.sel && ui.sel.type === 'wire') {
      const w = ls.stand.wires.find(x => x.uid === ui.sel.uid);
      if (w) h = `<p><b>Провод</b>: ${esc(plugName(w.a))} — ${esc(plugName(w.b))}</p><p>Возьмитесь за нужный конец провода и перетащите его в другое гнездо.</p><div class="tb-btns"><button type="button" class="btn small danger" data-sv="remove">Убрать провод</button></div>`;
    }
    if (!h) {
      const pot = ls.stand.blocks.find(b => ST.itemKind(b.item) === 'P');
      h = `<p class="muted">Выберите миниблок ниже, чтобы поставить его на панель. Наведите на гнездо, чтобы подсветить его узел и соединённую с ним цепь.</p>`;
      if (pot) h += `<p class="muted small-note">Чтобы повернуть движок потенциометра, щёлкните по нему на панели.</p>`;
    }
    if (ui.msg) h += `<p class="tb-msg">${esc(ui.msg)}</p>`;
    // не перерисовываем, пока пользователь двигает ползунок внутри панели
    const active = document.activeElement;
    if (active && box.contains(active) && active.matches('input[type="range"]') && box.dataset.sig === sigOf()) return;
    box.dataset.sig = sigOf();
    box.innerHTML = h;
  }
  function sigOf() {
    return JSON.stringify([ui.placing, ui.wireFrom, ui.sel, ui.msg]);
  }
  function plugName(id) {
    const s = ST.SOCK[id];
    if (s) return s.bus ? (id.startsWith('p:T') ? 'верхней шины' : 'нижней шины') : `панели (ряд ${s.r + 1}, столбец ${s.c + 1})`;
    return ST.JACKS[id] ? ST.JACKS[id].title : id;
  }

  /* ---------- Действия ---------- */
  function newUid() { const st = env.ls.stand; st.seq = (st.seq || 1) + 1; return 'u' + st.seq; }
  function changed() { ui.msg = ''; env.changed(); }
  function cancel() { ui.placing = null; ui.wireFrom = null; ui.drag = null; ui.msg = ''; update(env.getEv()); }
  function pick(item) {
    const st = env.ls.stand;
    if (ST.available(st, item) <= 0) {
      if (item !== 'JMP') { const b = st.blocks.find(x => x.item === item); if (b) { ui.sel = { type: 'block', uid: b.uid }; ui.placing = null; ui.msg = 'Этот миниблок уже стоит на панели.'; update(env.getEv()); } }
      else { ui.msg = 'Все перемычки уже на панели.'; update(env.getEv()); }
      return;
    }
    ui.placing = ui.placing && ui.placing.item === item ? null : { item, rot: 0 };
    ui.wireFrom = null; ui.sel = null; ui.msg = '';
    update(env.getEv());
  }
  function placeAt(plug) {
    const s = ST.SOCK[plug];
    if (!s || s.bus) { ui.msg = 'Миниблоки ставят в гнёзда поля панели, а не в шины.'; update(env.getEv()); return; }
    const st = env.ls.stand, p = ui.placing;
    const res = ST.canPlace(st, p.item, s.c, s.r, p.rot, p.move);
    if (!res.ok) { ui.msg = res.reason; update(env.getEv()); return; }
    if (p.move) {
      const b = st.blocks.find(x => x.uid === p.move);
      b.pins = res.pins; b.rot = p.rot;
      ui.sel = { type: 'block', uid: b.uid };
      ui.placing = null;
    } else {
      const uid = newUid();
      st.blocks.push({ uid, item: p.item, pins: res.pins, rot: p.rot });
      if (p.item !== 'JMP') ui.placing = null;
      if (ST.itemKind(p.item) === 'S') st.sw[uid] = false;
      if (ST.itemKind(p.item) === 'P' && env.ls.pot[p.item] == null) env.ls.pot[p.item] = 5;
    }
    changed();
  }
  function plugError(st, plug) {
    if (ST.canPlug(st, plug)) return '';
    return ST.occupancy(st).get(plug)?.type === 'pin' ? 'Это гнездо занято выводом миниблока.' : `В одно гнездо можно вставить до ${ST.JACK_MAX} проводов.`;
  }
  function wireError(st, from, to) {
    if (from === to) return 'Подключите концы провода к двум разным гнёздам.';
    if (st.wires.some(w => (w.a === from && w.b === to) || (w.b === from && w.a === to))) return 'Такой провод уже есть.';
    return plugError(st, to);
  }
  function onPlug(plug) {
    const st = env.ls.stand;
    if (ui.placing) { placeAt(plug); return; }
    const occ = ST.occupancy(st).get(plug);
    if (ui.wireFrom) {
      if (plug === ui.wireFrom) { cancel(); return; }
      ui.msg = wireError(st, ui.wireFrom, plug);
      if (ui.msg) { update(env.getEv()); return; }
      st.wires.push({ uid: newUid(), a: ui.wireFrom, b: plug, color: ui.color });
      ui.wireFrom = null;
      changed();
      return;
    }
    if (occ && occ.type === 'pin') { ui.sel = { type: 'block', uid: occ.uid }; update(env.getEv()); return; }
    ui.msg = plugError(st, plug);
    if (ui.msg) { update(env.getEv()); return; }
    ui.wireFrom = plug; ui.sel = null; ui.msg = '';
    update(env.getEv());
  }
  function removeSelected() {
    const st = env.ls.stand;
    if (!ui.sel) return;
    if (ui.sel.type === 'block') { st.blocks = st.blocks.filter(b => b.uid !== ui.sel.uid); delete st.sw[ui.sel.uid]; }
    else st.wires = st.wires.filter(w => w.uid !== ui.sel.uid);
    ui.sel = null; ui.drag = null;
    changed();
  }

  function socketAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      const target = el.closest('#stand [data-plug], #stand [data-block]');
      if (target) return target;
    }
    return null;
  }
  function nearerWireEnd(wireEl, x, y) {
    const [a, b] = [...wireEl.querySelectorAll('.w-plug')].map(plug => {
      const r = plug.getBoundingClientRect();
      return Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    });
    return a <= b ? 'a' : 'b';
  }
  function dropWire(e) {
    const drag = ui.drag;
    ui.drag = null;
    const st = env.ls.stand;
    const wire = st.wires.find(w => w.uid === drag.uid);
    const target = socketAt(e.clientX, e.clientY);
    const plug = target?.dataset.plug;
    if (wire && plug && plug !== wire[drag.end]) {
      const otherEnd = drag.end === 'a' ? 'b' : 'a';
      ui.msg = wireError(st, wire[otherEnd], plug);
      if (!ui.msg) { wire[drag.end] = plug; changed(); return; }
    } else if (target?.dataset.block) {
      ui.msg = 'Это гнездо занято выводом миниблока.';
    }
    update(env.getEv());
  }
  function rotateSel() {
    if (ui.placing) { ui.placing.rot = (ui.placing.rot + 1) & 3; drawGhost(); return; }
    if (ui.sel && ui.sel.type === 'block') {
      const st = env.ls.stand, b = st.blocks.find(x => x.uid === ui.sel.uid);
      const s = ST.SOCK[b.pins[0]];
      for (let d = 1; d <= 3; d++) {
        const r = ((b.rot || 0) + d) & 3;
        const res = ST.canPlace(st, b.item, s.c, s.r, r, b.uid);
        if (res.ok) { b.pins = res.pins; b.rot = r; changed(); return; }
      }
      ui.msg = 'Повернуть на месте нельзя — мешают соседние гнёзда.';
      update(env.getEv());
    }
  }

  function bind(rootEl) {
    let press = null;
    const socketSelector = '[data-plug], .w-plug[data-socket]';
    rootEl.addEventListener('click', e => {
      const t = e.target;
      const sv = t.closest('[data-sv]');
      if (sv) {
        const a = sv.dataset.sv;
        if (a === 'pick') pick(sv.dataset.item);
        else if (a === 'color') {
          ui.color = sv.dataset.c;
          if (ui.sel && ui.sel.type === 'wire') { const w = env.ls.stand.wires.find(x => x.uid === ui.sel.uid); if (w) { w.color = ui.color; changed(); return; } }
          update(env.getEv());
        } else if (a === 'rotate') rotateSel();
        else if (a === 'cancel') cancel();
        else if (a === 'remove') removeSelected();
        else if (a === 'move') { const b = env.ls.stand.blocks.find(x => x.uid === ui.sel.uid); ui.placing = { item: b.item, rot: b.rot || 0, move: b.uid }; ui.sel = null; update(env.getEv()); }
        else if (a === 'toggle') { const st = env.ls.stand; st.sw[ui.sel.uid] = !st.sw[ui.sel.uid]; changed(); }
        else if (a === 'clear') {
          if (!ui.confirmClear) { ui.confirmClear = true; sv.textContent = 'Точно разобрать?'; return; }
          ui.confirmClear = false;
          env.ls.stand = ST.emptyStand();
          ui.sel = null; ui.placing = null; ui.wireFrom = null;
          sv.textContent = 'Разобрать всё';
          changed();
        } else if (a === 'demo') { env.loadDemo(); ui.sel = null; ui.placing = null; ui.wireFrom = null; }
        return;
      }
      const wireEl = t.closest('[data-wire]');
      let plugEl = t.closest('[data-plug]');
      if (wireEl && !t.closest('.w-handle')) {
        const socket = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches('.s-outer, .jack'));
        plugEl = socket?.closest('[data-plug]');
      }
      const blockEl = t.closest('[data-block]');
      if (blockEl && !ui.placing) {
        if (ui.wireFrom) { ui.msg = 'Это гнездо занято выводом миниблока.'; update(env.getEv()); return; }
        ui.sel = { type: 'block', uid: blockEl.dataset.block }; update(env.getEv()); return;
      }
      if (plugEl) { onPlug(plugEl.dataset.plug); return; }
      if (wireEl && !ui.placing && !ui.wireFrom) { ui.sel = { type: 'wire', uid: wireEl.dataset.wire }; ui.msg = ''; update(env.getEv()); return; }
      if (t.closest('.panel-svg') && (ui.wireFrom || ui.sel)) { ui.wireFrom = null; ui.sel = null; update(env.getEv()); }
    });
    rootEl.addEventListener('contextmenu', e => {
      if (ui.placing && e.target.closest('.panel-svg')) { e.preventDefault(); rotateSel(); }
    });
    rootEl.addEventListener('pointerover', e => {
      const s = e.target.closest(socketSelector);
      if (!s) return;
      ui.hover = s.dataset.plug || s.dataset.socket;
      highlight(ui.hover);
      if (ui.placing) drawGhost();
    });
    rootEl.addEventListener('pointerout', e => {
      const s = e.target.closest(socketSelector);
      if (!s) return;
      const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(socketSelector);
      if (to === s) return;
      ui.hover = null;
      highlight(null);
      if (ui.placing) drawGhost();
    });
    rootEl.addEventListener('pointerdown', e => {
      if (ui.placing || ui.wireFrom || ui.drag || !e.isPrimary || e.button !== 0) return;
      const wireEl = e.target.closest('[data-wire]');
      if (!wireEl) return;
      const { clientX: x, clientY: y, pointerId } = e;
      const grip = e.target.closest('[data-wire-end]');
      const end = grip?.dataset.wireEnd || nearerWireEnd(wireEl, x, y);
      press = { uid: wireEl.dataset.wire, end, pointerId, x, y };
    });
    rootEl.addEventListener('pointermove', e => {
      if (press && e.pointerId === press.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 5) {
        rootEl.setPointerCapture(e.pointerId);
        ui.sel = { type: 'wire', uid: press.uid };
        ui.drag = press;
        ui.msg = '';
        press = null;
      }
      if (ui.drag && e.pointerId === ui.drag.pointerId) {
        ui.drag.x = e.clientX;
        ui.drag.y = e.clientY;
      } else if (ui.wireFrom) {
        ui.pointer = [e.clientX, e.clientY];
      } else return;
      drawWires();
    });
    rootEl.addEventListener('pointerup', e => {
      if (press?.pointerId === e.pointerId) press = null;
      if (ui.drag && e.pointerId === ui.drag.pointerId) dropWire(e);
    });
    const cancelDrag = e => {
      if (press?.pointerId === e.pointerId) press = null;
      if (!ui.drag || e.pointerId !== ui.drag.pointerId) return;
      ui.drag = null;
      drawWires();
    };
    rootEl.addEventListener('pointerleave', e => { if (press?.pointerId === e.pointerId) press = null; });
    rootEl.addEventListener('pointercancel', cancelDrag);
    rootEl.addEventListener('lostpointercapture', e => { if (e.target === rootEl) cancelDrag(e); });
  }
  function highlight(plug) {
    const st = document.getElementById('stand');
    if (!st) return;
    st.querySelectorAll('.hl-node, .hl-net').forEach(el => el.classList.remove('hl-node', 'hl-net'));
    if (!plug) return;
    const n = ST.nets(env.ls), net = n.find(plug);
    st.querySelectorAll('[data-plug]').forEach(el => { if (n.find(el.dataset.plug) === net) el.classList.add('hl-net'); });
    const s = ST.SOCK[plug];
    if (s) st.querySelectorAll(`.sock[data-node="${s.node}"]`).forEach(el => el.classList.add('hl-node'));
  }

  let keyBound = false, ro = null;
  function mount(rootEl, e) {
    env = e;
    wireMarkup = '';
    ui.placing = null; ui.wireFrom = null; ui.drag = null; ui.sel = null; ui.msg = ''; ui.confirmClear = false;
    bind(rootEl);
    if (!keyBound) {
      keyBound = true;
      document.addEventListener('keydown', ev => {
        if (!env || !document.getElementById('stand')) return;
        if (ev.target.matches && ev.target.matches('input, textarea, select')) return;
        if (ev.key === 'Escape' && (ui.placing || ui.wireFrom || ui.sel)) { ui.sel = null; cancel(); }
        else if ((ev.key === 'r' || ev.key === 'R' || ev.key === 'к' || ev.key === 'К') && (ui.placing || (ui.sel && ui.sel.type === 'block'))) rotateSel();
        else if ((ev.key === 'Delete' || ev.key === 'Backspace') && ui.sel) { ev.preventDefault(); removeSelected(); }
        else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('#stand [data-block]')) { ev.preventDefault(); ui.sel = { type: 'block', uid: ev.target.closest('[data-block]').dataset.block }; update(env.getEv()); }
      });
    }
    if (ro) ro.disconnect();
    if (window.ResizeObserver) { ro = new ResizeObserver(() => drawWires()); ro.observe(document.getElementById('stand')); }
  }

  SIM.StandView = { html, mount, update, drawWires, fToX, xToF, freqText, FREQ_MIN, FREQ_MAX, ui };
})(typeof window !== 'undefined' ? window : globalThis);
