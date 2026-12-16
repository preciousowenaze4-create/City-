import type { VehicleVinylLayer } from './garageVehicles';

export interface VinylShapeDefinition {
  id: string;
  label: string;
  category: 'shapes' | 'stripes' | 'badges';
  defaultColor?: string;
}

export const VINYL_SHAPES: readonly VinylShapeDefinition[] = [
  { id: 'square', label: 'Square', category: 'shapes' },
  { id: 'letter_t', label: 'Letter T', category: 'badges' },
  { id: 'smiley', label: 'Smiley', category: 'badges' },
  { id: 'fish', label: 'Fish', category: 'badges' },
  { id: 'parallelogram', label: 'Slant', category: 'shapes' },
  { id: 'pentagon', label: 'Pentagon', category: 'shapes' },
  { id: 'diamond', label: 'Diamond', category: 'shapes' },
  { id: 'house_pentagon', label: 'Shield', category: 'shapes' },
  { id: 'wave_flag', label: 'Banner', category: 'stripes' },
  { id: 'teardrop', label: 'Drop', category: 'shapes' },
  { id: 'sunburst', label: 'Sunburst', category: 'badges' },
  { id: 'ring', label: 'Ring', category: 'shapes' },
  { id: 'chevron', label: 'Chevron', category: 'stripes' },
  { id: 'flame_arrow', label: 'Spear', category: 'stripes' },
  { id: 'm_stripes', label: 'M Stripes', category: 'stripes', defaultColor: '#2563eb' },
  { id: 'twin_stripe', label: 'Twin Stripe', category: 'stripes' },
  { id: 'star', label: 'Star', category: 'badges' },
  { id: 'lightning', label: 'Bolt', category: 'badges' },
  { id: 'crown', label: 'Crown', category: 'badges' },
] as const;

export function drawVinylShapeOnCanvas(
  ctx: CanvasRenderingContext2D,
  shapeId: string,
  size: number,
  colorHex = '#ffffff',
): void {
  const half = size * 0.5;
  const r = size * 0.38;
  ctx.save();
  ctx.fillStyle = colorHex;
  ctx.strokeStyle = colorHex;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (shapeId) {
    case 'square': {
      ctx.fillRect(-r, -r, r * 2, r * 2);
      break;
    }
    case 'letter_t': {
      ctx.transform(1, 0, -0.18, 1, 0, 0);
      ctx.font = `900 ${Math.round(size * 0.78)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('T', 0, size * 0.03);
      break;
    }
    case 'smiley': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(-r * 0.34, -r * 0.24, r * 0.14, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 0.24, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = r * 0.15;
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 0.52, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      break;
    }
    case 'fish': {
      ctx.beginPath();
      ctx.ellipse(-r * 0.12, 0, r * 0.72, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.45, 0);
      ctx.lineTo(r * 1.02, -r * 0.48);
      ctx.lineTo(r * 1.02, r * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.4);
      ctx.lineTo(r * 0.08, -r * 0.85);
      ctx.lineTo(r * 0.32, -r * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(-r * 0.52, -r * 0.12, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'parallelogram': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.92);
      ctx.lineTo(r * 0.92, -r * 0.92);
      ctx.lineTo(r * 0.48, r * 0.92);
      ctx.lineTo(-r * 0.92, r * 0.92);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'pentagon': {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const px = Math.cos(a) * r * 1.04;
        const py = Math.sin(a) * r * 1.04;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'diamond': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05);
      ctx.lineTo(r * 1.05, 0);
      ctx.lineTo(0, r * 1.05);
      ctx.lineTo(-r * 1.05, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'house_pentagon': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.92, -r * 0.82);
      ctx.lineTo(r * 0.22, -r * 0.82);
      ctx.lineTo(r * 0.96, 0);
      ctx.lineTo(r * 0.22, r * 0.82);
      ctx.lineTo(-r * 0.92, r * 0.82);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'wave_flag': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, -r * 0.65);
      ctx.bezierCurveTo(-r * 0.3, -r * 1.15, r * 0.3, -r * 0.15, r * 0.95, -r * 0.65);
      ctx.lineTo(r * 0.95, r * 0.65);
      ctx.bezierCurveTo(r * 0.3, r * 1.15, -r * 0.3, r * 0.15, -r * 0.95, r * 0.65);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'teardrop': {
      ctx.beginPath();
      ctx.moveTo(r * 1.05, 0);
      ctx.bezierCurveTo(r * 0.35, -r * 0.22, 0, -r * 0.98, -r * 0.45, -r * 0.86);
      ctx.arc(-r * 0.32, 0, r * 0.86, -Math.PI * 0.56, Math.PI * 0.56, true);
      ctx.bezierCurveTo(0, r * 0.98, r * 0.35, r * 0.22, r * 1.05, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'sunburst': {
      const spikes = 10;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r * 1.06 : r * 0.62;
        const a = -Math.PI / 2 + (i * Math.PI) / spikes;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'ring': {
      ctx.lineWidth = r * 0.44;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'chevron': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.9);
      ctx.lineTo(r * 0.05, -r * 0.9);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(r * 0.05, r * 0.9);
      ctx.lineTo(-r * 0.85, r * 0.9);
      ctx.lineTo(-r * 0.05, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'flame_arrow': {
      ctx.beginPath();
      ctx.moveTo(r * 0.95, -r * 0.95);
      ctx.lineTo(r * 0.95, r * 0.95);
      ctx.lineTo(-r * 0.95, r * 0.08);
      ctx.quadraticCurveTo(0, -r * 0.25, r * 0.95, -r * 0.95);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'm_stripes': {
      const stripeW = r * 0.36;
      const gap = r * 0.14;
      const colors =
        colorHex.toLowerCase() === '#ffffff'
          ? ['#38bdf8', '#1d4ed8', '#dc2626']
          : [colorHex, '#1d4ed8', '#ef4444'];
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = colors[i + 1];
        const xOff = i * (stripeW + gap);
        ctx.beginPath();
        ctx.moveTo(xOff - stripeW * 0.2, -r * 1.0);
        ctx.lineTo(xOff + stripeW * 0.8, -r * 1.0);
        ctx.lineTo(xOff + stripeW * 0.15, r * 1.0);
        ctx.lineTo(xOff - stripeW * 0.85, r * 1.0);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'twin_stripe': {
      const w = r * 0.42;
      ctx.fillRect(-w * 1.35, -half * 0.95, w, size * 0.95);
      ctx.fillRect(w * 0.35, -half * 0.95, w, size * 0.95);
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r * 1.05 : r * 0.44;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'lightning': {
      ctx.beginPath();
      ctx.moveTo(r * 0.18, -r * 1.05);
      ctx.lineTo(-r * 0.62, r * 0.08);
      ctx.lineTo(-r * 0.02, r * 0.08);
      ctx.lineTo(-r * 0.28, r * 1.05);
      ctx.lineTo(r * 0.64, -r * 0.1);
      ctx.lineTo(r * 0.02, -r * 0.1);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.92, r * 0.65);
      ctx.lineTo(-r * 1.0, -r * 0.45);
      ctx.lineTo(-r * 0.42, r * 0.08);
      ctx.lineTo(0, -r * 0.72);
      ctx.lineTo(r * 0.42, r * 0.08);
      ctx.lineTo(r * 1.0, -r * 0.45);
      ctx.lineTo(r * 0.92, r * 0.65);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default: {
      ctx.fillRect(-r, -r, r * 2, r * 2);
      break;
    }
  }
  ctx.restore();
}

/**
 * Renders up to 10 vinyl layers into a 2x2 packed 1024x1024 transparent RGBA atlas:
 *   Top-Left  (0, 0, 512, 512):   side_both (doors & fenders)
 *   Top-Right (512, 0, 512, 512): top (hood, roof & trunk top)
 *   Bot-Left  (0, 512, 512, 512): front bumper & grille area
 *   Bot-Right (512, 512, 512, 512): rear bumper & trunk face
 */
export function renderVinylAtlasCanvas(
  canvas: HTMLCanvasElement,
  vinyls: readonly VehicleVinylLayer[],
): void {
  const size = 1024;
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  if (!vinyls || vinyls.length === 0) return;

  const qSize = 512;
  const offscreen = document.createElement('canvas');
  offscreen.width = 256;
  offscreen.height = 256;
  const oCtx = offscreen.getContext('2d');
  if (!oCtx) return;

  const quadOrigin: Record<VehicleVinylLayer['side'], { ox: number; oy: number }> = {
    side_both: { ox: 0, oy: 0 },
    top: { ox: qSize, oy: 0 },
    front: { ox: 0, oy: qSize },
    rear: { ox: qSize, oy: qSize },
  };

  for (let i = 0; i < vinyls.length; i++) {
    const layer = vinyls[i];
    const origin = quadOrigin[layer.side] ?? quadOrigin.side_both;

    // Render decal cleanly onto temp 256x256 buffer so smiley/fish destination-out holes don't punch through prior layers
    oCtx.clearRect(0, 0, 256, 256);
    oCtx.save();
    oCtx.translate(128, 128);
    drawVinylShapeOnCanvas(oCtx, layer.shapeId, 210, layer.colorHex || '#ffffff');
    oCtx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(origin.ox, origin.oy, qSize, qSize);
    ctx.clip();

    const cx = origin.ox + (layer.x * 0.5 + 0.5) * qSize;
    const cy = origin.oy + (0.5 - layer.y * 0.5) * qSize;
    const drawDim = Math.max(24, qSize * 0.34 * Math.max(0.15, Math.min(2.6, layer.scale || 1)));

    ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity ?? 1));
    ctx.translate(cx, cy);
    ctx.rotate(((layer.rotationDeg || 0) * Math.PI) / 180);
    ctx.drawImage(offscreen, -drawDim * 0.5, -drawDim * 0.5, drawDim, drawDim);
    ctx.restore();
  }
}
