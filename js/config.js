// ============================================================================
// config.js — Dữ liệu cấu hình chuẩn Việt Nam (dễ sửa giá, barem, mẫu nhà)
// Muốn thêm cỡ sắt mới hoặc đổi giá mặc định? Chỉ cần sửa trong file này!
// ============================================================================

export const STEEL_SPECS = {
  keo: [
    { id: '40x80x1.4', label: 'Hộp 40×80 dày 1.4 ly (15.38 kg/6m)', kg6: 15.38, defaultPrice: 320000 },
    { id: '40x80x1.2', label: 'Hộp 40×80 dày 1.2 ly (13.24 kg/6m)', kg6: 13.24, defaultPrice: 275000 },
    { id: '40x80x1.8', label: 'Hộp 40×80 dày 1.8 ly (19.61 kg/6m)', kg6: 19.61, defaultPrice: 405000 },
    { id: '50x100x1.4', label: 'Hộp 50×100 dày 1.4 ly (19.33 kg/6m)', kg6: 19.33, defaultPrice: 398000 },
    { id: '50x100x1.8', label: 'Hộp 50×100 dày 1.8 ly (23.32 kg/6m)', kg6: 23.32, defaultPrice: 480000 }
  ],
  cauphong: [
    { id: '30x60x1.2', label: 'Hộp 30×60 dày 1.2 ly (9.85 kg/6m)', kg6: 9.85, defaultPrice: 185000 },
    { id: '30x60x1.4', label: 'Hộp 30×60 dày 1.4 ly (10.60 kg/6m)', kg6: 10.60, defaultPrice: 215000 },
    { id: '40x40x1.2', label: 'Hộp 40×40 dày 1.2 ly (8.72 kg/6m)', kg6: 8.72, defaultPrice: 170000 },
    { id: '40x40x1.4', label: 'Hộp 40×40 dày 1.4 ly (10.11 kg/6m)', kg6: 10.11, defaultPrice: 198000 }
  ],
  lito: [
    { id: '20x40x1.2', label: 'Hộp 20×40 dày 1.2 ly (5.92 kg/6m)', kg6: 5.92, defaultPrice: 105000 },
    { id: '20x40x1.1', label: 'Hộp 20×40 dày 1.1 ly (5.48 kg/6m)', kg6: 5.48, defaultPrice: 97000 },
    { id: '20x40x1.0', label: 'Hộp 20×40 dày 1.0 ly (4.95 kg/6m)', kg6: 4.95, defaultPrice: 88000 },
    { id: '25x50x1.2', label: 'Hộp 25×50 dày 1.2 ly (7.44 kg/6m)', kg6: 7.44, defaultPrice: 138000 },
    { id: '30x30x1.2', label: 'Hộp 30×30 dày 1.2 ly (5.92 kg/6m)', kg6: 5.92, defaultPrice: 105000 }
  ]
};

export const MAT_INFO = {
  ngoi_nhat:   { label: 'Ngói màu Nhật/Thái', isTile: true, tilesPerM2: 10, lito: 0.34, loadKg: 60 },
  ngoi_22:     { label: 'Ngói đất nung 22v',  isTile: true, tilesPerM2: 22, lito: 0.27, loadKg: 70 },
  ton_giangoi: { label: 'Tôn giả ngói',       isTile: false, overlap: 1.12, lito: 0.34, loadKg: 12 },
  ton_thuong:  { label: 'Tôn sóng thường',    isTile: false, overlap: 1.08, lito: 0.90, loadKg: 10 }
};

export const DEFAULT_PRICES = {
  keo: 320000,
  cp: 185000,
  lito: 105000,
  sheet: 135000,
  tile: 18500,
  tileRidge: 35000,
  trim: 55000,
  screw: 400,
  labor: 0
};

export const KIND_LABELS = {
  hip: '4 dốc',
  gable: '2 dốc',
  slope1: '1 mái',
  dormer: 'Chuồng cu'
};

export const FRAME_SYSTEMS = {
  '3layer': '3 lớp (Kèo + Cầu phong + Mè)',
  '2layer': '2 lớp (Kèo chữ A + Mè)',
  'concrete': 'Áp mái bê tông (Chỉ Cầu phong + Mè)'
};

export const WEB_STYLES = {
  'w': 'Bụng giàn chữ W (chịu lực tốt)',
  'king': '1 chống đứng giữa',
  'empty': 'Tam giác rỗng (không bụng)'
};

let seq = 1;
export function mkBlk(
  name, kind, axis, L, W, x, z, pitch, ov,
  baseY = 3.6, hasWall = true, hasPillars = false, hasFinial = true,
  keoStep = 2.4, cpStep = 1.2
) {
  return {
    id: 'b' + (seq++),
    name, kind, axis, L, W, x, z, pitch, ov,
    baseY, hasWall, hasPillars, hasFinial,
    keoStep, cpStep
  };
}

export const PRESETS = {
  nhat_l: () => [
    mkBlk('Mái chính (4 dốc)', 'hip', 'x', 12.0, 8.0, 0, -0.5, 28, 0.9, 3.6, true, false, true, 2.4, 1.2),
    mkBlk('Cánh chữ L', 'hip', 'z', 5.0, 4.6, 3.5, 5.2, 28, 0.9, 3.6, true, false, true, 2.2, 1.2),
    mkBlk('Mái sảnh phụ', 'hip', 'z', 4.0, 3.0, -1.8, 4.7, 28, 0.75, 3.4, false, true, true, 2.0, 1.2),
    mkBlk('Chuồng cu trái', 'dormer', 'z', 1.6, 1.5, -3.5, 2.2, 32, 0.15, 4.5, false, false, false, 1.6, 1.0),
    mkBlk('Chuồng cu phải', 'dormer', 'z', 1.6, 1.5, 0.2, 2.2, 32, 0.15, 4.5, false, false, false, 1.6, 1.0)
  ],
  nhat_u: () => [
    mkBlk('Mái chính giữa', 'hip', 'x', 14.0, 7.5, 0, -1.0, 28, 0.9, 3.6, true, false, true, 2.4, 1.2),
    mkBlk('Cánh trái chữ U', 'hip', 'z', 4.6, 4.8, -4.7, 4.5, 28, 0.9, 3.6, true, false, true, 2.2, 1.2),
    mkBlk('Cánh phải chữ U', 'hip', 'z', 4.6, 4.8, 4.7, 4.5, 28, 0.9, 3.6, true, false, true, 2.2, 1.2),
    mkBlk('Mái sảnh giữa', 'hip', 'z', 3.8, 2.6, 0, 3.6, 26, 0.7, 3.3, false, true, true, 2.0, 1.2)
  ],
  nhat_rect: () => [
    mkBlk('Mái Nhật 4 dốc', 'hip', 'x', 12.0, 8.5, 0, 0, 28, 0.9, 3.6, true, false, true, 2.4, 1.2)
  ],
  thai_t: () => [
    mkBlk('Mái Thái chính', 'gable', 'x', 12.5, 8.0, 0, -0.5, 38, 0.8, 3.6, true, false, false, 2.4, 1.2),
    mkBlk('Mái chữ T trước', 'gable', 'z', 5.2, 5.2, 0, 4.6, 38, 0.8, 3.6, true, true, false, 2.2, 1.2),
    mkBlk('Mái sảnh thấp', 'gable', 'z', 3.8, 2.2, 0, 7.4, 34, 0.6, 3.1, false, true, false, 2.0, 1.2)
  ],
  thai_a: () => [
    mkBlk('Mái Thái chữ A', 'gable', 'x', 12.0, 8.0, 0, 0, 38, 0.8, 3.6, true, false, false, 2.4, 1.2)
  ],
  slope_1: () => [
    mkBlk('Mái 1 dốc', 'slope1', 'x', 10.0, 6.0, 0, 0, 12, 0.5, 3.4, true, false, false, 2.5, 1.2)
  ]
};

export function getSpecById(group, id) {
  const list = STEEL_SPECS[group] || STEEL_SPECS.keo;
  return list.find((s) => s.id === id) || list[0];
}
