// ============================================================================
// blueprints.js — Xuất 3 file ảnh PNG bản vẽ kỹ thuật 2D cho thợ cầm thi công:
//  1. Mặt bằng mái + vị trí vì kèo / sống mái
//  2. Chi tiết mặt cắt 1 bộ vì kèo mẫu (ghi chiều dài, góc dốc, số lượng)
//  3. Sơ đồ cắt cây 6m / 12m có đánh mã thanh lắp ghép
// ============================================================================

function downloadCanvas(canvas, filename) {
  const a = document.createElement('a');
  a.download = filename;
  a.href = canvas.toDataURL('image/png');
  a.click();
}

export function exportPlanBlueprint(state, calc) {
  const W = 1400, H = 980;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.strokeRect(20, 20, W - 40, H - 40);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px Inter, Arial, sans-serif';
  ctx.fillText('BẢN VẼ 1: MẶT BẰNG KHUNG MÁI & VỊ TRÍ KÈO (TỪ TRÊN XUỐNG)', 50, 72);
  ctx.font = '18px Inter, Arial, sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText(
    `${state.shopName || 'Cửa hàng Tôn Sắt Kim Khí'} | Khách: ${state.custName || '---'} | Vật liệu: ${calc.mat.label} | DT mái: ${calc.model.area.toFixed(1)} m²`,
    50, 105
  );

  // Compute bounds
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const b of state.blocks) {
    minX = Math.min(minX, b.x - b.L / 2 - b.ov - 1);
    maxX = Math.max(maxX, b.x + b.L / 2 + b.ov + 1);
    minZ = Math.min(minZ, b.z - b.W / 2 - b.ov - 1);
    maxZ = Math.max(maxZ, b.z + b.W / 2 + b.ov + 1);
  }
  const pad = 120;
  const scale = Math.min((W - pad * 2) / Math.max(4, maxX - minX), (H - 280) / Math.max(4, maxZ - minZ));
  const ox = W / 2 - ((minX + maxX) / 2) * scale;
  const oz = 510 - ((minZ + maxZ) / 2) * scale;
  const px = (x) => ox + x * scale;
  const pz = (z) => oz + z * scale;

  // Draw roof outlines
  for (const b of state.blocks) {
    const x1 = px(b.x - b.L / 2 - b.ov), z1 = pz(b.z - b.W / 2 - b.ov);
    const rw = (b.L + b.ov * 2) * scale, rd = (b.W + b.ov * 2) * scale;
    ctx.fillStyle = b.kind === 'dormer' ? 'rgba(245,158,11,0.18)' : 'rgba(14,165,233,0.10)';
    ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 2.5;
    ctx.fillRect(x1, z1, rw, rd);
    ctx.strokeRect(x1, z1, rw, rd);

    // Wall dashed outline
    if (b.hasWall) {
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5;
      ctx.strokeRect(px(b.x - b.L / 2), pz(b.z - b.W / 2), b.L * scale, b.W * scale);
      ctx.setLineDash([]);
    }

    // Label
    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 16px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${b.name} (${b.L.toFixed(1)}×${b.W.toFixed(1)}m · ${b.pitch}°)`, px(b.x), pz(b.z) - 8);
    ctx.textAlign = 'left';
  }

  // Draw trusses/ridges/hips (group === 'keo')
  for (const m of calc.model.members) {
    if (m.group !== 'keo') continue;
    ctx.strokeStyle = m.label.includes('Sống') || m.label.includes('Đỉnh') ? '#b91c1c' : '#d97706';
    ctx.lineWidth = m.label.includes('Sống') || m.label.includes('Đỉnh') ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(px(m.a.x), pz(m.a.z));
    ctx.lineTo(px(m.b.x), pz(m.b.z));
    ctx.stroke();
  }

  // Legend & summary footer
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(40, H - 125, W - 80, 85);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5; ctx.strokeRect(40, H - 125, W - 80, 85);
  ctx.fillStyle = '#0f172a'; ctx.font = 'bold 17px Inter, Arial, sans-serif';
  ctx.fillText(`Chú thích:  Đường đỏ đậm = Đỉnh nóc / Sống mái    |    Đường cam = Vì kèo & đà mái    |    Nét đứt = Tường bao`, 60, H - 88);
  ctx.font = '16px Inter, Arial, sans-serif'; ctx.fillStyle = '#334155';
  ctx.fillText(`Tổng sắt xuất kho: ${calc.totalBars} cây ${state.barLen}m (~${calc.weights.totalKg.toFixed(0)} kg)  |  Máng xối âm: ${calc.valleyLen.toFixed(1)} m  |  Hao hụt đặt: ${state.wastePct}%`, 60, H - 56);

  downloadCanvas(c, '1_mat_bang_mai.png');
}

export function exportTrussBlueprint(state, calc) {
  const W = 1400, H = 900;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.strokeRect(20, 20, W - 40, H - 40);

  ctx.fillStyle = '#0f172a'; ctx.font = 'bold 28px Inter, Arial, sans-serif';
  ctx.fillText('BẢN VẼ 2: CHI TIẾT VÌ KÈO MẪU (CẮT & HÀN HÀNG LOẠT)', 50, 72);
  ctx.font = '18px Inter, Arial, sans-serif'; ctx.fillStyle = '#475569';
  ctx.fillText(`Quy cách kèo: ${state.steelSpecs.keo} | Kiểu bụng: ${state.webStyle.toUpperCase()} | Hệ: ${state.frameSystem}`, 50, 105);

  const list = calc.model.trussMeta;
  if (!list || list.length === 0) {
    ctx.fillStyle = '#b45309'; ctx.font = 'bold 24px Inter, Arial, sans-serif';
    ctx.fillText('Đang chọn hệ Áp mái bê tông (không dùng vì kèo chữ A).', 50, 240);
    downloadCanvas(c, '2_vi_keo_mau.png');
    return;
  }

  const t = list[0]; // Vẽ vì kèo lớn / chính đầu tiên
  const span = t.span, rise = t.rise;
  const slopeLen = Math.hypot(span / 2, rise);
  const scale = Math.min(1000 / Math.max(2, span), 420 / Math.max(1, rise));
  const cx = W / 2, by = 640;
  const lx = cx - (span / 2) * scale, rx = cx + (span / 2) * scale, ty = by - rise * scale;

  // Draw Truss
  ctx.strokeStyle = '#d97706'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lx, by); ctx.lineTo(cx, ty); ctx.lineTo(rx, by); ctx.lineTo(lx, by);
  ctx.stroke();

  ctx.lineWidth = 5; ctx.strokeStyle = '#0284c7';
  if (t.webStyle !== 'empty') {
    ctx.beginPath(); ctx.moveTo(cx, by); ctx.lineTo(cx, ty); ctx.stroke();
  }
  if (t.webStyle === 'w' && span / 2 > 2.2) {
    const mlX = cx - (span / 4) * scale, mrX = cx + (span / 4) * scale, mhY = by - (rise / 2) * scale;
    ctx.beginPath();
    ctx.moveTo(mlX, by); ctx.lineTo(mlX, mhY);
    ctx.moveTo(mrX, by); ctx.lineTo(mrX, mhY);
    ctx.moveTo(cx, by); ctx.lineTo(mlX, mhY);
    ctx.moveTo(cx, by); ctx.lineTo(mrX, mhY);
    ctx.stroke();
  }

  // Labels & Dimensions
  ctx.fillStyle = '#0f172a'; ctx.font = 'bold 20px Inter, Arial, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`Cánh hạ đáy: ${span.toFixed(2)} m`, cx, by + 48);
  ctx.fillText(`Kèo trên trái: ${slopeLen.toFixed(2)} m`, (lx + cx) / 2 - 70, (by + ty) / 2 - 20);
  ctx.fillText(`Kèo trên phải: ${slopeLen.toFixed(2)} m`, (rx + cx) / 2 + 70, (by + ty) / 2 - 20);
  if (t.webStyle !== 'empty') {
    ctx.fillStyle = '#0369a1';
    ctx.fillText(`Chống đứng: ${rise.toFixed(2)} m`, cx + 120, (by + ty) / 2 + 10);
  }
  ctx.fillStyle = '#b91c1c';
  ctx.fillText(`Góc dốc: ${t.pitch}°  (Vát đỉnh mỗi bên: ${90 - t.pitch}°)`, cx, ty - 28);

  // Table summary
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(50, H - 180, W - 100, 120);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5; ctx.strokeRect(50, H - 180, W - 100, 120);
  ctx.fillStyle = '#0f172a'; ctx.font = 'bold 18px Inter, Arial, sans-serif';
  ctx.fillText(`DANH SÁCH CÁC BỘ VÌ KÈO CẦN HÀN TRONG CÔNG TRÌNH:`, 75, H - 140);
  ctx.font = '16px Inter, Arial, sans-serif'; ctx.fillStyle = '#334155';
  list.slice(0, 3).forEach((item, idx) => {
    ctx.fillText(
      `${idx + 1}. ${item.name}: ${item.count} bộ — Nhịp ${item.span.toFixed(2)}m | Cao đỉnh ${item.rise.toFixed(2)}m | Dốc ${item.pitch}° | Kèo trên ${Math.hypot(item.span / 2, item.rise).toFixed(2)}m`,
      75, H - 108 + idx * 24
    );
  });

  downloadCanvas(c, '2_vi_keo_mau.png');
}

export function exportCutListBlueprint(state, calc, group) {
  const cd = calc.cuts[group];
  const gName = group === 'keo' ? 'KÈO / SỐNG MÁI' : (group === 'cauphong' ? 'CẦU PHONG' : 'LI TÔ / MÈ');
  const maxBars = Math.min(cd.bars.length, 32);
  const W = 1400, rowH = 54, H = Math.max(460, 210 + maxBars * rowH + 80);

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.strokeRect(20, 20, W - 40, H - 40);

  ctx.fillStyle = '#0f172a'; ctx.font = 'bold 26px Inter, Arial, sans-serif';
  ctx.fillText(`BẢN VẼ 3: SƠ ĐỒ CẮT CÂY ${state.barLen}M — ${gName} (${state.steelSpecs[group]})`, 50, 68);
  ctx.font = '17px Inter, Arial, sans-serif'; ctx.fillStyle = '#475569';
  ctx.fillText(
    `Tổng: ${cd.barCount} cây | Hiệu suất: ${cd.efficiency.toFixed(1)}% | Dư vụn: ${cd.wasteMeters.toFixed(1)}m | Mối hàn nối: ${cd.weldCount}`,
    50, 100
  );

  const barX = 160, barW = W - 260;
  for (let i = 0; i < maxBars; i++) {
    const bar = cd.bars[i];
    const y = 140 + i * rowH;
    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 16px Inter, Arial, sans-serif';
    ctx.fillText(`Cây #${i + 1}`, 55, y + 25);

    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(barX, y, barW, 36);
    let cx = barX;
    for (const seg of bar.cuts) {
      const sw = Math.max(18, (seg.len / state.barLen) * barW);
      ctx.fillStyle = seg.spliced ? '#dc2626' : '#0284c7';
      ctx.fillRect(cx, y, sw - 2, 36);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      if (sw > 52) ctx.fillText(`${seg.code} (${seg.len.toFixed(2)})`, cx + sw / 2 - 1, y + 22);
      else if (sw > 26) ctx.fillText(`${seg.len.toFixed(1)}`, cx + sw / 2 - 1, y + 22);
      cx += sw;
    }
    ctx.textAlign = 'left';
    const rem = Math.max(0, state.barLen - bar.used);
    ctx.fillStyle = '#64748b'; ctx.font = '13px Inter, Arial, sans-serif';
    ctx.fillText(`Dư ${rem.toFixed(2)}m`, barX + barW + 10, y + 23);
  }

  if (cd.bars.length > maxBars) {
    ctx.fillStyle = '#475569'; ctx.font = 'italic 16px Inter, Arial, sans-serif';
    ctx.fillText(`* Đang in ${maxBars}/${cd.bars.length} cây đầu. Mở file CSV để xem đầy đủ 100% danh sách cắt.`, 50, H - 45);
  }

  downloadCanvas(c, `3_so_do_cat_${group}_${state.barLen}m.png`);
}
