// ============================================================================
// app.js — Kết nối giao diện, 3D viewer, tối ưu cắt, bản vẽ, CSV & so sánh
// ============================================================================

import {
  STEEL_SPECS, MAT_INFO, DEFAULT_PRICES, KIND_LABELS,
  PRESETS, mkBlk
} from './config.js';
import { calculateAll } from './optimizer.js';
import { RoofViewer3D } from './viewer3d.js';
import {
  exportPlanBlueprint, exportTrussBlueprint, exportCutListBlueprint
} from './blueprints.js';

const $ = (id) => document.getElementById(id);
const fmtNum = (n, d = 1) => Number(n || 0).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtInt = (n) => Math.round(Number(n || 0)).toLocaleString('vi-VN');
const fmtVnd = (n) => Math.round(Number(n || 0)).toLocaleString('vi-VN') + ' đ';

const state = {
  preset: 'nhat_l',
  blocks: PRESETS.nhat_l(),
  selectedId: null,
  selectedMemberId: null,
  memberEditMode: false,
  deletedMemberIds: [],
  memberGroupOverrides: {},
  frameSystem: '3layer',
  webStyle: 'w',
  matMode: 'ngoi_nhat',
  sheetWidth: 1.07,
  steelSpecs: { keo: '40x80x1.4', cauphong: '30x60x1.2', lito: '20x40x1.2' },
  litoStep: 0.34,
  barLen: 6,
  wastePct: 5,
  weldMode: 'lito',
  minWeldLen: 0.6,
  color: '#1e3a5f',
  showSheet: true, xray: false, showKeo: true, showLito: true, showWalls: true, showDim: true,
  cutGroup: 'keo',
  highlightCut: null,
  cmpMode: 'ton_giangoi',
  shopName: 'Cửa hàng Tôn Sắt Kim Khí',
  shopPhone: '',
  custName: '',
  lowPerf: false,
  prices: Object.assign({}, DEFAULT_PRICES)
};
state.selectedId = state.blocks[0].id;

let undoStack = [];
let redoStack = [];
let savedProjects = [];
let latestCalc = null;
let viewer = null;
let svgDrag = null;

// Load saved settings safely
try {
  const sp = localStorage.getItem('mai3d_v4_prices');
  if (sp) Object.assign(state.prices, JSON.parse(sp));
  const si = localStorage.getItem('mai3d_v4_shop');
  if (si) { const o = JSON.parse(si); if (o.shopName) state.shopName = o.shopName; if (o.shopPhone) state.shopPhone = o.shopPhone; }
  const sj = localStorage.getItem('mai3d_v4_projects');
  if (sj) savedProjects = JSON.parse(sj) || [];
} catch (_) {}

function persistMeta() {
  try {
    localStorage.setItem('mai3d_v4_prices', JSON.stringify(state.prices));
    localStorage.setItem('mai3d_v4_shop', JSON.stringify({ shopName: state.shopName, shopPhone: state.shopPhone }));
    localStorage.setItem('mai3d_v4_projects', JSON.stringify(savedProjects));
  } catch (_) {}
}

function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('opacity-0', 'translate-y-4');
  t.classList.add('opacity-100', 'translate-y-0');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    t.classList.add('opacity-0', 'translate-y-4');
    t.classList.remove('opacity-100', 'translate-y-0');
  }, 2200);
}

function getSelectedBlock() {
  return state.blocks.find((b) => b.id === state.selectedId) || state.blocks[0];
}

function snapshotBlocks() {
  return JSON.stringify({
    blocks: state.blocks,
    selectedId: state.selectedId,
    deletedMemberIds: state.deletedMemberIds,
    memberGroupOverrides: state.memberGroupOverrides
  });
}

function restoreSnapshot(raw) {
  const snap = JSON.parse(raw);
  state.blocks = snap.blocks;
  state.selectedId = snap.selectedId;
  state.deletedMemberIds = snap.deletedMemberIds || [];
  state.memberGroupOverrides = snap.memberGroupOverrides || {};
  state.highlightCut = null;
  state.selectedMemberId = null;
  hideMemberPopup();
}

function pushUndo() {
  undoStack.push(snapshotBlocks());
  if (undoStack.length > 35) undoStack.shift();
  redoStack = [];
  syncUndoBtns();
}

function syncUndoBtns() {
  $('btn-undo').disabled = undoStack.length === 0;
  $('btn-redo').disabled = redoStack.length === 0;
}

// ============================================================================
// MEMBER POPUP (EDIT / DELETE INDIVIDUAL STEEL BAR IN 3D)
// ============================================================================
function showMemberPopup(member) {
  state.selectedMemberId = member.id;
  $('mp-title').textContent = `${member.code} · ${member.label}`;
  $('mp-meta').textContent = `Dài ${member.len.toFixed(2)} m · Đang thuộc: ${member.group}`;
  $('mp-group').value = member.group;
  $('member-popup').classList.remove('hidden');
  if (latestCalc && viewer) viewer.update(state, latestCalc);
}

function hideMemberPopup() {
  state.selectedMemberId = null;
  $('member-popup').classList.add('hidden');
  if (latestCalc && viewer) viewer.update(state, latestCalc);
}

// ============================================================================
// MINI 2D DRAG & DROP PLAN
// ============================================================================
function renderMiniPlanAndList() {
  $('blk-count').textContent = String(state.blocks.length);
  let minX = -10, maxX = 10, minZ = -8, maxZ = 10;
  for (const b of state.blocks) {
    minX = Math.min(minX, b.x - b.L / 2 - b.ov - 1.8);
    maxX = Math.max(maxX, b.x + b.L / 2 + b.ov + 1.8);
    minZ = Math.min(minZ, b.z - b.W / 2 - b.ov - 1.8);
    maxZ = Math.max(maxZ, b.z + b.W / 2 + b.ov + 1.8);
  }
  const svg = $('mini-plan');
  svg.setAttribute('viewBox', `${minX} ${minZ} ${Math.max(16, maxX - minX)} ${Math.max(12, maxZ - minZ)}`);
  let out = `<line x1="${minX}" y1="0" x2="${maxX}" y2="0" stroke="#e2e8f0" stroke-width="0.12" />`;
  out += `<line x1="0" y1="${minZ}" x2="0" y2="${maxZ}" stroke="#e2e8f0" stroke-width="0.12" />`;
  for (const b of state.blocks) {
    const isSel = b.id === state.selectedId;
    const x = b.x - b.L / 2 - b.ov, z = b.z - b.W / 2 - b.ov;
    const fill = isSel ? 'rgba(16,185,129,0.28)' : (b.kind === 'dormer' ? 'rgba(245,158,11,0.25)' : 'rgba(14,165,233,0.16)');
    const stroke = isSel ? '#059669' : (b.kind === 'dormer' ? '#d97706' : '#0284c7');
    out += `<g class="plan-blk" data-id="${b.id}" style="cursor:move">
      <rect x="${x}" y="${z}" width="${b.L + b.ov * 2}" height="${b.W + b.ov * 2}" fill="${fill}" stroke="${stroke}" stroke-width="${isSel ? 0.25 : 0.14}" rx="0.18" />
      <text x="${b.x}" y="${b.z + 0.35}" text-anchor="middle" font-size="0.95" font-weight="${isSel ? '700' : '500'}" fill="${isSel ? '#065f46' : '#334155'}" pointer-events="none">${KIND_LABELS[b.kind]}</text>
    </g>`;
  }
  svg.innerHTML = out;
  svg.querySelectorAll('.plan-blk').forEach((el) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.selectedId = el.dataset.id;
      const b = getSelectedBlock();
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const svgP = pt.matrixTransform(svg.getScreenCTM().inverse());
      pushUndo();
      svgDrag = { id: b.id, offX: svgP.x - b.x, offZ: svgP.y - b.z, moved: false };
      if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
      syncEditorFromSelected();
      if (latestCalc && viewer) viewer.update(state, latestCalc);
    });
  });

  $('blocks-list').innerHTML = state.blocks.map((b) => {
    const isSel = b.id === state.selectedId;
    return `<button type="button" data-id="${b.id}" class="blk-row text-[11px] font-medium px-2.5 py-1 rounded-md border ${isSel ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold' : 'border-slate-200 bg-slate-50 text-slate-700'}">${b.name}</button>`;
  }).join('');
  document.querySelectorAll('.blk-row').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedId = btn.dataset.id;
      renderMiniPlanAndList();
      syncEditorFromSelected();
      if (latestCalc && viewer) viewer.update(state, latestCalc);
    });
  });
}

function syncEditorFromSelected() {
  const b = getSelectedBlock();
  if (!b) return;
  $('ed-name').value = b.name;
  $('ed-kind').value = b.kind;
  $('ed-axis').value = b.axis;
  $('ed-axis').disabled = b.kind === 'slope1' || b.kind === 'dormer';
  $('ed-L').value = b.L; $('ed-val-L').textContent = b.L.toFixed(1) + ' m';
  $('ed-W').value = b.W; $('ed-val-W').textContent = b.W.toFixed(1) + ' m';
  $('ed-x').value = b.x; $('ed-val-x').textContent = b.x.toFixed(2) + ' m';
  $('ed-z').value = b.z; $('ed-val-z').textContent = b.z.toFixed(2) + ' m';
  $('ed-ov').value = b.ov; $('ed-val-ov').textContent = b.ov.toFixed(1) + ' m';
  $('ed-baseY').value = b.baseY; $('ed-val-baseY').textContent = b.baseY.toFixed(1) + ' m';
  $('ed-keoStep').value = b.keoStep || 2.4;
  $('ed-cpStep').value = b.cpStep || 1.2;
  $('ed-wall').checked = !!b.hasWall;
  $('ed-pillars').checked = !!b.hasPillars;
  $('ed-finial').checked = !!b.hasFinial;

  // Quy đổi độ dốc 2 chiều (Approved #1)
  const span = b.kind === 'slope1' ? (b.W + b.ov * 2) : (((b.axis === 'x' ? b.W : b.L) + b.ov * 2) / 2);
  const tanA = Math.tan((b.pitch * Math.PI) / 180);
  $('ed-pitch-deg').value = Math.round(b.pitch);
  $('ed-pitch-rise').value = (span * tanA).toFixed(2);
  $('ed-pitch-pct').value = Math.round(tanA * 100);
}

// ============================================================================
// RENDER RESULTS, CUTTING, COMPARE, QUOTE, SAVED
// ============================================================================
function renderCompare(calcA) {
  const mode = state.cmpMode;
  const clone = JSON.parse(JSON.stringify(state));
  let labelB = '';
  if (MAT_INFO[mode]) {
    clone.matMode = mode;
    clone.litoStep = MAT_INFO[mode].lito;
    labelB = MAT_INFO[mode].label;
  } else if (mode === 'keo_thick') {
    clone.steelSpecs.keo = '50x100x1.8';
    clone.prices.keo = 480000;
    labelB = 'Kèo 50×100×1.8 ly';
  } else if (mode === 'keo_thin') {
    clone.steelSpecs.keo = '40x80x1.2';
    clone.prices.keo = 275000;
    labelB = 'Kèo 40×80×1.2 ly';
  }
  const calcB = calculateAll(clone);
  const diffCost = calcB.costs.grandTotal - calcA.costs.grandTotal;
  const diffKg = calcB.weights.totalKg - calcA.weights.totalKg;

  $('compare-table-wrap').innerHTML = `
    <table class="w-full text-xs">
      <thead class="bg-slate-900 text-white">
        <tr>
          <th class="text-left px-3 py-2">Tiêu chí</th>
          <th class="text-right px-2 py-2">Đang chọn (A)</th>
          <th class="text-right px-3 py-2">So sánh (B)</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 tabular-nums">
        <tr><td class="px-3 py-2 font-medium text-slate-600">Phương án</td><td class="text-right px-2 py-2 font-semibold">${calcA.mat.label}</td><td class="text-right px-3 py-2 font-semibold text-sky-800">${labelB}</td></tr>
        <tr><td class="px-3 py-2 text-slate-600">Số cây sắt (${state.barLen}m)</td><td class="text-right px-2 py-2">${fmtInt(calcA.totalBars)} cây</td><td class="text-right px-3 py-2">${fmtInt(calcB.totalBars)} cây</td></tr>
        <tr><td class="px-3 py-2 text-slate-600">Cân nặng khung sắt</td><td class="text-right px-2 py-2">${fmtInt(calcA.weights.totalKg)} kg</td><td class="text-right px-3 py-2">${fmtInt(calcB.weights.totalKg)} kg</td></tr>
        <tr><td class="px-3 py-2 text-slate-600">Tải tĩnh phần lợp</td><td class="text-right px-2 py-2">~${fmtNum(calcA.deadLoadKg / 1000, 1)} tấn</td><td class="text-right px-3 py-2">~${fmtNum(calcB.deadLoadKg / 1000, 1)} tấn</td></tr>
        <tr class="bg-slate-50 font-bold"><td class="px-3 py-2.5 text-slate-900">Tổng tiền tạm tính</td><td class="text-right px-2 py-2.5 text-slate-900">${fmtVnd(calcA.costs.grandTotal)}</td><td class="text-right px-3 py-2.5 text-sky-900">${fmtVnd(calcB.costs.grandTotal)}</td></tr>
      </tbody>
    </table>
    <div class="p-2.5 text-xs bg-sky-50 border-t border-sky-200 text-sky-950">
      Chênh lệch (B so với A): <strong>${diffCost >= 0 ? '+' : ''}${fmtVnd(diffCost)}</strong> · Cân nặng sắt: <strong>${diffKg >= 0 ? '+' : ''}${fmtInt(diffKg)} kg</strong>
    </div>
  `;
}

function renderResults(calc) {
  const isTile = calc.mat.isTile;
  $('hud-area').textContent = fmtNum(calc.model.area, 1) + ' m²';
  $('hud-bars').textContent = fmtInt(calc.totalBars) + ' cây';
  $('hud-weight').textContent = fmtInt(calc.weights.totalKg) + ' kg';
  $('hud-tile-pill').classList.toggle('hidden', !isTile);
  if (isTile) $('hud-tiles').textContent = fmtInt(calc.mainTiles) + ' v';

  // Custom bar count indicator
  const cCount = state.deletedMemberIds.length + Object.keys(state.memberGroupOverrides).length;
  $('custom-bars-info').classList.toggle('hidden', cCount === 0);
  $('custom-bars-text').textContent = `Đã chỉnh tay: xóa ${state.deletedMemberIds.length}, đổi cỡ ${Object.keys(state.memberGroupOverrides).length}`;

  // Warnings
  $('warnings-box').classList.toggle('hidden', calc.warnings.length === 0);
  if (calc.warnings.length > 0) {
    $('warnings-box').innerHTML = `<div class="font-bold text-amber-900">Cảnh báo kỹ thuật (${calc.warnings.length}):</div>` +
      calc.warnings.map((w) => `<div>• ${w}</div>`).join('');
  }

  $('cut-hl-banner').classList.toggle('hidden', !state.highlightCut);
  if (state.highlightCut) {
    const gl = state.highlightCut.group === 'keo' ? 'Kèo/Sống' : (state.highlightCut.group === 'cauphong' ? 'Cầu phong' : 'Li tô/Mè');
    $('cut-hl-text').textContent = `Đang soi ${gl} — Cây #${state.highlightCut.barIndex + 1}`;
  }

  $('res-totalBars').textContent = fmtInt(calc.totalBars) + ' cây';
  $('res-eff').textContent = 'Hiệu suất ' + fmtNum(calc.overallEff, 1) + '%';
  $('res-totalKg').textContent = fmtInt(calc.weights.totalKg) + ' kg';
  $('res-totalMeters').textContent = fmtNum(calc.totalMeters, 1) + ' m dài';
  $('res-area').textContent = fmtNum(calc.model.area, 1) + ' m²';
  $('res-welds').textContent = fmtInt(calc.totalWelds) + ' mối nối';

  $('res-tile-card').classList.toggle('hidden', !isTile);
  if (isTile) {
    $('res-tile-load').textContent = 'Tải ngói ~' + calc.mat.loadKg + ' kg/m²';
    $('res-tile-main').textContent = fmtInt(calc.mainTiles) + ' v';
    $('res-tile-ridge').textContent = fmtInt(calc.ridgeTiles) + ' v';
    $('res-tile-end').textContent = fmtInt(calc.endTiles) + ' v';
  }

  const rows = [
    { name: 'Kèo / Sống mái', spec: state.steelSpecs.keo, data: calc.cuts.keo, kg: calc.weights.keo, dot: 'bg-amber-600' },
    { name: 'Cầu phong', spec: state.steelSpecs.cauphong, data: calc.cuts.cauphong, kg: calc.weights.cauphong, dot: 'bg-sky-600' },
    { name: 'Li tô / Mè', spec: state.steelSpecs.lito, data: calc.cuts.lito, kg: calc.weights.lito, dot: 'bg-sky-400' }
  ];
  $('res-steel-tbody').innerHTML = rows.map((r) => `
    <tr>
      <td class="px-2.5 py-2"><div class="font-medium text-slate-800 flex items-center gap-1.5"><span class="w-2 h-2 rounded-full ${r.dot}"></span>${r.name}</div><div class="text-[10px] text-slate-400 pl-3.5">${r.spec} · ${r.data.pieceCount} đoạn</div></td>
      <td class="text-right px-2 py-2 font-bold text-slate-900">${fmtInt(r.data.barCount)}</td>
      <td class="text-right px-2 py-2 text-slate-700">${fmtNum(r.kg, 1)}</td>
      <td class="text-right px-2.5 py-2 ${r.data.weldCount > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}">${r.data.weldCount}</td>
    </tr>
  `).join('');

  $('res-sheet-cut-card').classList.toggle('hidden', isTile);
  if (!isTile) {
    $('res-sheet-cut-list').innerHTML = calc.model.sheetList.map((it) => `
      <div class="flex items-center justify-between px-3 py-1.5">
        <span class="font-medium text-slate-800 tabular-nums">${fmtInt(it.qty)} tấm × dài ${it.len.toFixed(2)} m</span>
        <span class="text-slate-500 tabular-nums">${fmtNum(it.qty * it.len * state.sheetWidth, 1)} m²</span>
      </div>
    `).join('') || '<div class="px-3 py-2 text-slate-400">Chưa có tấm tôn</div>';
  }

  const acc = isTile ? [
    ['Loại ngói', `${calc.mat.label} (${calc.mat.tilesPerM2}v/m²)`],
    ['Ngói chính', `${fmtInt(calc.mainTiles)} viên`],
    ['Nóc + sống + rìa', `${fmtNum(calc.trimUpNoc + calc.gableEdgeLen, 1)} m (~${fmtInt(calc.ridgeTiles)}v)`],
    ['Máng xối âm', `${fmtNum(calc.valleyLen, 1)} m`],
    ['Vít bắn ngói', `${fmtInt(calc.screwCount)} con`]
  ] : [
    ['Diện tích tôn (gồm chồng mí)', `${fmtNum(calc.sheetArea, 1)} m²`],
    ['Úp nóc + Sống mái', `${fmtNum(calc.trimUpNoc, 1)} m`],
    ['Máng xối âm', `${fmtNum(calc.valleyLen, 1)} m`],
    ['Vít bắn tôn', `${fmtInt(calc.screwCount)} con`]
  ];
  $('res-accessories').innerHTML = acc.map(([k, v]) => `<div class="flex items-center justify-between px-3 py-2"><span class="text-slate-600">${k}</span><span class="font-semibold text-slate-900 tabular-nums">${v}</span></div>`).join('');

  // Cut plan tab
  const grp = state.cutGroup, cd = calc.cuts[grp];
  $('cut-summary').innerHTML = `
    <div><div class="text-[10px] text-slate-500">Số cây</div><div class="text-sm font-bold text-slate-900 tabular-nums">${fmtInt(cd.barCount)}</div></div>
    <div><div class="text-[10px] text-slate-500">Dư vụn</div><div class="text-sm font-bold text-amber-700 tabular-nums">${fmtNum(cd.wasteMeters, 1)}m</div></div>
    <div><div class="text-[10px] text-slate-500">Hiệu suất</div><div class="text-sm font-bold text-emerald-700 tabular-nums">${fmtNum(cd.efficiency, 1)}%</div></div>
    <div><div class="text-[10px] text-slate-500">Mối nối</div><div class="text-sm font-bold text-rose-700 tabular-nums">${fmtInt(cd.weldCount)}</div></div>
  `;
  const maxShow = 28;
  let cutHtml = cd.bars.slice(0, maxShow).map((bar, idx) => {
    const isHL = state.highlightCut && state.highlightCut.group === grp && state.highlightCut.barIndex === idx;
    const segs = bar.cuts.map((c) => {
      const cls = isHL ? 'bg-rose-600' : (c.spliced ? 'bg-amber-600' : 'bg-sky-600');
      return `<div class="h-7 ${cls} text-white text-[9px] font-semibold flex items-center justify-center border-r border-white/60 overflow-hidden whitespace-nowrap tabular-nums" style="width:${Math.max(4, (c.len / state.barLen) * 100)}%">${c.code} (${c.len.toFixed(2)})</div>`;
    }).join('');
    const rem = Math.max(0, state.barLen - bar.used);
    const remHtml = (rem / state.barLen) * 100 > 1.5 ? `<div class="h-7 bg-slate-200 text-slate-600 text-[9px] flex items-center justify-center overflow-hidden tabular-nums" style="width:${(rem / state.barLen) * 100}%">${rem.toFixed(2)}</div>` : '';
    return `<button type="button" data-idx="${idx}" class="cut-bar-btn w-full text-left bg-white border ${isHL ? 'border-rose-500 ring-2 ring-rose-200' : 'border-slate-200'} rounded-lg p-2">
      <div class="flex justify-between text-[11px] mb-1">
        <span class="font-semibold ${isHL ? 'text-rose-700' : 'text-slate-800'}">Cây #${idx + 1} (${state.barLen}m) ${isHL ? '· Đang soi 3D' : ''}</span>
        <span class="text-slate-500 tabular-nums">Dùng ${bar.used.toFixed(2)}m · Dư ${rem.toFixed(2)}m</span>
      </div>
      <div class="flex w-full rounded overflow-hidden border border-slate-300 bg-slate-100">${segs}${remHtml}</div>
    </button>`;
  }).join('');
  if (cd.bars.length > maxShow) cutHtml += `<div class="text-center text-[11px] text-slate-500 py-1">... và ${cd.bars.length - maxShow} cây khác (xuất CSV/bản vẽ để xem đủ).</div>`;
  $('cut-bars-list').innerHTML = cutHtml || '<div class="text-xs text-slate-500 text-center py-4">Không có đoạn cắt</div>';
  document.querySelectorAll('.cut-bar-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.idx, 10);
      state.highlightCut = (state.highlightCut && state.highlightCut.group === grp && state.highlightCut.barIndex === idx)
        ? null : { group: grp, barIndex: idx };
      if (viewer) viewer.update(state, latestCalc);
      renderResults(latestCalc);
    });
  });

  renderCompare(calc);

  // Quote
  $('wrap-price-sheet').classList.toggle('hidden', isTile);
  $('wrap-price-tile').classList.toggle('hidden', !isTile);
  $('wrap-price-tile-ridge').classList.toggle('hidden', !isTile);
  $('pr-shop-name').textContent = state.shopName || 'Báo giá vật tư mái';
  $('pr-meta').textContent = `SĐT: ${state.shopPhone || '---'} · Khách: ${state.custName || '---'} · DT: ${fmtNum(calc.model.area, 1)} m² · ${calc.mat.label}`;
  $('quote-grand-total').textContent = fmtVnd(calc.costs.grandTotal);
  const qLines = [
    [`Kèo/Sống ${state.steelSpecs.keo} (${fmtInt(calc.cuts.keo.barCount)} cây · ${fmtNum(calc.weights.keo, 0)}kg)`, calc.costs.costKeo],
    [`Cầu phong ${state.steelSpecs.cauphong} (${fmtInt(calc.cuts.cauphong.barCount)} cây · ${fmtNum(calc.weights.cauphong, 0)}kg)`, calc.costs.costCp],
    [`Li tô/Mè ${state.steelSpecs.lito} (${fmtInt(calc.cuts.lito.barCount)} cây · ${fmtNum(calc.weights.lito, 0)}kg)`, calc.costs.costLito],
    isTile ? [`Ngói chính (${fmtInt(calc.mainTiles)} viên)`, calc.costs.costCover] : [`Tôn lợp (${fmtNum(calc.sheetArea, 0)} m²)`, calc.costs.costCover],
    ...(isTile ? [[`Ngói nóc/rìa/cuối (${fmtInt(calc.ridgeTiles + calc.endTiles)} viên)`, calc.costs.costRidge]] : []),
    [isTile ? `Máng xối âm (${fmtNum(calc.valleyLen, 0)} m)` : `Úp nóc & máng xối (${fmtNum(calc.trimUpNoc + calc.valleyLen, 0)} m)`, calc.costs.costTrim],
    [`Vít bắn mái (${fmtInt(calc.screwCount)} con)`, calc.costs.costScrew],
    ...(calc.costs.costLabor > 0 ? [[`Tiền công lắp dựng (${fmtNum(calc.model.area, 0)} m²)`, calc.costs.costLabor]] : [])
  ];
  $('quote-lines').innerHTML = qLines.map(([l, a]) => `<div class="flex items-center justify-between px-3 py-2"><span class="text-slate-700">${l}</span><span class="font-semibold text-slate-900 tabular-nums">${fmtVnd(a)}</span></div>`).join('');
}

function renderSavedList() {
  if (!savedProjects.length) {
    $('saved-list').innerHTML = '<div class="text-xs text-slate-400 text-center py-3 border border-dashed border-slate-200 rounded-lg">Chưa có hồ sơ nào được lưu.</div>';
    return;
  }
  $('saved-list').innerHTML = savedProjects.map((p, i) => `
    <div class="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-2">
      <div class="min-w-0"><div class="text-xs font-semibold text-slate-800 truncate">${p.name}</div><div class="text-[10px] text-slate-500">${p.blocks.length} khối · ${p.area || 0} m² · ${p.date || ''}</div></div>
      <div class="flex gap-1 shrink-0">
        <button type="button" data-load="${i}" class="text-[10px] font-semibold px-2.5 py-1 rounded bg-sky-600 text-white">Mở</button>
        <button type="button" data-rm="${i}" class="text-[10px] px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200">Xóa</button>
      </div>
    </div>
  `).join('');
  document.querySelectorAll('[data-load]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = savedProjects[parseInt(btn.dataset.load, 10)]; if (!p) return;
      pushUndo();
      state.blocks = JSON.parse(JSON.stringify(p.blocks));
      state.selectedId = state.blocks[0].id;
      if (p.matMode) state.matMode = p.matMode;
      state.deletedMemberIds = p.deletedMemberIds || [];
      state.memberGroupOverrides = p.memberGroupOverrides || {};
      syncEditorFromSelected(); updateAll(); showToast('Đã mở "' + p.name + '"');
    });
  });
  document.querySelectorAll('[data-rm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      savedProjects.splice(parseInt(btn.dataset.rm, 10), 1);
      persistMeta(); renderSavedList();
    });
  });
}

function exportCsv() {
  if (!latestCalc) return;
  const c = latestCalc;
  const rows = [
    ['Hạng mục', 'Quy cách / Mã', 'Số lượng / Chiều dài (m)', 'Ghi chú'],
    ['Diện tích mái', c.mat.label, c.model.area.toFixed(1), 'm2 thực'],
    ['Tổng sắt xuất kho', `Cây ${state.barLen}m`, c.totalBars, `~${c.weights.totalKg.toFixed(1)} kg | ${c.totalWelds} mối nối`]
  ];
  ['keo', 'cauphong', 'lito'].forEach((grp) => {
    const cd = c.cuts[grp];
    const gLabel = grp === 'keo' ? 'Kèo/Sống' : (grp === 'cauphong' ? 'Cầu phong' : 'Li tô/Mè');
    rows.push(['', '', '', '']);
    rows.push([`--- SƠ ĐỒ CẮT ${gLabel} ---`, state.steelSpecs[grp], `${cd.barCount} cây`, `Dư ${cd.wasteMeters.toFixed(1)}m`]);
    cd.bars.forEach((bar, i) => {
      const detail = bar.cuts.map((x) => `${x.code}:${x.len.toFixed(2)}m${x.spliced ? '[N]' : ''}`).join(' + ');
      rows.push([`Cây #${i + 1}`, state.steelSpecs[grp], bar.used.toFixed(2), detail]);
    });
  });
  if (!c.mat.isTile && c.model.sheetList.length) {
    rows.push(['', '', '', '']);
    rows.push(['--- LỆNH CÁN TÔN ---', `Khổ ${state.sheetWidth}m`, '', '']);
    c.model.sheetList.forEach((s) => rows.push([`Tấm dài ${s.len.toFixed(2)}m`, `Khổ ${state.sheetWidth}m`, s.qty, 'tấm']));
  }
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'phieu_cat_sat_va_vat_tu.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Đã tải file CSV (mở bằng Excel)');
}

function copyQuoteText() {
  if (!latestCalc) return;
  const c = latestCalc;
  const lines = [
    `${state.shopName || 'BÁO GIÁ VẬT TƯ MÁI'}${state.shopPhone ? ' | SĐT: ' + state.shopPhone : ''}`,
    state.custName ? `Khách hàng: ${state.custName}` : '',
    `Vật liệu: ${c.mat.label} | ${state.blocks.length} khối mái | DT: ${fmtNum(c.model.area, 1)} m²`,
    `---`,
    `- Kèo/Sống ${state.steelSpecs.keo}: ${c.cuts.keo.barCount} cây (${fmtNum(c.weights.keo, 0)}kg) = ${fmtVnd(c.costs.costKeo)}`,
    `- Cầu phong ${state.steelSpecs.cauphong}: ${c.cuts.cauphong.barCount} cây (${fmtNum(c.weights.cauphong, 0)}kg) = ${fmtVnd(c.costs.costCp)}`,
    `- Li tô/Mè ${state.steelSpecs.lito}: ${c.cuts.lito.barCount} cây (${fmtNum(c.weights.lito, 0)}kg) = ${fmtVnd(c.costs.costLito)}`,
    `  (Tổng sắt: ${c.totalBars} cây ${state.barLen}m ≈ ${fmtNum(c.weights.totalKg, 1)} kg | ${c.totalWelds} mối nối)`
  ];
  if (c.mat.isTile) {
    lines.push(`- Ngói chính: ${fmtInt(c.mainTiles)} viên = ${fmtVnd(c.costs.costCover)}`);
    lines.push(`- Ngói nóc/rìa/cuối: ${fmtInt(c.ridgeTiles + c.endTiles)} viên = ${fmtVnd(c.costs.costRidge)}`);
    lines.push(`- Máng xối âm: ${fmtNum(c.valleyLen, 1)} m = ${fmtVnd(c.costs.costTrim)}`);
  } else {
    lines.push(`- Tôn lợp: ${fmtNum(c.sheetArea, 0)} m² = ${fmtVnd(c.costs.costCover)}`);
    lines.push(`- Úp nóc & máng xối: ${fmtNum(c.trimUpNoc + c.valleyLen, 1)} m = ${fmtVnd(c.costs.costTrim)}`);
  }
  lines.push(`- Vít bắn mái: ~${fmtInt(c.screwCount)} con = ${fmtVnd(c.costs.costScrew)}`);
  if (c.costs.costLabor > 0) lines.push(`- Tiền công lắp dựng: ${fmtVnd(c.costs.costLabor)}`);
  lines.push(`---`, `TỔNG TẠM TÍNH: ${fmtVnd(c.costs.grandTotal)}`);
  const text = lines.filter(Boolean).join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Đã sao chép báo giá')).catch(() => fallbackCopy(text));
  } else fallbackCopy(text);
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); showToast('Đã sao chép báo giá'); } catch (_) {}
  document.body.removeChild(ta);
}

function updateAll() {
  latestCalc = calculateAll(state);
  renderMiniPlanAndList();
  if (viewer) viewer.update(state, latestCalc);
  renderResults(latestCalc);
}

function populateSpecSelects() {
  ['keo', 'cauphong', 'lito'].forEach((grp) => {
    const el = $(grp === 'cauphong' ? 'spec-cp' : 'spec-' + grp);
    el.innerHTML = STEEL_SPECS[grp].map((s) => `<option value="${s.id}">${s.label}</option>`).join('');
    el.value = state.steelSpecs[grp];
    el.addEventListener('change', (e) => { state.steelSpecs[grp] = e.target.value; updateAll(); });
  });
}

function init() {
  viewer = new RoofViewer3D($('viewport-wrap'), $('webgl-fallback'), {
    onPickBlock: (blockId) => {
      state.selectedId = blockId;
      hideMemberPopup();
      renderMiniPlanAndList();
      syncEditorFromSelected();
      if (latestCalc) viewer.update(state, latestCalc);
    },
    onPickMember: (member) => showMemberPopup(member)
  });

  populateSpecSelects();
  renderSavedList();
  syncUndoBtns();

  // Member popup actions
  $('mp-close').addEventListener('click', hideMemberPopup);
  $('mp-delete').addEventListener('click', () => {
    if (!state.selectedMemberId) return;
    pushUndo();
    state.deletedMemberIds.push(state.selectedMemberId);
    hideMemberPopup();
    updateAll();
    showToast('Đã xóa 1 thanh sắt khỏi mô hình');
  });
  $('mp-group').addEventListener('change', (e) => {
    if (!state.selectedMemberId) return;
    pushUndo();
    state.memberGroupOverrides[state.selectedMemberId] = e.target.value;
    updateAll();
    showToast('Đã đổi cỡ hộp riêng cho thanh đang chọn');
  });
  $('btn-reset-custom-bars').addEventListener('click', () => {
    pushUndo();
    state.deletedMemberIds = [];
    state.memberGroupOverrides = {};
    hideMemberPopup();
    updateAll();
    showToast('Đã khôi phục toàn bộ khung sắt gốc');
  });

  // 2D SVG drag
  const svg = $('mini-plan');
  window.addEventListener('pointermove', (e) => {
    if (!svgDrag) return;
    const b = state.blocks.find((x) => x.id === svgDrag.id);
    if (!b) return;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse());
    const nx = Math.max(-12, Math.min(12, Math.round((svgP.x - svgDrag.offX) * 4) / 4));
    const nz = Math.max(-10, Math.min(12, Math.round((svgP.y - svgDrag.offZ) * 4) / 4));
    if (nx !== b.x || nz !== b.z) { b.x = nx; b.z = nz; svgDrag.moved = true; syncEditorFromSelected(); updateAll(); }
  });
  window.addEventListener('pointerup', () => {
    if (svgDrag) { if (!svgDrag.moved) undoStack.pop(); syncUndoBtns(); svgDrag = null; }
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b.dataset.tab === t;
        b.classList.toggle('border-sky-600', active); b.classList.toggle('text-sky-700', active);
        b.classList.toggle('bg-white', active); b.classList.toggle('font-semibold', active);
        b.classList.toggle('border-transparent', !active); b.classList.toggle('text-slate-600', !active);
      });
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== 'tab-' + t));
    });
  });

  // Header actions
  $('btn-perf').addEventListener('click', () => {
    state.lowPerf = !state.lowPerf;
    viewer.setLowPerf(state.lowPerf);
    $('btn-perf').textContent = state.lowPerf ? 'Đồ họa: Mượt' : 'Đồ họa: Đẹp';
    showToast(state.lowPerf ? 'Đã tắt bóng đổ để chạy mượt trên TV Box' : 'Đã bật đồ họa chất lượng cao');
  });
  $('btn-undo').addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(snapshotBlocks());
    restoreSnapshot(undoStack.pop());
    syncUndoBtns(); syncEditorFromSelected(); updateAll();
  });
  $('btn-redo').addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(snapshotBlocks());
    restoreSnapshot(redoStack.pop());
    syncUndoBtns(); syncEditorFromSelected(); updateAll();
  });
  $('btn-toggle-full').addEventListener('click', () => {
    const isFull = document.body.classList.toggle('fullscreen-3d');
    $('btn-toggle-full').textContent = isFull ? 'Hiện bảng' : 'Toàn 3D';
    setTimeout(() => viewer.resize(), 60);
  });
  $('btn-clear-hl').addEventListener('click', () => { state.highlightCut = null; viewer.update(state, latestCalc); renderResults(latestCalc); });

  // Presets & Add/Dup/Del blocks
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndo();
      state.preset = btn.dataset.preset;
      state.blocks = PRESETS[state.preset]();
      state.selectedId = state.blocks[0].id;
      state.deletedMemberIds = []; state.memberGroupOverrides = {}; state.highlightCut = null;
      document.querySelectorAll('.preset-btn').forEach((b) => {
        const active = b.dataset.preset === state.preset;
        b.classList.toggle('border-sky-500', active); b.classList.toggle('bg-sky-50', active); b.classList.toggle('text-sky-900', active);
        b.classList.toggle('border-slate-200', !active); b.classList.toggle('bg-white', !active); b.classList.toggle('text-slate-700', !active);
      });
      syncEditorFromSelected(); updateAll();
    });
  });

  document.querySelectorAll('.add-blk-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndo();
      const k = btn.dataset.add, idx = state.blocks.length + 1;
      const nb = k === 'dormer' ? mkBlk('Chuồng cu #' + idx, 'dormer', 'z', 1.6, 1.5, 0, 2.0, 32, 0.15, 4.5, false, false, false, 1.6, 1.0)
        : (k === 'slope1' ? mkBlk('Mái 1 dốc #' + idx, 'slope1', 'x', 5.0, 3.0, 0, 5.2, 12, 0.5, 3.1, false, true, false, 2.4, 1.2)
          : mkBlk((k === 'hip' ? 'Khối 4 dốc #' : 'Khối 2 dốc #') + idx, k, 'z', 4.5, 4.2, -3.5, 5.0, k === 'hip' ? 28 : 38, 0.8, 3.5, true, false, k === 'hip', 2.2, 1.2));
      state.blocks.push(nb); state.selectedId = nb.id;
      syncEditorFromSelected(); updateAll(); showToast('Đã thêm "' + nb.name + '"');
    });
  });
  $('btn-dup-blk').addEventListener('click', () => {
    const b = getSelectedBlock(); if (!b) return;
    pushUndo();
    const copy = mkBlk(b.name + ' (sao)', b.kind, b.axis, b.L, b.W, Math.min(11, b.x + 2.5), b.z, b.pitch, b.ov, b.baseY, b.hasWall, b.hasPillars, b.hasFinial, b.keoStep, b.cpStep);
    state.blocks.push(copy); state.selectedId = copy.id; syncEditorFromSelected(); updateAll();
  });
  $('btn-del-blk').addEventListener('click', () => {
    if (state.blocks.length <= 1) return showToast('Cần giữ ít nhất 1 khối mái');
    pushUndo();
    state.blocks = state.blocks.filter((b) => b.id !== state.selectedId);
    state.selectedId = state.blocks[0].id; syncEditorFromSelected(); updateAll();
  });

  // Block Editor bindings
  $('ed-name').addEventListener('input', (e) => { const b = getSelectedBlock(); if (b) { b.name = e.target.value; renderMiniPlanAndList(); } });
  $('ed-kind').addEventListener('change', (e) => { const b = getSelectedBlock(); if (b) { pushUndo(); b.kind = e.target.value; syncEditorFromSelected(); updateAll(); } });
  $('ed-axis').addEventListener('change', (e) => { const b = getSelectedBlock(); if (b) { pushUndo(); b.axis = e.target.value; syncEditorFromSelected(); updateAll(); } });
  const bindEd = (id, key, valId, suf, dec = 1) => {
    $(id).addEventListener('input', (e) => {
      const b = getSelectedBlock(); if (!b) return;
      b[key] = parseFloat(e.target.value); $(valId).textContent = b[key].toFixed(dec) + suf;
      syncEditorFromSelected(); updateAll();
    });
  };
  bindEd('ed-L', 'L', 'ed-val-L', ' m', 1); bindEd('ed-W', 'W', 'ed-val-W', ' m', 1);
  bindEd('ed-x', 'x', 'ed-val-x', ' m', 2); bindEd('ed-z', 'z', 'ed-val-z', ' m', 2);
  bindEd('ed-ov', 'ov', 'ed-val-ov', ' m', 1); bindEd('ed-baseY', 'baseY', 'ed-val-baseY', ' m', 1);
  $('ed-keoStep').addEventListener('input', (e) => { const b = getSelectedBlock(); const v = parseFloat(e.target.value); if (b && v >= 0.8) { b.keoStep = v; updateAll(); } });
  $('ed-cpStep').addEventListener('input', (e) => { const b = getSelectedBlock(); const v = parseFloat(e.target.value); if (b && v >= 0.6) { b.cpStep = v; updateAll(); } });
  $('ed-wall').addEventListener('change', (e) => { const b = getSelectedBlock(); if (b) { b.hasWall = e.target.checked; updateAll(); } });
  $('ed-pillars').addEventListener('change', (e) => { const b = getSelectedBlock(); if (b) { b.hasPillars = e.target.checked; updateAll(); } });
  $('ed-finial').addEventListener('change', (e) => { const b = getSelectedBlock(); if (b) { b.hasFinial = e.target.checked; updateAll(); } });

  // 2-way pitch converter (Approved #1)
  $('ed-pitch-deg').addEventListener('input', (e) => {
    const b = getSelectedBlock(); const v = parseFloat(e.target.value);
    if (b && v >= 5 && v <= 60) { b.pitch = v; syncEditorFromSelected(); updateAll(); }
  });
  $('ed-pitch-rise').addEventListener('input', (e) => {
    const b = getSelectedBlock(); const rise = parseFloat(e.target.value);
    if (b && rise >= 0.1) {
      const span = b.kind === 'slope1' ? (b.W + b.ov * 2) : (((b.axis === 'x' ? b.W : b.L) + b.ov * 2) / 2);
      b.pitch = Math.max(5, Math.min(60, Math.round((Math.atan(rise / span) * 180) / Math.PI)));
      $('ed-pitch-deg').value = b.pitch;
      $('ed-pitch-pct').value = Math.round(Math.tan((b.pitch * Math.PI) / 180) * 100);
      updateAll();
    }
  });
  $('ed-pitch-pct').addEventListener('input', (e) => {
    const b = getSelectedBlock(); const pct = parseFloat(e.target.value);
    if (b && pct >= 8 && pct <= 170) {
      b.pitch = Math.max(5, Math.min(60, Math.round((Math.atan(pct / 100) * 180) / Math.PI)));
      $('ed-pitch-deg').value = b.pitch;
      const span = b.kind === 'slope1' ? (b.W + b.ov * 2) : (((b.axis === 'x' ? b.W : b.L) + b.ov * 2) / 2);
      $('ed-pitch-rise').value = (span * (pct / 100)).toFixed(2);
      updateAll();
    }
  });

  // Frame systems, materials & weld mode
  $('sel-frame-sys').addEventListener('change', (e) => { state.frameSystem = e.target.value; state.highlightCut = null; updateAll(); });
  $('sel-web-style').addEventListener('change', (e) => { state.webStyle = e.target.value; state.highlightCut = null; updateAll(); });
  $('sel-weld-mode').addEventListener('change', (e) => { state.weldMode = e.target.value; state.highlightCut = null; updateAll(); });
  $('inp-min-weld').addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (v >= 0.3 && v <= 3) { state.minWeldLen = v; updateAll(); } });

  document.querySelectorAll('.mat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.matMode = btn.dataset.mat;
      state.litoStep = MAT_INFO[state.matMode].lito;
      $('inp-litoStep').value = state.litoStep;
      document.querySelectorAll('.mat-btn').forEach((b) => {
        const active = b.dataset.mat === state.matMode;
        b.classList.toggle('border-sky-500', active); b.classList.toggle('bg-sky-50', active); b.classList.toggle('text-sky-900', active);
        b.classList.toggle('border-slate-200', !active); b.classList.toggle('bg-white', !active); b.classList.toggle('text-slate-700', !active);
      });
      updateAll();
    });
  });

  document.querySelectorAll('.color-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.color = btn.dataset.color;
      document.querySelectorAll('.color-btn').forEach((b) => {
        const active = b.dataset.color === state.color;
        b.classList.toggle('ring-2', active); b.classList.toggle('ring-offset-1', active); b.classList.toggle('ring-sky-500', active);
        b.classList.toggle('ring-1', !active); b.classList.toggle('ring-slate-300', !active);
      });
      if (latestCalc) viewer.update(state, latestCalc);
    });
  });

  $('inp-litoStep').addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (v >= 0.22 && v <= 1.5) { state.litoStep = v; updateAll(); } });
  $('inp-waste').addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (!isNaN(v) && v >= 0 && v <= 25) { state.wastePct = v; updateAll(); } });
  $('sel-barlen').addEventListener('change', (e) => { state.barLen = parseInt(e.target.value, 10) || 6; updateAll(); });
  $('sel-sheet-width').addEventListener('change', (e) => { state.sheetWidth = parseFloat(e.target.value) || 1.07; updateAll(); });
  $('sel-cut-group').addEventListener('change', (e) => { state.cutGroup = e.target.value; state.highlightCut = null; viewer.update(state, latestCalc); renderResults(latestCalc); });
  $('sel-cmp-mode').addEventListener('change', (e) => { state.cmpMode = e.target.value; if (latestCalc) renderCompare(latestCalc); });

  // Layer toggles & Camera
  ['sheet', 'xray', 'keo', 'lito', 'walls', 'dim'].forEach((k) => {
    const map = { sheet: 'showSheet', xray: 'xray', keo: 'showKeo', lito: 'showLito', walls: 'showWalls', dim: 'showDim' };
    $('tog-' + k).addEventListener('change', (e) => { state[map[k]] = e.target.checked; viewer.update(state, latestCalc); });
  });
  $('tog-edit-bar').addEventListener('change', (e) => {
    state.memberEditMode = e.target.checked;
    if (e.target.checked) showToast('Bấm thẳng vào 1 thanh sắt trên 3D để xóa hoặc đổi cỡ');
    viewer.update(state, latestCalc);
  });

  document.querySelectorAll('.cam-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewer.setCameraPreset(btn.dataset.cam);
      document.querySelectorAll('.cam-btn').forEach((b) => {
        const active = b.dataset.cam === btn.dataset.cam;
        b.classList.toggle('bg-slate-900', active); b.classList.toggle('text-white', active); b.classList.toggle('text-slate-700', !active);
      });
    });
  });

  // Exports (Blueprints PNG + Snapshot + CSV)
  const dlSnap = () => {
    const url = viewer.snapshotDataUrl();
    if (!url) return showToast('Trình duyệt không hỗ trợ chụp 3D');
    const a = document.createElement('a'); a.download = '4_phoi_canh_3d.png'; a.href = url; a.click();
    showToast('Đã tải ảnh phối cảnh 3D');
  };
  $('btn-snapshot').addEventListener('click', dlSnap);
  $('btn-dl-snap').addEventListener('click', dlSnap);
  $('btn-dl-plan').addEventListener('click', () => { if (latestCalc) { exportPlanBlueprint(state, latestCalc); showToast('Đã tải bản vẽ 1: Mặt bằng mái'); } });
  $('btn-dl-truss').addEventListener('click', () => { if (latestCalc) { exportTrussBlueprint(state, latestCalc); showToast('Đã tải bản vẽ 2: Vì kèo mẫu'); } });
  $('btn-dl-cut').addEventListener('click', () => { if (latestCalc) { exportCutListBlueprint(state, latestCalc, state.cutGroup); showToast('Đã tải bản vẽ 3: Sơ đồ cắt'); } });
  $('btn-dl-csv').addEventListener('click', exportCsv);

  // Save projects
  $('btn-save-proj-tab').addEventListener('click', () => {
    const name = ($('inp-proj-name').value || state.custName || '').trim() || ('Công trình ' + new Date().toLocaleDateString('vi-VN'));
    savedProjects.unshift({
      name, blocks: JSON.parse(JSON.stringify(state.blocks)), matMode: state.matMode,
      deletedMemberIds: [...state.deletedMemberIds], memberGroupOverrides: Object.assign({}, state.memberGroupOverrides),
      area: latestCalc ? latestCalc.model.area.toFixed(1) : '0', date: new Date().toLocaleDateString('vi-VN')
    });
    persistMeta(); renderSavedList(); $('inp-proj-name').value = ''; showToast('Đã lưu "' + name + '"');
  });

  // Shop & Prices
  $('shop-name').value = state.shopName; $('shop-phone').value = state.shopPhone;
  $('shop-name').addEventListener('input', (e) => { state.shopName = e.target.value; persistMeta(); if (latestCalc) renderResults(latestCalc); });
  $('shop-phone').addEventListener('input', (e) => { state.shopPhone = e.target.value; persistMeta(); if (latestCalc) renderResults(latestCalc); });
  $('cust-name').addEventListener('input', (e) => { state.custName = e.target.value; if (latestCalc) renderResults(latestCalc); });
  const bindP = (id, k) => {
    const el = $(id); el.value = state.prices[k];
    el.addEventListener('input', () => { state.prices[k] = Math.max(0, parseInt(el.value, 10) || 0); persistMeta(); updateAll(); });
  };
  bindP('price-keo', 'keo'); bindP('price-cp', 'cp'); bindP('price-lito', 'lito');
  bindP('price-sheet', 'sheet'); bindP('price-tile', 'tile'); bindP('price-tile-ridge', 'tileRidge');
  bindP('price-trim', 'trim'); bindP('price-screw', 'screw'); bindP('price-labor', 'labor');

  $('btn-copy-quote').addEventListener('click', copyQuoteText);
  $('btn-copy-quote-2').addEventListener('click', copyQuoteText);
  $('btn-print-quote').addEventListener('click', () => window.print());

  // PWA Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  syncEditorFromSelected();
  updateAll();
}

window.addEventListener('DOMContentLoaded', init);
