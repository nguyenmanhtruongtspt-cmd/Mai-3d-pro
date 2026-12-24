// ============================================================================
// optimizer.js — Thuật toán cắt cây 6m/12m có 3 chế độ hàn nối + đánh mã thanh
// Hỗ trợ tính mạch cắt (kerf 3mm) và cảnh báo kỹ thuật thực tế
// ============================================================================

import { MAT_INFO, getSpecById } from './config.js';
import { buildFullModel } from './geometry.js';

/**
 * weldMode:
 *  - 'none': Không hàn nối thanh < barLen (chỉ nối thanh dài hơn barLen)
 *  - 'lito': Chỉ cho phép tận dụng đoạn thừa >= minWeldLen để hàn nối nhóm Li tô/Mè
 *  - 'max':  Cho phép tận dụng đoạn thừa >= minWeldLen để hàn nối mọi nhóm
 */
export function optimizeGroupCutting(items, barLen, wasteFactor, allowWeld, minWeldLen = 0.6) {
  const kerf = 0.003; // hao đá cắt 3mm / nhát
  const bars = [];    // { used, cuts: [{ len, memberId, code, spliced }] }
  let weldCount = 0;

  // Chuẩn bị danh sách đoạn cần cắt (đã đánh mã)
  const pending = [];
  for (const it of items) {
    let rem = it.len * wasteFactor;
    if (rem > barLen) {
      let part = 1;
      while (rem > barLen) {
        pending.push({ len: barLen, memberId: it.id, code: `${it.code}#${part}`, spliced: true });
        rem -= barLen;
        part++;
        weldCount++;
      }
      if (rem >= 0.12) {
        pending.push({ len: Math.round(rem * 100) / 100, memberId: it.id, code: `${it.code}#${part}`, spliced: true });
      }
    } else if (rem >= 0.12) {
      pending.push({ len: Math.round(rem * 100) / 100, memberId: it.id, code: it.code, spliced: false });
    }
  }

  pending.sort((a, b) => b.len - a.len);

  for (const p of pending) {
    // 1. Thử nhét nguyên thanh vào cây đang mở
    let placed = false;
    for (const bar of bars) {
      const need = bar.cuts.length > 0 ? p.len + kerf : p.len;
      if (bar.used + need <= barLen + 0.001) {
        bar.cuts.push(p);
        bar.used = Math.round((bar.used + need) * 1000) / 1000;
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // 2. Nếu bật hàn nối: tìm các đoạn dư >= minWeldLen ở các cây cũ để ghép lại
    if (allowWeld && p.len <= barLen) {
      let needed = p.len;
      const chunks = [];
      for (const bar of bars) {
        const avail = Math.round((barLen - bar.used - (bar.cuts.length > 0 ? kerf : 0)) * 1000) / 1000;
        if (avail >= minWeldLen && needed > 0.05) {
          const take = Math.min(avail, needed);
          if (take >= minWeldLen || Math.abs(take - needed) < 0.01) {
            chunks.push({ bar, take });
            needed = Math.round((needed - take) * 1000) / 1000;
          }
        }
        if (needed <= 0.02) break;
      }
      if (needed <= 0.02 && chunks.length >= 2) {
        chunks.forEach((ch, idx) => {
          const seg = Math.round(ch.take * 100) / 100;
          ch.bar.cuts.push({ len: seg, memberId: p.memberId, code: `${p.code}(N${idx + 1})`, spliced: true });
          ch.bar.used = Math.round((ch.bar.used + seg + (ch.bar.cuts.length > 1 ? kerf : 0)) * 1000) / 1000;
        });
        weldCount += chunks.length - 1;
        continue;
      }
    }

    // 3. Mở cây thép mới
    bars.push({ used: p.len, cuts: [p] });
  }

  const totalMeters = pending.reduce((acc, v) => acc + v.len, 0);
  const totalCap = bars.length * barLen;
  return {
    bars,
    barCount: bars.length,
    totalMeters,
    wasteMeters: Math.max(0, totalCap - totalMeters),
    efficiency: totalCap > 0 ? (totalMeters / totalCap) * 100 : 100,
    pieceCount: pending.length,
    weldCount
  };
}

export function runWarnings(s, model) {
  const warnings = [];
  const mat = MAT_INFO[s.matMode];
  for (const b of s.blocks) {
    if (b.kind === 'dormer') continue;
    if (mat.isTile && b.pitch < 22) {
      warnings.push(`Khối "${b.name}": độ dốc mái ngói ${b.pitch}° khá thấp (khuyên dùng ≥ 25° để chống hắt nước).`);
    }
    if (!mat.isTile && b.pitch < 8) {
      warnings.push(`Khối "${b.name}": độ dốc mái tôn ${b.pitch}° quá thấp, dễ đọng nước.`);
    }
    const span = b.axis === 'x' ? b.W : b.L;
    if (s.frameSystem !== 'concrete' && span > 9 && s.steelSpecs.keo.endsWith('1.2')) {
      warnings.push(`Khối "${b.name}": nhịp rộng ${span.toFixed(1)}m nhưng đang chọn kèo dày 1.2 ly — nên cân nhắc ≥ 1.4 ly hoặc 50×100.`);
    }
    if (b.ov > 1.3) {
      warnings.push(`Khối "${b.name}": phần đua mái ${b.ov.toFixed(1)}m khá dài — nhớ giằng chống gió tốc mép diềm.`);
    }
  }
  return warnings;
}

export function calculateAll(s) {
  const model = buildFullModel(s);
  const mat = MAT_INFO[s.matMode];
  const wf = 1 + (s.wastePct || 0) / 100;
  const minW = Math.max(0.3, s.minWeldLen || 0.6);

  const allowKeoWeld = s.weldMode === 'max';
  const allowCpWeld = s.weldMode === 'max';
  const allowLitoWeld = s.weldMode === 'lito' || s.weldMode === 'max';

  const cutKeo = optimizeGroupCutting(model.members.filter((m) => m.group === 'keo'), s.barLen, wf, allowKeoWeld, minW);
  const cutCp = optimizeGroupCutting(model.members.filter((m) => m.group === 'cauphong'), s.barLen, wf, allowCpWeld, minW);
  const cutLito = optimizeGroupCutting(model.members.filter((m) => m.group === 'lito'), s.barLen, wf, allowLitoWeld, minW);

  const kg6Keo = getSpecById('keo', s.steelSpecs.keo).kg6 * (s.barLen / 6);
  const kg6Cp = getSpecById('cauphong', s.steelSpecs.cauphong).kg6 * (s.barLen / 6);
  const kg6Lito = getSpecById('lito', s.steelSpecs.lito).kg6 * (s.barLen / 6);

  const kgKeo = cutKeo.barCount * kg6Keo;
  const kgCp = cutCp.barCount * kg6Cp;
  const kgLito = cutLito.barCount * kg6Lito;
  const totalKg = kgKeo + kgCp + kgLito;
  const totalBars = cutKeo.barCount + cutCp.barCount + cutLito.barCount;
  const totalMeters = cutKeo.totalMeters + cutCp.totalMeters + cutLito.totalMeters;
  const totalWelds = cutKeo.weldCount + cutCp.weldCount + cutLito.weldCount;
  const overallEff = totalBars * s.barLen > 0 ? (totalMeters / (totalBars * s.barLen)) * 100 : 100;

  const trimUpNoc = (model.ridgeMeters + model.hipMeters) * wf;
  const gableEdgeLen = model.gableEdgeMeters * wf;
  const valleyLen = model.valleyMeters * wf;
  const deadLoadKg = Math.round(model.area * mat.loadKg);

  let sheetArea = 0, mainTiles = 0, ridgeTiles = 0, endTiles = 0, screwCount = 0;
  if (mat.isTile) {
    mainTiles = Math.ceil(model.area * mat.tilesPerM2 * wf);
    ridgeTiles = Math.ceil((trimUpNoc + gableEdgeLen) * 3.0);
    endTiles = Math.max(0, model.ridgeEndCount);
    screwCount = Math.ceil(mainTiles * (s.matMode === 'ngoi_nhat' ? 1.5 : 1.0));
  } else {
    sheetArea = model.area * mat.overlap;
    screwCount = Math.ceil(model.area * 5.5);
  }

  const costKeo = cutKeo.barCount * s.prices.keo;
  const costCp = cutCp.barCount * s.prices.cp;
  const costLito = cutLito.barCount * s.prices.lito;
  const costCover = mat.isTile ? mainTiles * s.prices.tile : Math.round(sheetArea) * s.prices.sheet;
  const costRidge = mat.isTile ? (ridgeTiles + endTiles) * s.prices.tileRidge : 0;
  const costTrim = mat.isTile ? Math.round(valleyLen) * s.prices.trim : Math.round(trimUpNoc + valleyLen) * s.prices.trim;
  const costScrew = screwCount * s.prices.screw;
  const costLabor = Math.round(model.area) * (s.prices.labor || 0);
  const grandTotal = costKeo + costCp + costLito + costCover + costRidge + costTrim + costScrew + costLabor;

  return {
    model, mat,
    cuts: { keo: cutKeo, cauphong: cutCp, lito: cutLito },
    weights: { keo: kgKeo, cauphong: kgCp, lito: kgLito, totalKg },
    totalBars, totalMeters, overallEff, totalWelds,
    sheetArea, mainTiles, ridgeTiles, endTiles,
    trimUpNoc, gableEdgeLen, valleyLen, screwCount, deadLoadKg,
    costs: { costKeo, costCp, costLito, costCover, costRidge, costTrim, costScrew, costLabor, grandTotal },
    warnings: runWarnings(s, model)
  };
}
