// ============================================================================
// geometry.js — Sinh mô hình khung sắt 3D, mã thanh lắp ghép & lệnh cán tôn
// Hỗ trợ hệ 2 lớp / 3 lớp / áp mái bê tông, kiểu bụng kèo & tùy biến xóa/đổi cỡ
// ============================================================================

export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function triArea(a, b, c) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

export function buildFullModel(s) {
  const members = []; // { id, code, label, group, a, b, r, len, blockId }
  const faces = [];   // { tri:[p0,p1,p2], blockId }
  const walls = [];
  const pillars = [];
  const finials = [];
  const sheetOrders = [];
  const trussMeta = []; // Lưu thông số vì kèo chuẩn để vẽ bản vẽ 2D

  const deletedIds = new Set(s.deletedMemberIds || []);
  const overrides = s.memberGroupOverrides || {};

  let ridgeMeters = 0, hipMeters = 0, gableEdgeMeters = 0, valleyMeters = 0, ridgeEndCount = 0;
  let maxHeight = 0;
  let keoIdx = 0, smIdx = 0, cpIdx = 0, litoIdx = 0;

  const isConcrete = s.frameSystem === 'concrete';
  const useCầuPhong = s.frameSystem !== '2layer';
  const webStyle = s.webStyle || 'w';

  const addMember = (defaultGroup, a, b, r, blockId, code, label) => {
    const len = dist3(a, b);
    if (len < 0.08) return;
    // Deterministic ID so deleting/overriding a bar stays consistent when tweaking params!
    const id = `${blockId}_${code}`;
    if (deletedIds.has(id)) return;
    const group = overrides[id] || defaultGroup;
    members.push({ id, code, label, group, a, b, r, len, blockId, overridden: !!overrides[id] });
  };

  const addTri = (p0, p1, p2, blockId) => faces.push({ tri: [p0, p1, p2], blockId });
  const addQuad = (p0, p1, p2, p3, blockId) => { addTri(p0, p1, p2, blockId); addTri(p0, p2, p3, blockId); };

  const sheetW = Math.max(0.8, s.sheetWidth || 1.07);
  const recordSheetSlope = (runWidth, slopeLen) => {
    const count = Math.ceil(runWidth / sheetW);
    if (count > 0 && slopeLen > 0.2) {
      sheetOrders.push({ len: Math.round(slopeLen * 20) / 20, qty: count });
    }
  };

  // Vẽ bụng kèo theo tùy chọn thợ
  function addTruss(pt, u, halfSpan, y0, y1, h, blkId, tag) {
    if (isConcrete) return;
    const top = pt(u, 0, y1);
    const pF = pt(u, halfSpan, y0);
    const pB = pt(u, -halfSpan, y0);
    const mid = pt(u, 0, y0);
    addMember('keo', pF, top, 0.042, blkId, `${tag}-T1`, `Kèo trên ${tag}`);
    addMember('keo', pB, top, 0.042, blkId, `${tag}-T2`, `Kèo trên ${tag}`);
    addMember('keo', pF, pB, 0.036, blkId, `${tag}-D`, `Cánh hạ ${tag}`);
    if (webStyle !== 'empty') {
      addMember('keo', mid, top, 0.03, blkId, `${tag}-C`, `Chống đứng ${tag}`);
    }
    if (webStyle === 'w' && halfSpan > 2.2) {
      const fB = pt(u, halfSpan * 0.5, y0), fT = pt(u, halfSpan * 0.5, y0 + h * 0.5);
      const bB = pt(u, -halfSpan * 0.5, y0), bT = pt(u, -halfSpan * 0.5, y0 + h * 0.5);
      addMember('keo', fB, fT, 0.025, blkId, `${tag}-B1`, `Bụng kèo ${tag}`);
      addMember('keo', bB, bT, 0.025, blkId, `${tag}-B2`, `Bụng kèo ${tag}`);
      addMember('keo', mid, fT, 0.023, blkId, `${tag}-X1`, `Giằng chéo ${tag}`);
      addMember('keo', mid, bT, 0.023, blkId, `${tag}-X2`, `Giằng chéo ${tag}`);
    }
  }

  for (const blk of s.blocks) {
    const tanA = Math.tan((blk.pitch * Math.PI) / 180);
    const y0 = blk.baseY, ov = blk.ov, cx = blk.x, cz = blk.z;
    const alongX = blk.axis === 'x';
    const bKeoStep = Math.max(0.8, blk.keoStep || s.keoStep || 2.4);
    const bCpStep = Math.max(0.6, blk.cpStep || s.cpStep || 1.2);

    if (blk.hasWall && blk.kind !== 'dormer') {
      walls.push({ x: cx, z: cz, w: blk.L, d: blk.W, h: y0, blockId: blk.id });
    }
    if (blk.hasPillars && blk.kind !== 'dormer') {
      const pxOff = Math.max(0.4, blk.L / 2 - 0.35);
      const pzOff = Math.max(0.4, blk.W / 2 - 0.35);
      pillars.push({ x: cx - pxOff, z: cz + pzOff, h: y0, blockId: blk.id });
      pillars.push({ x: cx + pxOff, z: cz + pzOff, h: y0, blockId: blk.id });
    }

    const L = blk.L + ov * 2, W = blk.W + ov * 2;
    const span = alongX ? W : L, runLen = alongX ? L : W;
    const halfSpan = span / 2;
    const h = halfSpan * tanA, y1 = y0 + h;
    if (y1 > maxHeight) maxHeight = y1;
    const pt = (u, v, y) => alongX ? { x: cx + u, y, z: cz + v } : { x: cx + v, y, z: cz + u };

    if (blk.kind === 'hip') {
      const ridgeHalf = Math.max(0.05, (runLen - span) / 2);
      const rL = pt(-ridgeHalf, 0, y1), rR = pt(ridgeHalf, 0, y1);
      const cBL = pt(-runLen / 2, -halfSpan, y0), cBR = pt(runLen / 2, -halfSpan, y0);
      const cFR = pt(runLen / 2, halfSpan, y0), cFL = pt(-runLen / 2, halfSpan, y0);

      addQuad(cFL, cFR, rR, rL, blk.id);
      addQuad(cBR, cBL, rL, rR, blk.id);
      addTri(cBL, cFL, rL, blk.id);
      addTri(cFR, cBR, rR, blk.id);

      const nCode = `NC${++smIdx}`;
      addMember('keo', rL, rR, 0.055, blk.id, nCode, 'Đỉnh nóc');
      addMember('keo', cFL, rL, 0.052, blk.id, `SM${++smIdx}`, 'Sống mái');
      addMember('keo', cBL, rL, 0.052, blk.id, `SM${++smIdx}`, 'Sống mái');
      addMember('keo', cFR, rR, 0.052, blk.id, `SM${++smIdx}`, 'Sống mái');
      addMember('keo', cBR, rR, 0.052, blk.id, `SM${++smIdx}`, 'Sống mái');
      ridgeMeters += dist3(rL, rR);
      hipMeters += 4 * dist3(cFL, rL);
      ridgeEndCount += 4;

      if (!isConcrete) {
        addMember('keo', cFL, cFR, 0.042, blk.id, 'DM-1', 'Đà mái');
        addMember('keo', cFR, cBR, 0.042, blk.id, 'DM-2', 'Đà mái');
        addMember('keo', cBR, cBL, 0.042, blk.id, 'DM-3', 'Đà mái');
        addMember('keo', cBL, cFL, 0.042, blk.id, 'DM-4', 'Đà mái');
      }

      const keoCount = Math.max(1, Math.floor((ridgeHalf * 2) / bKeoStep));
      for (let i = 0; i <= keoCount; i++) {
        const u = ridgeHalf * 2 < 0.2 ? 0 : -ridgeHalf + (ridgeHalf * 2 * i) / keoCount;
        addTruss(pt, u, halfSpan, y0, y1, h, blk.id, `K${++keoIdx}`);
      }
      if (!isConcrete) {
        trussMeta.push({ name: blk.name, span, rise: h, pitch: blk.pitch, count: keoCount + 1, webStyle });
      }

      if (useCầuPhong) {
        const nU = Math.max(2, Math.ceil(runLen / bCpStep));
        for (let i = 1; i < nU; i++) {
          const u = -runLen / 2 + (runLen * i) / nU;
          const tTop = Math.min(1, Math.min(u + runLen / 2, runLen / 2 - u) / halfSpan);
          addMember('cauphong', pt(u, halfSpan, y0), pt(u, halfSpan * (1 - tTop), y0 + h * tTop), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
          addMember('cauphong', pt(u, -halfSpan, y0), pt(u, -halfSpan * (1 - tTop), y0 + h * tTop), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
        }
        const nV = Math.max(2, Math.ceil(span / bCpStep));
        for (let i = 1; i < nV; i++) {
          const v = -halfSpan + (span * i) / nV;
          const tTop = 1 - Math.abs(v) / halfSpan;
          const uTop = runLen / 2 - halfSpan * tTop;
          addMember('cauphong', pt(-runLen / 2, v, y0), pt(-uTop, v, y0 + h * tTop), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
          addMember('cauphong', pt(runLen / 2, v, y0), pt(uTop, v, y0 + h * tTop), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
        }
      }

      const slopeLen = Math.hypot(halfSpan, h);
      const nRows = Math.max(2, Math.floor(slopeLen / Math.max(0.24, s.litoStep)));
      for (let i = 1; i <= nRows; i++) {
        const frac = i / (nRows + 0.35);
        if (frac > 0.98) continue;
        const y = y0 + h * frac, v = halfSpan * (1 - frac), uMax = runLen / 2 - halfSpan * frac;
        addMember('lito', pt(-uMax, v, y), pt(uMax, v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
        addMember('lito', pt(uMax, -v, y), pt(-uMax, -v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
        addMember('lito', pt(-uMax, -v, y), pt(-uMax, v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
        addMember('lito', pt(uMax, -v, y), pt(uMax, v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
      }

      const fullLenSheets = Math.ceil((ridgeHalf * 2) / sheetW);
      if (fullLenSheets > 0) sheetOrders.push({ len: Math.round(slopeLen * 20) / 20, qty: fullLenSheets * 2 });
      const sideTriCols = Math.ceil(span / sheetW);
      for (let i = 0; i < sideTriCols; i++) {
        const distMid = Math.abs(((i + 0.5) / sideTriCols) - 0.5) * 2;
        sheetOrders.push({ len: Math.round(Math.max(0.4, slopeLen * (1 - distMid * 0.85)) * 20) / 20, qty: 2 });
      }
      if (blk.hasFinial) {
        finials.push({ x: rL.x, y: y1, z: rL.z, blockId: blk.id });
        finials.push({ x: rR.x, y: y1, z: rR.z, blockId: blk.id });
      }
    } else if (blk.kind === 'gable') {
      const rL = pt(-runLen / 2, 0, y1), rR = pt(runLen / 2, 0, y1);
      const cFL = pt(-runLen / 2, halfSpan, y0), cFR = pt(runLen / 2, halfSpan, y0);
      const cBL = pt(-runLen / 2, -halfSpan, y0), cBR = pt(runLen / 2, -halfSpan, y0);
      addQuad(cFL, cFR, rR, rL, blk.id);
      addQuad(cBR, cBL, rL, rR, blk.id);
      addTri(cBL, cFL, rL, blk.id);
      addTri(cFR, cBR, rR, blk.id);

      addMember('keo', rL, rR, 0.055, blk.id, `NC${++smIdx}`, 'Đỉnh nóc');
      if (!isConcrete) {
        addMember('keo', cFL, cFR, 0.042, blk.id, 'DM-1', 'Đà mái');
        addMember('keo', cBL, cBR, 0.042, blk.id, 'DM-2', 'Đà mái');
      }
      ridgeMeters += dist3(rL, rR);
      gableEdgeMeters += 4 * dist3(cFL, rL);
      ridgeEndCount += 2;

      const nK = Math.max(2, Math.ceil(runLen / bKeoStep));
      for (let i = 0; i <= nK; i++) {
        const u = -runLen / 2 + (runLen * i) / nK;
        addTruss(pt, u, halfSpan, y0, y1, h, blk.id, `K${++keoIdx}`);
      }
      if (!isConcrete) {
        trussMeta.push({ name: blk.name, span, rise: h, pitch: blk.pitch, count: nK + 1, webStyle });
      }
      if (useCầuPhong) {
        const nU = Math.max(2, Math.ceil(runLen / bCpStep));
        for (let i = 0; i <= nU; i++) {
          const u = -runLen / 2 + (runLen * i) / nU;
          addMember('cauphong', pt(u, halfSpan, y0), pt(u, 0, y1), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
          addMember('cauphong', pt(u, -halfSpan, y0), pt(u, 0, y1), 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
        }
      }
      const slopeLen = Math.hypot(halfSpan, h);
      const nRows = Math.max(2, Math.floor(slopeLen / Math.max(0.24, s.litoStep)));
      for (let i = 1; i <= nRows; i++) {
        const frac = i / (nRows + 0.35), y = y0 + h * frac, v = halfSpan * (1 - frac);
        addMember('lito', pt(-runLen / 2, v, y), pt(runLen / 2, v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
        addMember('lito', pt(-runLen / 2, -v, y), pt(runLen / 2, -v, y), 0.013, blk.id, `M${++litoIdx}`, 'Li tô/Mè');
      }
      recordSheetSlope(runLen, slopeLen);
      recordSheetSlope(runLen, slopeLen);
      if (blk.hasFinial) {
        finials.push({ x: rL.x, y: y1, z: rL.z, blockId: blk.id });
        finials.push({ x: rR.x, y: y1, z: rR.z, blockId: blk.id });
      }
    } else if (blk.kind === 'slope1') {
      const hs = W * tanA, ys = y0 + hs;
      if (ys > maxHeight) maxHeight = ys;
      const cFL = { x: cx - L / 2, y: y0, z: cz + W / 2 }, cFR = { x: cx + L / 2, y: y0, z: cz + W / 2 };
      const cBL = { x: cx - L / 2, y: ys, z: cz - W / 2 }, cBR = { x: cx + L / 2, y: ys, z: cz - W / 2 };
      addQuad(cFL, cFR, cBR, cBL, blk.id);
      gableEdgeMeters += 2 * dist3(cFL, cBL);

      if (!isConcrete) {
        addMember('keo', cFL, cFR, 0.042, blk.id, 'DM-1', 'Đà trước');
        addMember('keo', cBL, cBR, 0.042, blk.id, 'DM-2', 'Đà sau');
        const nK = Math.max(2, Math.ceil(L / bKeoStep));
        for (let i = 0; i <= nK; i++) {
          const x = cx - L / 2 + (L * i) / nK;
          const tg = `K${++keoIdx}`;
          addMember('keo', { x, y: y0, z: cz + W / 2 }, { x, y: ys, z: cz - W / 2 }, 0.042, blk.id, `${tg}-T`, 'Kèo mái');
          addMember('keo', { x, y: y0, z: cz - W / 2 }, { x, y: ys, z: cz - W / 2 }, 0.03, blk.id, `${tg}-C`, 'Chống sau');
        }
      }
      if (useCầuPhong) {
        const nU = Math.max(2, Math.ceil(L / bCpStep));
        for (let i = 0; i <= nU; i++) {
          const x = cx - L / 2 + (L * i) / nU;
          addMember('cauphong', { x, y: y0, z: cz + W / 2 }, { x, y: ys, z: cz - W / 2 }, 0.024, blk.id, `CP${++cpIdx}`, 'Cầu phong');
        }
      }
      const slopeLen = Math.hypot(W, hs);
      const nRows = Math.max(2, Math.floor(slopeLen / Math.max(0.24, s.litoStep)));
      for (let i = 1; i <= nRows; i++) {
        const frac = i / (nRows + 0.2);
        addMember('lito', { x: cx - L / 2, y: y0 + hs * frac, z: cz + W / 2 - W * frac }, { x: cx + L / 2, y: y0 + hs * frac, z: cz + W / 2 - W * frac }, 0.013, blk.id, `M${++litoIdx}`, 'Xà gồ/Mè');
      }
      recordSheetSlope(L, slopeLen);
    } else if (blk.kind === 'dormer') {
      const dw = blk.L, dd = blk.W, dh = Math.max(0.55, (dw / 2) * tanA + 0.35);
      const rF = { x: cx, y: y0 + dh, z: cz + dd * 0.5 }, rB = { x: cx, y: y0 + dh, z: cz - dd * 0.5 };
      const pFL = { x: cx - dw / 2, y: y0, z: cz + dd * 0.5 }, pFR = { x: cx + dw / 2, y: y0, z: cz + dd * 0.5 };
      const pBL = { x: cx - dw / 2, y: y0 + dh * 0.35, z: cz - dd * 0.5 }, pBR = { x: cx + dw / 2, y: y0 + dh * 0.35, z: cz - dd * 0.5 };
      addQuad(pFL, pBL, rB, rF, blk.id);
      addQuad(pFR, rF, rB, pBR, blk.id);
      addTri(pFL, pFR, rF, blk.id);
      addMember('keo', rF, rB, 0.032, blk.id, 'CC-NC', 'Đỉnh chuồng cu');
      addMember('keo', pFL, rF, 0.028, blk.id, 'CC-K1', 'Kèo chuồng cu');
      addMember('keo', pFR, rF, 0.028, blk.id, 'CC-K2', 'Kèo chuồng cu');
      addMember('keo', pFL, pFR, 0.028, blk.id, 'CC-D', 'Đà chuồng cu');
      ridgeMeters += dist3(rF, rB);
      gableEdgeMeters += 2 * dist3(pFL, rF);
      valleyMeters += 2 * dist3(pBL, rB);
      ridgeEndCount += 1;
    }
  }

  // Cộng ước lượng máng xối âm khi các khối lớn giao nhau
  const majorBlks = s.blocks.filter((b) => b.kind !== 'dormer');
  for (let i = 0; i < majorBlks.length; i++) {
    for (let j = i + 1; j < majorBlks.length; j++) {
      const a = majorBlks[i], b = majorBlks[j];
      const ox = Math.min(a.x + a.L / 2 + a.ov, b.x + b.L / 2 + b.ov) - Math.max(a.x - a.L / 2 - a.ov, b.x - b.L / 2 - b.ov);
      const oz = Math.min(a.z + a.W / 2 + a.ov, b.z + b.W / 2 + b.ov) - Math.max(a.z - a.W / 2 - a.ov, b.z - b.W / 2 - b.ov);
      if (ox > 0.3 && oz > 0.3) {
        const minSpan = Math.min(a.L, a.W, b.L, b.W) * 0.5 + 0.5;
        const tanM = Math.tan(((a.pitch + b.pitch) * 0.5 * Math.PI) / 180);
        valleyMeters += 2 * Math.hypot(minSpan, minSpan * tanM);
      }
    }
  }

  let area = 0;
  for (const f of faces) area += triArea(f.tri[0], f.tri[1], f.tri[2]);

  const groupedSheets = {};
  for (const so of sheetOrders) {
    const k = so.len.toFixed(2);
    groupedSheets[k] = (groupedSheets[k] || 0) + so.qty;
  }
  const sheetList = Object.keys(groupedSheets).map((k) => ({ len: parseFloat(k), qty: groupedSheets[k] })).sort((a, b) => b.len - a.len);

  return {
    members, faces, walls, pillars, finials, area,
    ridgeMeters, hipMeters, gableEdgeMeters, valleyMeters, ridgeEndCount,
    maxHeight, sheetList, trussMeta
  };
}
