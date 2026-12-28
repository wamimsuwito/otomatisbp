// High-craft Aerial Top-Down 2.5D Renderer (1920x1080) untuk Presentasi Manajemen
import {
  APPROACH_LANE_Y,
  BatchingPlantSim,
  EXIT_LANE_Y,
  PARKING_SLOTS,
  PERIMETER_ROAD_Y,
  PlantPhase,
  QUEUE_AISLE_Y,
  TruckSim,
  WORLD_H,
  WORLD_W,
  YardSimulationState,
} from './yardSimulationEngine';

export interface RenderOptions {
  showCaptions: boolean;
  cameraZoom: number;
  cameraCenterX: number;
  cameraCenterY: number;
}

const PHASE_BADGE: Record<PlantPhase, { label: string; bg: string; fg: string; dot: string }> = {
  IDLE: { label: 'SIAGA', bg: '#0f172a', fg: '#cbd5e1', dot: '#64748b' },
  PRE_START: { label: 'PRE-START', bg: '#451a03', fg: '#fde68a', dot: '#f59e0b' },
  WAITING_TRUCK: { label: 'PANGGIL TRUK', bg: '#422006', fg: '#fed7aa', dot: '#fb923c' },
  WAITING_RFID: { label: 'TAP RFID', bg: '#083344', fg: '#a5f3fc', dot: '#22d3ee' },
  LOADING: { label: 'LOADING', bg: '#064e3b', fg: '#a7f3d0', dot: '#10b981' },
  TICKET_PRINT: { label: 'CETAK TIKET', bg: '#1e3a8a', fg: '#bfdbfe', dot: '#60a5fa' },
  COOLDOWN: { label: 'SELESAI', bg: '#064e3b', fg: '#a7f3d0', dot: '#34d399' },
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number) {
  // Cast shadow to bottom-right
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y + r * 0.32, r * 0.96, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
  grad.addColorStop(0, seed % 2 === 0 ? '#65a30d' : '#84cc16');
  grad.addColorStop(0.6, seed % 2 === 0 ? '#4d7c0f' : '#3f6212');
  grad.addColorStop(1, '#1a2e05');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Foliage tufts
  ctx.fillStyle = 'rgba(190, 242, 100, 0.25)';
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.22, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawHazardBorder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  thickness = 5
) {
  ctx.save();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = thickness;
  ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = thickness;
  ctx.setLineDash([12, 12]);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function drawRoadArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(248,250,252,0.52)';
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-8, -9);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBackgroundYard(ctx: CanvasRenderingContext2D) {
  // 1. Lush sunlit perimeter grass
  const grassGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  grassGrad.addColorStop(0, '#4f7d31');
  grassGrad.addColorStop(0.5, '#5b8a38');
  grassGrad.addColorStop(1, '#3f6926');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Subtle mowed grass stripes
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let i = 0; i < WORLD_W; i += 64) {
    ctx.fillRect(i, 0, 32, WORLD_H);
  }

  // 2. Concrete perimeter wall enclosing plant yard
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(28, 56, WORLD_W - 56, 928);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(36, 64, WORLD_W - 72, 912);

  // 3. Yard concrete slab with expansion joint grid
  const slabGrad = ctx.createLinearGradient(0, 64, 0, 976);
  slabGrad.addColorStop(0, '#d6dde6');
  slabGrad.addColorStop(0.5, '#c7d0dc');
  slabGrad.addColorStop(1, '#bac4d2');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(38, 66, WORLD_W - 76, 908);

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 80; x < WORLD_W - 40; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 66);
    ctx.lineTo(x, 974);
    ctx.stroke();
  }
  for (let y = 100; y < 974; y += 60) {
    ctx.beginPath();
    ctx.moveTo(38, y);
    ctx.lineTo(WORLD_W - 38, y);
    ctx.stroke();
  }

  // Subtle industrial wear stain near loading lanes
  ctx.fillStyle = 'rgba(71,85,105,0.08)';
  ctx.fillRect(38, 378, WORLD_W - 76, 198);

  // 4. Asphalt Main Roads (Loading Bay Lane + Approach/Exit + Bottom Perimeter Road)
  ctx.fillStyle = '#475569';
  ctx.fillRect(38, 376, WORLD_W - 76, 68);
  ctx.fillStyle = '#3b4758';
  ctx.fillRect(38, 444, WORLD_W - 76, 128);

  // Lane markings between Loading Bay and Approach/Exit
  ctx.save();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.fillRect(38, 441, WORLD_W - 76, 4);
  ctx.setLineDash([22, 18]);
  ctx.strokeStyle = 'rgba(248,250,252,0.58)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(54, 514);
  ctx.lineTo(WORLD_W - 54, 514);
  ctx.stroke();
  ctx.restore();

  // Approach aisle connecting parking queue up to loading bay avenue
  ctx.fillStyle = '#475569';
  ctx.fillRect(688, 572, 1190, 96);
  ctx.fillRect(688, 572, 74, 398);

  // Directional arrows on lanes
  for (let x = 180; x <= 1820; x += 280) {
    drawRoadArrow(ctx, x, EXIT_LANE_Y, 0);
  }
  for (let x = 180; x <= 1780; x += 310) {
    drawRoadArrow(ctx, x, APPROACH_LANE_Y, Math.PI);
  }
  drawRoadArrow(ctx, 1340, QUEUE_AISLE_Y - 12, Math.PI);
  drawRoadArrow(ctx, 1020, QUEUE_AISLE_Y - 12, Math.PI);

  // Lane labels painted softly on asphalt
  ctx.fillStyle = 'rgba(248,250,252,0.45)';
  ctx.font = '800 12.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('JALUR LOADING BAY BP#1 – BP#3  ▶', 62, 434);
  ctx.fillText('◀  JALUR MASUK ANTREAN', 62, 480);
  ctx.fillText('JALUR KELUAR MENUJU PROYEK  ▶', 1595, 563);

  // 5. Bottom Main Asphalt Highway (for returning/leaving trucks)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 986, WORLD_W, 94);
  // Yellow-black curb between fence and highway
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 976, WORLD_W, 10);
  ctx.save();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.setLineDash([24, 24]);
  ctx.beginPath();
  ctx.moveTo(0, 981);
  ctx.lineTo(WORLD_W, 981);
  ctx.stroke();
  ctx.restore();

  // Highway center dashes
  ctx.save();
  ctx.strokeStyle = 'rgba(248,250,252,0.65)';
  ctx.lineWidth = 3;
  ctx.setLineDash([34, 28]);
  ctx.beginPath();
  ctx.moveTo(0, 1030);
  ctx.lineTo(WORLD_W, 1030);
  ctx.stroke();
  ctx.restore();

  drawRoadArrow(ctx, 220, PERIMETER_ROAD_Y + 4, 0);
  drawRoadArrow(ctx, 560, PERIMETER_ROAD_Y + 4, 0);
  ctx.fillStyle = 'rgba(250,204,21,0.75)';
  ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('GERBANG MASUK ARMADA ▶', 30, 1012);
  ctx.textAlign = 'right';
  ctx.fillText('JALUR DISTRIBUSI PROYEK ▶', WORLD_W - 28, 1062);

  // 6. Perimeter trees (top edge + left/right corners)
  const topTrees = [
    [60, 26, 20],
    [130, 22, 18],
    [215, 28, 19],
    [570, 26, 21],
    [640, 24, 18],
    [710, 28, 19],
    [1220, 26, 20],
    [1290, 22, 18],
    [1355, 28, 20],
    [1760, 26, 20],
    [1835, 24, 22],
    [1888, 34, 17],
  ];
  topTrees.forEach(([x, y, r], i) => drawTree(ctx, x, y, r, i));
}

function drawStockYards(ctx: CanvasRenderingContext2D, state: YardSimulationState) {
  // Container Frame for Stock Yard Area
  ctx.save();
  roundRect(ctx, 54, 592, 620, 360, 14);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.restore();

  // Header Badge: AREA STOCK YARD
  roundRect(ctx, 214, 578, 300, 28, 8);
  ctx.fillStyle = '#0f294a';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AREA STOCK YARD AGREGAT', 364, 597);

  // Bunker Helper
  const drawBunker = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    title: string,
    stockM3: number,
    isSand: boolean
  ) => {
    // Concrete Bunker Wall Shadows
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(bx + 8, by + 10, bw, bh);

    // Concrete U-Wall Frame
    ctx.fillStyle = '#64748b';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(bx + 8, by + 8, bw - 16, bh - 12);

    // Floor inside bunker
    ctx.fillStyle = isSand ? '#b59467' : '#6b7280';
    ctx.fillRect(bx + 12, by + 12, bw - 24, bh - 18);

    // Sculpted Multi-Ridge Material Mound (Top-down aerial shading)
    const cx = bx + bw / 2;
    const cy = by + bh * 0.48;
    const drawMound = (mx: number, my: number, rx: number, ry: number, c0: string, c1: string, c2: string) => {
      const mg = ctx.createRadialGradient(mx - rx * 0.28, my - ry * 0.28, rx * 0.1, mx, my, Math.max(rx, ry));
      mg.addColorStop(0, c0);
      mg.addColorStop(0.55, c1);
      mg.addColorStop(1, c2);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(mx, my, rx, ry, -0.18, 0, Math.PI * 2);
      ctx.fill();
    };

    if (isSand) {
      drawMound(cx - 38, cy - 18, 92, 68, '#f0d5a3', '#d4a668', '#986f3d');
      drawMound(cx + 38, cy + 8, 86, 62, '#edd09b', '#c9975a', '#8c6434');
      drawMound(cx, cy - 6, 72, 54, '#f5deb3', '#d8ab70', '#a67b45');
    } else {
      drawMound(cx - 36, cy - 16, 92, 66, '#a8b3c2', '#6e7b8c', '#374151');
      drawMound(cx + 38, cy + 10, 88, 60, '#9ca7b8', '#626f80', '#2d3748');
      drawMound(cx + 4, cy - 12, 74, 52, '#b4becb', '#768292', '#3f4a59');
    }

    // Granular speckles for crushed stone / sand texture
    for (let i = 0; i < 65; i++) {
      const px = bx + 26 + ((i * 53) % (bw - 52));
      const py = by + 26 + ((i * 41) % (bh - 80));
      ctx.fillStyle = isSand
        ? i % 2 === 0
          ? 'rgba(255,244,214,0.45)'
          : 'rgba(120,82,36,0.35)'
        : i % 2 === 0
        ? 'rgba(226,232,240,0.48)'
        : 'rgba(15,23,42,0.45)';
      ctx.fillRect(px, py, isSand ? 2 : 3, isSand ? 2 : 3);
    }

    // Hazard front strip
    ctx.save();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx, by + bh - 5, bw, 5);
    ctx.fillStyle = '#1e293b';
    for (let sx = bx; sx < bx + bw; sx += 24) {
      ctx.fillRect(sx, by + bh - 5, 12, 5);
    }
    ctx.restore();

    // Title Pill + Live Stock Readout
    roundRect(ctx, bx + 24, by + 16, bw - 48, 28, 7);
    ctx.fillStyle = '#0d3566';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, by + 35);

    roundRect(ctx, cx - 72, by + bh - 46, 144, 30, 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.strokeStyle = isSand ? '#f59e0b' : '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = isSand ? '#fde68a' : '#e2e8f0';
    ctx.font = '900 13px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${Math.round(stockM3).toLocaleString('id-ID')} m³`, cx, by + bh - 26);
  };

  drawBunker(72, 622, 280, 310, 'STOCK YARD PASIR', state.sandStockM3, true);
  drawBunker(376, 622, 280, 310, 'STOCK YARD BATU SPLIT', state.stoneStockM3, false);

  // Small animated Yellow Wheel Loader working in stock yard
  const l = state.loader;
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.rotate(l.angle);
  // Shadow
  ctx.fillStyle = 'rgba(15,23,42,0.35)';
  roundRect(ctx, -18, -11, 40, 26, 5);
  ctx.fill();
  // Tires
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-15, -14, 11, 5);
  ctx.fillRect(-15, 9, 11, 5);
  ctx.fillRect(4, -14, 11, 5);
  ctx.fillRect(4, 9, 11, 5);
  // Body
  ctx.fillStyle = '#eab308';
  roundRect(ctx, -18, -10, 32, 20, 4);
  ctx.fill();
  // Cab
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, -6, -7, 13, 14, 2);
  ctx.fill();
  // Bucket arm + bucket
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(14, -8, 9, 3);
  ctx.fillRect(14, 5, 9, 3);
  ctx.fillStyle = '#475569';
  roundRect(ctx, 21, -12, 8, 24, 2);
  ctx.fill();
  if (l.bucketLoad > 0.2) {
    ctx.fillStyle = l.targetYard === 'PASIR' ? '#d4a668' : '#768292';
    ctx.beginPath();
    ctx.ellipse(26, 0, 4, 9 * l.bucketLoad, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawParkingQueueZone(ctx: CanvasRenderingContext2D) {
  // Parking Pad Container
  roundRect(ctx, 706, 650, 1168, 304, 12);
  ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header Badge: 15 TRUCK MIXER QUEUE
  roundRect(ctx, 1110, 636, 360, 28, 8);
  ctx.fillStyle = '#0f294a';
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AREA PARKIR ANTREAN — 15 TRUCK MIXER', 1290, 655);

  // Draw 15 crisp diagonal numbered stalls
  PARKING_SLOTS.forEach((slot, idx) => {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.angle);

    // Asphalt stall surface
    ctx.fillStyle = '#475569';
    roundRect(ctx, -64, -25, 128, 50, 5);
    ctx.fill();

    // Painted yellow/white lines
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-64, -25, 128, 50);

    // Wheel stop bar
    ctx.fillStyle = '#facc15';
    ctx.fillRect(46, -18, 5, 36);

    // Stall number
    ctx.rotate(-slot.angle);
    ctx.fillStyle = 'rgba(248,250,252,0.78)';
    ctx.font = '900 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1).padStart(2, '0'), -22, 68);
    ctx.restore();
  });

  // Label along bottom of parking pad
  ctx.fillStyle = '#1e293b';
  ctx.font = '800 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SLOT 01 – 15  •  ARMADA OTOMATIS DIPANGGIL & KEMBALI MASUK KE SLOT PARKIR', 1290, 938);
}

function drawTopDownSilo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  level: number,
  num: number
) {
  // Cast shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.arc(x + 7, y + 8, r + 1, 0, Math.PI * 2);
  ctx.fill();

  // Metallic cylinder cap (aerial drone view)
  const capGrad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.12, x, y, r);
  capGrad.addColorStop(0, '#f8fafc');
  capGrad.addColorStop(0.65, '#cbd5e1');
  capGrad.addColorStop(1, '#64748b');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Blue outer identification ring
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(x, y, r - 2.5, 0, Math.PI * 2);
  ctx.stroke();

  // Yellow top safety guardrail ring
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.arc(x, y, r - 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Live cement level arc
  const lvlColor = level < 0.25 ? '#ef4444' : level < 0.5 ? '#f59e0b' : '#10b981';
  ctx.strokeStyle = lvlColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(x, y, r - 11.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.05, level));
  ctx.stroke();

  // Center hatch + silo number
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(x, y, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 9px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`S${num}`, x, y + 0.5);
  ctx.textBaseline = 'alphabetic';
}

function drawBatchingPlantBase(ctx: CanvasRenderingContext2D, plant: BatchingPlantSim) {
  const padW = 496;
  const padH = 294;
  const padX = plant.x - padW / 2;
  const padY = 82;

  // Foundation Pad
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(padX + 6, padY + 6, padW, padH);
  ctx.fillStyle = '#b9c4d1';
  ctx.fillRect(padX, padY, padW, padH);
  drawHazardBorder(ctx, padX + 2, padY + 2, padW - 4, padH - 4, 4);

  // Open Loading Bay Stop Box directly on the through-lane under the discharge chute
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillRect(plant.bayX - 58, plant.bayY - 24, 116, 48);
  ctx.strokeStyle = plant.rfidVerified ? '#10b981' : '#facc15';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 7]);
  ctx.strokeRect(plant.bayX - 58, plant.bayY - 24, 116, 48);
  ctx.restore();

  // Target cross beneath discharge chute aligned with truck rear hopper
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(plant.x, plant.bayY, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Aggregate Feeder Bins (Left side of plant pad)
  const binX = padX + 18;
  const binY = padY + 128;
  const binColors = ['#d4a668', '#c9975a', '#768292', '#64748b'];
  for (let i = 0; i < 4; i++) {
    const bx = binX + i * 32;
    ctx.fillStyle = '#334155';
    ctx.fillRect(bx, binY, 29, 76);
    ctx.fillStyle = binColors[i];
    ctx.fillRect(bx + 2, binY + 4, 25, 68);
  }
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 8px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BIN AGREGAT', binX + 62, binY + 90);

  // Inclined Conveyor Belt (Bins -> Mixer Tower)
  ctx.save();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(binX + 122, binY + 34);
  ctx.lineTo(plant.x - 44, plant.y + 180);
  ctx.stroke();

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 9;
  ctx.setLineDash([8, 10]);
  ctx.lineDashOffset = -plant.conveyorOffset;
  ctx.beginPath();
  ctx.moveTo(binX + 122, binY + 34);
  ctx.lineTo(plant.x - 44, plant.y + 180);
  ctx.stroke();
  ctx.restore();

  // Screw Conveyor pipes from 6 silos to mixer house
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  const siloGridStartX = plant.x + 84;
  const siloGridStartY = padY + 84;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const sx = siloGridStartX + col * 58;
      const sy = siloGridStartY + row * 62;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(plant.x, padY + 210);
      ctx.stroke();
    }
  }

  // 6 Cement Silos (3 x 2 neat industrial grid)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      const sx = siloGridStartX + col * 58;
      const sy = siloGridStartY + row * 62;
      drawTopDownSilo(ctx, sx, sy, 25, plant.siloLevels[idx], idx + 1);
    }
  }

  // Subtitle "6 SILO SEMEN"
  roundRect(ctx, siloGridStartX - 18, siloGridStartY + 102, 152, 18, 4);
  ctx.fillStyle = 'rgba(15,23,42,0.78)';
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 9.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('6 SILO SEMEN', siloGridStartX + 58, siloGridStartY + 114.5);
}

function drawBatchingPlantOverlay(ctx: CanvasRenderingContext2D, plant: BatchingPlantSim) {
  const padW = 496;
  const padX = plant.x - padW / 2;
  const padY = 82;

  // Enclosed Batching Plant Mixer Tower (berada di atas jalur sehingga seluruh bodi truk mixer terlihat utuh di bawah corong!)
  const towerX = plant.x - 58;
  const towerY = padY + 136; // y = 218
  const towerW = 116;
  const towerH = 132; // berakhir di y = 350

  // Drop shadow samping gedung tower
  ctx.fillStyle = 'rgba(15,23,42,0.34)';
  ctx.fillRect(towerX + 8, towerY + 10, towerW, towerH);

  const roofGrad = ctx.createLinearGradient(towerX, towerY, towerX + towerW, towerY + towerH);
  roofGrad.addColorStop(0, '#1e40af');
  roofGrad.addColorStop(0.5, '#2563eb');
  roofGrad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = roofGrad;
  roundRect(ctx, towerX, towerY, towerW, towerH, 6);
  ctx.fill();
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Corrugated metal roof ribs
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  for (let rx = towerX + 10; rx < towerX + towerW - 6; rx += 10) {
    ctx.beginPath();
    ctx.moveTo(rx, towerY + 4);
    ctx.lineTo(rx, towerY + towerH - 4);
    ctx.stroke();
  }

  // Overhead discharge chute arm reaching down directly above truck rear hopper
  const chuteTopY = towerY + towerH;
  const chuteEndY = plant.bayY - 8;
  ctx.fillStyle = '#334155';
  ctx.fillRect(plant.x - 16, chuteTopY - 4, 32, chuteEndY - chuteTopY + 4);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(plant.x - 16, chuteTopY - 4, 32, chuteEndY - chuteTopY + 4);

  // Chute nozzle
  ctx.fillStyle = plant.phase === 'LOADING' ? '#059669' : '#475569';
  ctx.beginPath();
  ctx.moveTo(plant.x - 18, chuteEndY - 6);
  ctx.lineTo(plant.x + 18, chuteEndY - 6);
  ctx.lineTo(plant.x + 11, chuteEndY + 8);
  ctx.lineTo(plant.x - 11, chuteEndY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Animated fresh concrete pour stream into truck hopper during LOADING
  if (plant.phase === 'LOADING') {
    ctx.save();
    const grad = ctx.createLinearGradient(plant.x - 8, chuteEndY, plant.x + 8, chuteEndY + 14);
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(0.5, '#cbd5e1');
    grad.addColorStop(1, '#64748b');
    ctx.fillStyle = grad;
    const wobble = Math.sin(plant.phaseElapsed * 24) * 2;
    ctx.beginPath();
    ctx.arc(plant.x + wobble * 0.4, chuteEndY + 10, 7 + Math.abs(wobble) * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Twin-shaft Mixer Active Ring inside roof view
  const mx = plant.x;
  const my = towerY + 62;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(mx, my, 27, 0, Math.PI * 2);
  ctx.fill();

  // Progress arc for mixing / loading
  const activePct = plant.phase === 'LOADING' ? plant.loadProgress : plant.mixProgress;
  const arcColor =
    plant.phase === 'LOADING'
      ? '#10b981'
      : plant.phase === 'WAITING_RFID'
      ? '#22d3ee'
      : plant.phase === 'PRE_START' || plant.phase === 'WAITING_TRUCK'
      ? '#f59e0b'
      : '#475569';
  ctx.strokeStyle = arcColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(mx, my, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, activePct));
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 10px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    plant.phase === 'LOADING'
      ? `${Math.round(plant.loadProgress * 100)}%`
      : plant.phase === 'IDLE'
      ? 'AUTO'
      : `${Math.round(plant.mixProgress * 100)}%`,
    mx,
    my + 1
  );
  ctx.textBaseline = 'alphabetic';

  // Alarm / Horn Soundwave Rings (Pre-start & Klakson Selesai Mixing)
  if (
    plant.hornPulse > 0.01 &&
    (plant.phase === 'PRE_START' ||
      plant.phase === 'WAITING_TRUCK' ||
      plant.phase === 'TICKET_PRINT')
  ) {
    const isFinishHorn = plant.phase === 'TICKET_PRINT';
    const r = 28 + plant.hornPulse * (isFinishHorn ? 68 : 56);
    ctx.strokeStyle = isFinishHorn
      ? `rgba(52, 211, 153, ${(1 - plant.hornPulse) * 0.92})`
      : `rgba(250, 204, 21, ${(1 - plant.hornPulse) * 0.85})`;
    ctx.lineWidth = isFinishHorn ? 4 : 3.5;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.stroke();

    // Label kecil "KLAKSON" di atas mixer agar sangat jelas saat presentasi
    roundRect(ctx, mx - 34, my - 56, 68, 16, 4);
    ctx.fillStyle = isFinishHorn ? 'rgba(6, 78, 59, 0.95)' : 'rgba(113, 63, 18, 0.95)';
    ctx.fill();
    ctx.strokeStyle = isFinishHorn ? '#34d399' : '#facc15';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = isFinishHorn ? '#a7f3d0' : '#fef08a';
    ctx.font = '900 8.5px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isFinishHorn ? 'KLAKSON ✓' : 'KLAKSON ♪', mx, my - 45);
  }

  // RFID Reader Pedestal / Kiosk beside protruding driver cab door (sisi kiri gerbang plant)
  const kx = plant.kioskX;
  const ky = plant.kioskY;
  // Base shadow
  ctx.fillStyle = 'rgba(15,23,42,0.35)';
  ctx.beginPath();
  ctx.arc(kx + 3, ky + 4, 14, 0, Math.PI * 2);
  ctx.fill();

  // Kiosk box
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, kx - 13, ky - 13, 26, 26, 5);
  ctx.fill();
  const kioskLed = plant.rfidVerified
    ? '#10b981'
    : plant.phase === 'WAITING_RFID' || plant.phase === 'WAITING_TRUCK' || plant.phase === 'PRE_START'
    ? Math.floor(plant.phaseElapsed * 5) % 2 === 0
      ? '#f59e0b'
      : '#22d3ee'
    : '#475569';
  ctx.strokeStyle = kioskLed;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = kioskLed;
  ctx.beginPath();
  ctx.arc(kx, ky - 2, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 6.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RFID', kx, ky + 10);

  // Expanding NFC / RFID Wireless Ripple Ring when driver taps card
  if (plant.rfidPulse > 0.02) {
    const rippleR = 14 + (1 - plant.rfidPulse) * 48;
    ctx.strokeStyle = `rgba(16, 185, 129, ${plant.rfidPulse})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(kx, ky, rippleR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Animated Driver stepping right out of the cab door to tap RFID card!
  if (plant.driverVisible) {
    const startX = plant.bayX + 36;
    const startY = plant.bayY + 14;
    const endX = kx - 12;
    const endY = ky - 2;
    const dx = startX + (endX - startX) * plant.driverProgress;
    const dy = startY + (endY - startY) * plant.driverProgress;

    // Driver shadow
    ctx.fillStyle = 'rgba(15,23,42,0.35)';
    ctx.beginPath();
    ctx.ellipse(dx + 2, dy + 4, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // High-vis vest shoulders
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.ellipse(dx, dy, 8.5, 6.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    // Safety helmet (yellow)
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(dx, dy - 1, 5, 0, Math.PI * 2);
    ctx.fill();
    // Glowing cyan RFID card extended toward reader
    if (plant.driverProgress > 0.6) {
      ctx.fillStyle = plant.driverTapping ? '#34d399' : '#22d3ee';
      ctx.fillRect(dx + 5, dy - 5, 9, 6);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(dx + 5, dy - 5, 9, 6);
    }
  }

  // Floating RFID Verified Card popup (di kanan tiang RFID agar tidak menutup truk)
  if (plant.rfidVerified && (plant.phase === 'WAITING_RFID' || plant.phase === 'LOADING' || plant.phase === 'PRE_START')) {
    const px = kx + 20;
    const py = ky - 18;
    roundRect(ctx, px, py, 164, 38, 8);
    ctx.fillStyle = 'rgba(6, 78, 59, 0.95)';
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ecfdf5';
    ctx.font = '900 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('RFID VALID ✓ AUTO', px + 10, py + 15);
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${plant.lastTruckPlate} • ${plant.lastDriverName.split(' ')[0]}`, px + 10, py + 30);
  }

  // Floating Auto Bukti Timbang Ticket popup (digeser ke kiri bawah agar tidak menutupi mixer & persen proses)
  if (plant.ticketPopupProgress > 0.05) {
    const lift = plant.ticketPopupProgress * 12;
    const tx = padX + 18;
    const ty = padY + 236 - lift;
    ctx.save();
    ctx.globalAlpha = Math.min(1, plant.ticketPopupProgress * 1.4);
    roundRect(ctx, tx, ty, 146, 52, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0d3566';
    ctx.font = '900 9.5px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('BUKTI TIMBANG ✓', tx + 9, ty + 15);
    ctx.fillStyle = '#334155';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${plant.recipeName} • ${plant.orderVolume} m³`, tx + 9, ty + 29);
    ctx.fillStyle = '#059669';
    ctx.fillText(`AUTO PRINT • ${plant.lastTruckPlate}`, tx + 9, ty + 43);
    ctx.restore();
  }

  // Floating Bold Navy Banner: BP#1 / BP#2 / BP#3 + Live Status Pill
  const badge = PHASE_BADGE[plant.phase];
  roundRect(ctx, plant.x - 165, padY - 12, 134, 38, 10);
  ctx.fillStyle = '#0d3566';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(plant.id, plant.x - 98, padY + 15);

  roundRect(ctx, plant.x - 20, padY - 6, 128, 28, 7);
  ctx.fillStyle = badge.bg;
  ctx.fill();
  ctx.strokeStyle = badge.dot;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = badge.dot;
  ctx.beginPath();
  ctx.arc(plant.x - 7, padY + 8, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = badge.fg;
  ctx.font = '900 10.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(badge.label, plant.x + 3, padY + 12);

  // Active order tag right beneath plant banner
  if (plant.phase !== 'IDLE') {
    roundRect(ctx, padX + 14, padY + 34, 214, plant.massLabel ? 54 : 44, 7);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = plant.orderSource === 'TELEGRAM' ? '#38bdf8' : '#a78bfa';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = plant.orderSource === 'TELEGRAM' ? '#7dd3fc' : '#c4b5fd';
    ctx.font = '900 9px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${plant.liveConnected ? 'LIVE ' : ''}ORDER ${plant.orderSource} • TANPA OPERATOR`,
      padX + 24,
      padY + 49
    );
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${plant.recipeName}  |  ${plant.orderVolume} m³  |  SL ${plant.orderSlump}`, padX + 24, padY + 65);
    if (plant.massLabel) {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 9.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(plant.massLabel, padX + 24, padY + 80);
    }
  } else {
    roundRect(ctx, padX + 14, padY + 34, 210, 26, 6);
    ctx.fillStyle = 'rgba(15,23,42,0.72)';
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`TRIP: ${plant.tripsCompleted}  •  ${plant.volumeCompleted.toFixed(0)} m³`, padX + 24, padY + 51);
  }
}

function drawMixerTruck(ctx: CanvasRenderingContext2D, truck: TruckSim) {
  ctx.save();
  ctx.translate(truck.x, truck.y);
  ctx.rotate(truck.angle);

  // Subtle RFID active glow underneath truck
  if (truck.rfidHighlight > 0.05) {
    ctx.save();
    ctx.strokeStyle = `rgba(16, 185, 129, ${truck.rfidHighlight * 0.9})`;
    ctx.lineWidth = 5;
    roundRect(ctx, -60, -24, 120, 48, 12);
    ctx.stroke();
    ctx.restore();
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  roundRect(ctx, -50, -14, 106, 36, 8);
  ctx.fill();

  // Headlight beams when moving
  if (truck.headlightsOn && truck.state !== 'AT_BAY') {
    const beam = ctx.createLinearGradient(52, 0, 118, 0);
    beam.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
    beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(52, -12);
    ctx.lineTo(118, -24);
    ctx.lineTo(118, 24);
    ctx.lineTo(52, 12);
    ctx.closePath();
    ctx.fill();
  }

  // Heavy tires
  ctx.fillStyle = '#0f172a';
  const wheels = [
    [-42, -19],
    [-25, -19],
    [32, -19],
    [-42, 14],
    [-25, 14],
    [32, 14],
  ];
  for (const [wx, wy] of wheels) {
    roundRect(ctx, wx, wy, 12, 5, 2);
    ctx.fill();
  }

  // Steel chassis frame
  ctx.fillStyle = '#334155';
  roundRect(ctx, -52, -13, 100, 26, 4);
  ctx.fill();

  // Rear discharge hopper
  ctx.fillStyle = '#475569';
  ctx.fillRect(-54, -9, 10, 18);

  // Rotating concrete mixer drum
  const drumGrad = ctx.createLinearGradient(0, -15, 0, 15);
  drumGrad.addColorStop(0, '#f8fafc');
  drumGrad.addColorStop(0.5, '#cbd5e1');
  drumGrad.addColorStop(1, '#64748b');
  ctx.fillStyle = drumGrad;
  ctx.beginPath();
  ctx.moveTo(-46, -10);
  ctx.quadraticCurveTo(-18, -17, 14, -14);
  ctx.lineTo(20, -10);
  ctx.lineTo(20, 10);
  ctx.lineTo(14, 14);
  ctx.quadraticCurveTo(-18, 17, -46, 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Animated diagonal helical stripes on mixer drum to convey rotation
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-46, -10);
  ctx.quadraticCurveTo(-18, -17, 14, -14);
  ctx.lineTo(20, -10);
  ctx.lineTo(20, 10);
  ctx.lineTo(14, 14);
  ctx.quadraticCurveTo(-18, 17, -46, 10);
  ctx.closePath();
  ctx.clip();

  ctx.strokeStyle = truck.drumStripeColor;
  ctx.lineWidth = 6;
  const stripeShift = ((truck.drumAngle * 9) % 24) - 12;
  for (let sx = -58; sx < 32; sx += 22) {
    ctx.beginPath();
    ctx.moveTo(sx + stripeShift, -18);
    ctx.lineTo(sx + 10 + stripeShift, 18);
    ctx.stroke();
  }
  ctx.restore();

  // Truck Cab (Front — bagian inilah yang menonjol terlihat di depan pintu plant!)
  ctx.fillStyle = truck.cabColor;
  roundRect(ctx, 22, -14, 30, 28, 6);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Spion samping kabin
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(36, -18, 6, 3);
  ctx.fillRect(36, 15, 6, 3);

  // Cab roof accent stripe
  ctx.fillStyle = truck.drumStripeColor;
  ctx.fillRect(25, -13, 6, 26);

  // Windshield glass
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, 41, -11, 8, 22, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(125,211,252,0.45)';
  ctx.fillRect(42, -9, 3, 18);

  // Front grille & bumper lights
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(50, -9, 2.5, 18);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(50.5, -12, 2, 3);
  ctx.fillRect(50.5, 9, 2, 3);

  ctx.restore();

  // Floating plate chip + loading progress bar untuk truk aktif
  if (truck.state !== 'PARKED') {
    const labelY = truck.state === 'AT_BAY' ? truck.y - 39 : truck.y + 24;
    if (truck.state === 'AT_BAY' && truck.fillLevel > 0) {
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      roundRect(ctx, truck.x - 32, labelY - 11, 64, 8, 3);
      ctx.fill();
      ctx.fillStyle = '#10b981';
      roundRect(ctx, truck.x - 31, labelY - 10, Math.max(4, 62 * truck.fillLevel), 6, 2);
      ctx.fill();
    }
    roundRect(ctx, truck.x - 42, labelY, 84, 17, 4);
    ctx.fillStyle = 'rgba(15,23,42,0.9)';
    ctx.fill();
    ctx.fillStyle = truck.rfidHighlight > 0.2 ? '#6ee7b7' : '#e2e8f0';
    ctx.font = '800 8.5px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(truck.plate, truck.x, labelY + 12);
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, state: YardSimulationState) {
  for (const p of state.particles) {
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCanvasOverlayHud(
  ctx: CanvasRenderingContext2D,
  state: YardSimulationState,
  showCaptions: boolean
) {
  // Subtle Top-Left Title Watermark (included in video recordings!)
  roundRect(ctx, 30, 16, 470, 42, 10);
  ctx.fillStyle = 'rgba(9, 17, 34, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = state.controlMode === 'LIVE_HMI' ? '#34d399' : '#38bdf8';
  ctx.font = '900 11px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    state.controlMode === 'LIVE_HMI'
      ? 'PT FARIKA RIAU PERKASA  •  TERHUBUNG LIVE HMI ●'
      : 'PT FARIKA RIAU PERKASA  •  SIMULASI PRESENTASI',
    46,
    33
  );
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('Operasional 3 Batching Plant Otomatis (Tanpa Operator + RFID)', 46, 50);

  // Subtle Top-Right Live Event Ticker
  const tickerW = 460;
  const tickerX = WORLD_W - tickerW - 30;
  roundRect(ctx, tickerX, 16, tickerW, 74, 10);
  ctx.fillStyle = 'rgba(9, 17, 34, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 9.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('LOG AKTIVITAS REAL-TIME (AUTO SYNC)', tickerX + 12, 32);

  state.events.slice(0, 3).forEach((ev, idx) => {
    const colorMap = {
      cyan: '#67e8f9',
      amber: '#fcd34d',
      emerald: '#6ee7b7',
      sky: '#93c5fd',
    };
    const ey = 48 + idx * 16;
    ctx.fillStyle = '#64748b';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(ev.timeText, tickerX + 12, ey);
    ctx.fillStyle = colorMap[ev.accent];
    ctx.font = '900 9px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(ev.plantId, tickerX + 66, ey);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 9.5px system-ui, sans-serif';
    const trimmed = ev.text.length > 47 ? `${ev.text.slice(0, 46)}…` : ev.text;
    ctx.fillText(trimmed, tickerX + 114, ey);
  });

  // Compact Presentation Metrics Ribbon (top-center)
  const parkedCount = state.trucks.filter((t) => t.state === 'PARKED').length;
  const awayCount = state.trucks.filter((t) => t.state === 'ON_DELIVERY').length;
  roundRect(ctx, 520, 16, 840, 42, 10);
  ctx.fillStyle = 'rgba(9, 17, 34, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const stats = [
    { label: 'PLANT AKTIF', value: '3 BP (18 SILO)', color: '#38bdf8' },
    { label: 'ANTREAN PARKIR', value: `${parkedCount}/15 UNIT`, color: '#fde047' },
    { label: 'DI PROYEK', value: `${awayCount} UNIT`, color: '#fb923c' },
    { label: 'TOTAL TRIP', value: `${state.totalTrips}`, color: '#f8fafc' },
    { label: 'TOTAL VOLUME', value: `${state.totalVolumeM3.toFixed(0)} m³`, color: '#6ee7b7' },
    { label: 'OPERATOR LOKAL', value: '0 ORANG', color: '#34d399' },
  ];
  stats.forEach((s, i) => {
    const sx = 594 + i * 138;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 8.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(s.label, sx, 31);
    ctx.fillStyle = s.color;
    ctx.font = '900 13px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(s.value, sx, 49);
  });

  // Optional Bottom Narration Caption Strip (ideal for boardroom video recording)
  if (showCaptions && state.activeCaption) {
    const barW = 1120;
    const barX = 32;
    const barY = WORLD_H - 58;
    const borderColor =
      state.activeCaptionAccent === 'emerald'
        ? '#10b981'
        : state.activeCaptionAccent === 'amber'
        ? '#f59e0b'
        : '#38bdf8';
    roundRect(ctx, barX, barY, barW, 42, 10);
    ctx.fillStyle = 'rgba(9, 17, 34, 0.9)';
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = borderColor;
    ctx.beginPath();
    ctx.arc(barX + 20, barY + 21, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(state.activeCaption, barX + 36, barY + 26);
  }
}

export function renderYardScene(
  ctx: CanvasRenderingContext2D,
  state: YardSimulationState,
  opts: RenderOptions
) {
  ctx.save();
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);

  // Camera zoom / focus transform
  const zoom = opts.cameraZoom || 1;
  ctx.translate(WORLD_W / 2, WORLD_H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-opts.cameraCenterX, -opts.cameraCenterY);

  drawBackgroundYard(ctx);
  drawStockYards(ctx, state);
  drawParkingQueueZone(ctx);

  // Layer 1: Lantai fondasi, marka loading bay, bin agregat, konveyor, dan 6 silo
  for (const plant of state.plants) {
    drawBatchingPlantBase(ctx, plant);
  }

  // Layer 2: Truk parkir
  for (const truck of state.trucks) {
    if (truck.state === 'PARKED') {
      drawMixerTruck(ctx, truck);
    }
  }

  // Layer 3: Truk bergerak & yang sedang loading di bawah corong terbuka (seluruh bodi terlihat jelas)
  for (const truck of state.trucks) {
    if (truck.state !== 'PARKED' && truck.state !== 'ON_DELIVERY') {
      drawMixerTruck(ctx, truck);
    }
  }

  // Layer 4: Tower mixer, corong curah terbuka + aliran beton, tiang RFID, sopir & pop-up
  for (const plant of state.plants) {
    drawBatchingPlantOverlay(ctx, plant);
  }

  // Layer 5: Partikel percikan beton segar di hopper
  drawParticles(ctx, state);

  ctx.restore();

  // Screen-space executive overlay HUD & subtitle caption (captured in video!)
  drawCanvasOverlayHud(ctx, state, opts.showCaptions);
}
