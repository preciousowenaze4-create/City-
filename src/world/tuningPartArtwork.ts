/**
 * Procedural metallic studio PNG renderer for Engine swaps and Performance parts.
 * Cached in-memory so tuning cards render immediately at 0ms latency with zero external requests.
 */

const ART_CACHE = new Map<string, string>();

function makeCanvas(w = 180, h = 160): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function drawStudioPlinth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w * 0.5;
  const topY = h * 0.67;
  const halfW = w * 0.36;
  const depthY = h * 0.13;
  const slabH = 11;

  // Ground contact shadow
  ctx.save();
  const shadow = ctx.createRadialGradient(cx, topY + depthY + 12, 8, cx, topY + depthY + 12, halfW * 1.25);
  shadow.addColorStop(0, 'rgba(0,0,0,0.68)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, topY + depthY + 12, halfW * 1.18, depthY * 1.15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Isometric diamond/square top face
  const topGrad = ctx.createLinearGradient(cx - halfW, topY - depthY, cx + halfW, topY + depthY);
  topGrad.addColorStop(0, '#505968');
  topGrad.addColorStop(0.5, '#343b46');
  topGrad.addColorStop(1, '#232830');

  ctx.beginPath();
  ctx.moveTo(cx, topY - depthY);
  ctx.lineTo(cx + halfW, topY);
  ctx.lineTo(cx, topY + depthY);
  ctx.lineTo(cx - halfW, topY);
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.stroke();

  // Left front bevel
  ctx.beginPath();
  ctx.moveTo(cx - halfW, topY);
  ctx.lineTo(cx, topY + depthY);
  ctx.lineTo(cx, topY + depthY + slabH);
  ctx.lineTo(cx - halfW, topY + slabH);
  ctx.closePath();
  ctx.fillStyle = '#1b2028';
  ctx.fill();

  // Right front bevel
  ctx.beginPath();
  ctx.moveTo(cx + halfW, topY);
  ctx.lineTo(cx, topY + depthY);
  ctx.lineTo(cx, topY + depthY + slabH);
  ctx.lineTo(cx + halfW, topY + slabH);
  ctx.closePath();
  ctx.fillStyle = '#12161c';
  ctx.fill();

  ctx.restore();
}

function drawTurboSnail(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  angleOffset = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleOffset);

  // Rear iron exhaust snail
  ctx.beginPath();
  ctx.arc(r * 0.34, r * 0.14, r * 0.68, 0, Math.PI * 2);
  const ironGrad = ctx.createRadialGradient(r * 0.25, 0, 2, r * 0.34, r * 0.14, r * 0.72);
  ironGrad.addColorStop(0, '#64748b');
  ironGrad.addColorStop(0.55, '#334155');
  ironGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = ironGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Center cartridge & flange
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-r * 0.1, -r * 0.22, r * 0.38, r * 0.44);

  // Discharge outlet neck
  ctx.beginPath();
  ctx.roundRect(-r * 0.92, -r * 0.96, r * 0.56, r * 0.72, 4);
  const neckGrad = ctx.createLinearGradient(-r, -r, -r * 0.3, -r * 0.3);
  neckGrad.addColorStop(0, '#f8fafc');
  neckGrad.addColorStop(0.5, '#94a3b8');
  neckGrad.addColorStop(1, '#334155');
  ctx.fillStyle = neckGrad;
  ctx.fill();

  // Main polished aluminum compressor snail
  const compGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.15, r * 0.1, -r * 0.18, 0, r * 0.92);
  compGrad.addColorStop(0, '#ffffff');
  compGrad.addColorStop(0.32, '#cbd5e1');
  compGrad.addColorStop(0.75, '#64748b');
  compGrad.addColorStop(1, '#1e293b');
  ctx.beginPath();
  ctx.arc(-r * 0.18, 0.04 * r, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = compGrad;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();

  // Inlet throat
  ctx.beginPath();
  ctx.arc(-r * 0.24, 0.05 * r, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  // Compressor wheel blades
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, 0.05 * r);
    ctx.lineTo(
      -r * 0.24 + Math.cos(a) * r * 0.36,
      0.05 * r + Math.sin(a) * r * 0.36,
    );
    ctx.stroke();
  }
  // Nut center
  ctx.beginPath();
  ctx.arc(-r * 0.24, 0.05 * r, r * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  ctx.restore();
}

function drawEngineArtwork(ctx: CanvasRenderingContext2D, id: string, w: number, h: number): void {
  const cx = w * 0.5;
  const cy = h * 0.56;

  // Ground shadow
  const sh = ctx.createRadialGradient(cx, cy + 44, 6, cx, cy + 44, 58);
  sh.addColorStop(0, 'rgba(0,0,0,0.72)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 44, 58, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  const isInline = id.startsWith('i4') || id.startsWith('i6');
  const isV10 = id.startsWith('v10');
  const isV12 = id.startsWith('v12');
  const isHemi = id === 'v8_50_hemi';
  const isSupercharged = id === 'v6_38_supercharged';
  const isTwinTurbo = id.includes('turbo') || id.includes('biturbo');

  // Engine block & oil pan sump base
  ctx.save();
  const blockGrad = ctx.createLinearGradient(cx - 42, cy - 20, cx + 42, cy + 36);
  blockGrad.addColorStop(0, '#64748b');
  blockGrad.addColorStop(0.5, '#334155');
  blockGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = blockGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 38, cy - 6, 76, 44, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Oil pan bottom ribs
  ctx.fillStyle = '#0b0f17';
  ctx.beginPath();
  ctx.roundRect(cx - 30, cy + 28, 60, 14, 4);
  ctx.fill();

  // Exhaust header tubes (swept chrome pipes on side/bottom)
  const pipeCount = isV12 ? 6 : isV10 ? 5 : id.startsWith('v8') ? 4 : isInline ? 4 : 3;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < pipeCount; i++) {
    const px = cx - 28 + (i * 56) / Math.max(1, pipeCount - 1);
    ctx.beginPath();
    ctx.moveTo(px * 0.35 + cx * 0.65 + (i - pipeCount * 0.5) * 9, cy + 2);
    ctx.quadraticCurveTo(
      cx + 22 + i * 3,
      cy + 14,
      cx + 34 + (i % 2) * 4,
      cy + 28,
    );
    ctx.stroke();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4.2;
  }

  if (isInline) {
    // Tall angled Inline-4 / Inline-6 valve cover
    const coverLen = id.startsWith('i6') ? 76 : 62;
    const coverGrad = ctx.createLinearGradient(cx - 38, cy - 42, cx + 38, cy);
    coverGrad.addColorStop(0, id === 'i6_25_twincam' ? '#1e293b' : '#f1f5f9');
    coverGrad.addColorStop(0.55, id === 'i6_25_twincam' ? '#475569' : '#94a3b8');
    coverGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = coverGrad;
    ctx.beginPath();
    ctx.roundRect(cx - coverLen * 0.5, cy - 38, coverLen, 28, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Cam gear cover / timing front pulleys
    for (let p = 0; p < 3; p++) {
      const py = cy - 10 + p * 14;
      const px = cx - 24 + p * 6;
      ctx.beginPath();
      ctx.arc(px, py, p === 1 ? 9 : 7, 0, Math.PI * 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
    }

    // Coil pack ribs on top
    ctx.strokeStyle = id === 'i6_25_twincam' ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - coverLen * 0.34, cy - 24);
    ctx.lineTo(cx + coverLen * 0.34, cy - 24);
    ctx.stroke();
  } else {
    // V-Bank Cylinder Heads (Left + Right angled valve covers)
    const bankColorTop = isV12
      ? '#facc15'
      : isV10
        ? '#dc2626'
        : id === 'v6_30_twinturbo'
          ? '#ef4444'
          : id === 'v8_40_biturbo'
            ? '#1e293b'
            : '#334155';
    const bankColorBot = isV12 ? '#854d0e' : '#0f172a';

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * 24, cy - 18);
      ctx.rotate(side * 0.42);
      const bGrad = ctx.createLinearGradient(-22, -12, 22, 12);
      bGrad.addColorStop(0, bankColorTop);
      bGrad.addColorStop(1, bankColorBot);
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.roundRect(-24, -13, 48, 24, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Fin details
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      for (let f = -14; f <= 14; f += 7) {
        ctx.beginPath();
        ctx.moveTo(f, -9);
        ctx.lineTo(f, 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Center Intake Plenum / Supercharger / HEMI Blower
    if (isHemi) {
      // Classic HEMI Blower + Bug-catcher scoop
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.roundRect(cx - 24, cy - 42, 48, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(cx - 18, cy - 58, 36, 17, 5);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Twin red butterflies
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx - 7, cy - 50, 4.5, 0, Math.PI * 2);
      ctx.arc(cx + 7, cy - 50, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (isSupercharged) {
      // Ribbed Roots Supercharger
      const scGrad = ctx.createLinearGradient(cx - 22, cy - 50, cx + 22, cy - 18);
      scGrad.addColorStop(0, '#f8fafc');
      scGrad.addColorStop(0.5, '#94a3b8');
      scGrad.addColorStop(1, '#334155');
      ctx.fillStyle = scGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 24, cy - 46, 48, 24, 6);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Snout pulley
      ctx.beginPath();
      ctx.arc(cx - 24, cy - 34, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else {
      // Modern carbon/alloy twin-plenum cover
      const plGrad = ctx.createLinearGradient(cx - 24, cy - 42, cx + 24, cy - 12);
      plGrad.addColorStop(0, '#475569');
      plGrad.addColorStop(0.5, '#1e293b');
      plGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = plGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 24, cy - 39, 48, 22, 6);
      ctx.fill();
      ctx.strokeStyle = id === 'v8_40_biturbo' ? '#f97316' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Front-mounted Turbos if turbocharged engine
  if (isTwinTurbo) {
    if (id === 'i4_20_turbo') {
      drawTurboSnail(ctx, cx - 28, cy + 4, 15, -0.2);
    } else {
      drawTurboSnail(ctx, cx - 26, cy + 6, 15, -0.15);
      drawTurboSnail(ctx, cx + 26, cy + 6, 15, 0.25);
    }
  }

  // Lower harmonic crank pulley
  ctx.beginPath();
  ctx.arc(cx, cy + 16, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + 16, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#94a3b8';
  ctx.fill();

  ctx.restore();
}

function drawTyreOnPlinth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  variant: 'offroad' | 'touring' | 'sport' | 'semislick',
): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.45;
  const rx = variant === 'offroad' ? 35 : 32;
  const ry = variant === 'offroad' ? 40 : 38;

  ctx.save();
  // Tyre carcass
  const rubberGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  rubberGrad.addColorStop(0, '#333a44');
  rubberGrad.addColorStop(0.5, '#191d23');
  rubberGrad.addColorStop(1, '#090b0f');

  // Sidewall cylinder depth
  ctx.fillStyle = '#11151b';
  ctx.beginPath();
  ctx.ellipse(cx + 8, cy + 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rubberGrad;
  ctx.beginPath();
  ctx.ellipse(cx - 4, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Tread blocks across shoulder
  ctx.strokeStyle = variant === 'offroad' ? '#05070a' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = variant === 'offroad' ? 3.2 : 1.6;
  const steps = variant === 'offroad' ? 14 : variant === 'semislick' ? 5 : 12;
  for (let i = 0; i < steps; i++) {
    const ang = -1.2 + (i / steps) * 2.4;
    const tx = cx + 8 + Math.cos(ang) * (rx * 0.94);
    const ty = cy + Math.sin(ang) * (ry * 0.94);
    ctx.beginPath();
    ctx.moveTo(tx - 9, ty - 2);
    ctx.lineTo(tx + 3, ty + 2);
    ctx.stroke();
  }

  // Alloy wheel center
  const rimRx = rx * (variant === 'offroad' ? 0.52 : 0.62);
  const rimRy = ry * (variant === 'offroad' ? 0.52 : 0.62);
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy, rimRx, rimRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = variant === 'semislick' ? '#b45309' : '#64748b';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = variant === 'semislick' ? '#fde047' : '#e2e8f0';
  ctx.stroke();

  // Inner dark rotor shadow + spokes
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy, rimRx * 0.78, rimRy * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  const spokeCount = variant === 'offroad' ? 6 : variant === 'sport' ? 5 : 7;
  ctx.strokeStyle = variant === 'semislick' ? '#facc15' : '#cbd5e1';
  ctx.lineWidth = variant === 'offroad' ? 3.2 : 2.2;
  for (let s = 0; s < spokeCount; s++) {
    const a = (s / spokeCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy);
    ctx.lineTo(
      cx - 5 + Math.cos(a) * rimRx * 0.85,
      cy + Math.sin(a) * rimRy * 0.85,
    );
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy, 4.5, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();
  ctx.restore();
}

function drawExhaustOnPlinth(ctx: CanvasRenderingContext2D, w: number, h: number, race: boolean): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.48;

  ctx.save();
  // Inlet Y-pipes
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy - 22);
  ctx.lineTo(cx - 16, cy - 8);
  ctx.moveTo(cx - 34, cy - 8);
  ctx.lineTo(cx - 16, cy - 2);
  ctx.stroke();

  // Stainless muffler box
  ctx.translate(cx - 2, cy - 2);
  ctx.rotate(0.28);
  const canGrad = ctx.createLinearGradient(-22, -16, 22, 16);
  canGrad.addColorStop(0, '#f8fafc');
  canGrad.addColorStop(0.5, '#94a3b8');
  canGrad.addColorStop(1, '#334155');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.roundRect(-22, -14, 42, 26, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Dual burnt titanium tailpipes
  const tipCount = race ? 2 : 2;
  for (let i = 0; i < tipCount; i++) {
    const ty = -8 + i * 14;
    const tipGrad = ctx.createLinearGradient(18, ty, 42, ty);
    tipGrad.addColorStop(0, '#cbd5e1');
    tipGrad.addColorStop(0.65, race ? '#60a5fa' : '#94a3b8');
    tipGrad.addColorStop(1, race ? '#3b82f6' : '#475569');
    ctx.fillStyle = tipGrad;
    ctx.beginPath();
    ctx.roundRect(18, ty - 5, 22, 10, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(40, ty, 2.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#090d16';
    ctx.fill();
    ctx.strokeStyle = race ? '#93c5fd' : '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrakeOnPlinth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.45;

  ctx.save();
  // Cross-drilled rotor disc
  const rotorGrad = ctx.createRadialGradient(cx - 10, cy - 10, 6, cx, cy, 36);
  rotorGrad.addColorStop(0, '#f8fafc');
  rotorGrad.addColorStop(0.6, '#94a3b8');
  rotorGrad.addColorStop(1, '#475569');
  ctx.beginPath();
  ctx.arc(cx - 4, cy, 34, 0, Math.PI * 2);
  ctx.fillStyle = rotorGrad;
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Drilling holes
  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < 10; r++) {
    const a = (r / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx - 4 + Math.cos(a) * 24, cy + Math.sin(a) * 24, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - 4 + Math.cos(a + 0.25) * 18, cy + Math.sin(a + 0.25) * 18, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Center hat
  ctx.beginPath();
  ctx.arc(cx - 4, cy, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Iconic Red 6-Pot Caliper
  ctx.save();
  ctx.translate(cx + 22, cy - 4);
  ctx.rotate(0.25);
  const calGrad = ctx.createLinearGradient(-10, -22, 10, 22);
  calGrad.addColorStop(0, '#ef4444');
  calGrad.addColorStop(1, '#991b1b');
  ctx.fillStyle = calGrad;
  ctx.beginPath();
  ctx.roundRect(-10, -23, 19, 44, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('6-POT', 0, 2);
  ctx.restore();

  ctx.restore();
}

function drawEcuOnPlinth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.47;

  ctx.save();
  // Billet black/green-glow ECU hardware module
  const ecuGrad = ctx.createLinearGradient(cx - 32, cy - 26, cx + 32, cy + 26);
  ecuGrad.addColorStop(0, '#334155');
  ecuGrad.addColorStop(0.5, '#1e293b');
  ecuGrad.addColorStop(1, '#090d16');
  ctx.fillStyle = ecuGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 32, cy - 24, 64, 44, 6);
  ctx.fill();
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Cooling fins
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  for (let x = cx - 24; x <= cx + 24; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, cy - 21);
    ctx.lineTo(x, cy - 12);
    ctx.stroke();
  }

  // Dyno map waveform inside ECU screen
  ctx.fillStyle = '#05080f';
  ctx.beginPath();
  ctx.roundRect(cx - 24, cy - 8, 48, 22, 3);
  ctx.fill();
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 20, cy + 10);
  ctx.quadraticCurveTo(cx - 4, cy + 4, cx + 8, cy - 3);
  ctx.lineTo(cx + 20, cy - 4);
  ctx.stroke();

  // Gold connector pins along bottom
  ctx.fillStyle = '#facc15';
  for (let p = -18; p <= 18; p += 6) {
    ctx.fillRect(cx + p - 1.5, cy + 20, 3, 5);
  }
  ctx.restore();
}

function drawIntercoolerOnPlinth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.47;

  ctx.save();
  // Aluminum bar & plate core
  const icGrad = ctx.createLinearGradient(cx - 36, cy - 20, cx + 36, cy + 20);
  icGrad.addColorStop(0, '#f8fafc');
  icGrad.addColorStop(0.5, '#94a3b8');
  icGrad.addColorStop(1, '#475569');
  ctx.fillStyle = icGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 32, cy - 18, 64, 34, 4);
  ctx.fill();

  // Core fin lines
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  for (let y = cy - 14; y <= cy + 12; y += 5) {
    ctx.beginPath();
    ctx.moveTo(cx - 28, y);
    ctx.lineTo(cx + 28, y);
    ctx.stroke();
  }

  // Left & Right cast end tanks & inlet/outlet necks
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(cx - 42, cy - 16, 11, 30, 3);
  ctx.roundRect(cx + 31, cy - 16, 11, 30, 3);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx - 48, cy + 3, 7, 8);
  ctx.fillRect(cx + 41, cy + 3, 7, 8);
  ctx.restore();
}

function drawGearboxOnPlinth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStudioPlinth(ctx, w, h);
  const cx = w * 0.5;
  const cy = h * 0.48;

  ctx.save();
  // Bellhousing left
  const bellGrad = ctx.createLinearGradient(cx - 42, cy - 24, cx - 10, cy + 24);
  bellGrad.addColorStop(0, '#e2e8f0');
  bellGrad.addColorStop(1, '#475569');
  ctx.fillStyle = bellGrad;
  ctx.beginPath();
  ctx.ellipse(cx - 24, cy, 18, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - 26, cy, 10, 16, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Cutaway gearbox case showing vibrant helical gears inside
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.roundRect(cx - 14, cy - 20, 52, 36, 6);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(cx - 10, cy - 15, 44, 24, 4);
  ctx.fill();

  // Green & Gold racing gear stacks
  const gearCols = ['#4ade80', '#facc15', '#38bdf8', '#f97316'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = gearCols[i];
    ctx.fillRect(cx - 6 + i * 10, cy - 12, 6, 18);
  }
  ctx.restore();
}

export function getTuningPartArtworkUrl(artKey: string): string {
  const existing = ART_CACHE.get(artKey);
  if (existing) return existing;

  const pair = makeCanvas(180, 156);
  if (!pair) return '';
  const [canvas, ctx] = pair;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  if (
    artKey.startsWith('i4') ||
    artKey.startsWith('i6') ||
    artKey.startsWith('v6') ||
    artKey.startsWith('v8') ||
    artKey.startsWith('v10') ||
    artKey.startsWith('v12')
  ) {
    drawEngineArtwork(ctx, artKey, w, h);
  } else if (artKey === 'turbo_1') {
    drawStudioPlinth(ctx, w, h);
    drawTurboSnail(ctx, w * 0.52, h * 0.47, 29, 0);
  } else if (artKey === 'turbo_2') {
    drawStudioPlinth(ctx, w, h);
    drawTurboSnail(ctx, w * 0.39, h * 0.44, 21, -0.1);
    drawTurboSnail(ctx, w * 0.63, h * 0.50, 21, 0.15);
  } else if (artKey === 'turbo_3') {
    drawStudioPlinth(ctx, w, h);
    drawTurboSnail(ctx, w * 0.50, h * 0.33, 18, 0.05);
    drawTurboSnail(ctx, w * 0.37, h * 0.51, 18, -0.15);
    drawTurboSnail(ctx, w * 0.63, h * 0.52, 18, 0.18);
  } else if (artKey === 'tyre_offroad') {
    drawTyreOnPlinth(ctx, w, h, 'offroad');
  } else if (artKey === 'tyre_touring') {
    drawTyreOnPlinth(ctx, w, h, 'touring');
  } else if (artKey === 'tyre_sport') {
    drawTyreOnPlinth(ctx, w, h, 'sport');
  } else if (artKey === 'tyre_semislick') {
    drawTyreOnPlinth(ctx, w, h, 'semislick');
  } else if (artKey === 'exhaust_1') {
    drawExhaustOnPlinth(ctx, w, h, false);
  } else if (artKey === 'exhaust_2') {
    drawExhaustOnPlinth(ctx, w, h, true);
  } else if (artKey === 'ecu_1') {
    drawEcuOnPlinth(ctx, w, h);
  } else if (artKey === 'brake_1' || artKey === 'brake_2') {
    drawBrakeOnPlinth(ctx, w, h);
  } else if (artKey === 'intercooler_1') {
    drawIntercoolerOnPlinth(ctx, w, h);
  } else if (artKey === 'gearbox_1') {
    drawGearboxOnPlinth(ctx, w, h);
  } else {
    drawEngineArtwork(ctx, 'v8_40_biturbo', w, h);
  }

  const url = canvas.toDataURL('image/png');
  ART_CACHE.set(artKey, url);
  return url;
}
