import type { DecalFontFamily, VehicleVinylLayer } from './garageVehicles';

export interface VinylShapeDefinition {
  id: string;
  label: string;
  category: 'shapes' | 'stripes' | 'badges' | 'flags' | 'stickers';
  defaultColor?: string;
  priceNaira?: 0;
}

export type StickerCategory = 'all' | 'numbers' | 'racing' | 'badges' | 'tribal' | 'symbols';

export interface StickerDefinition extends VinylShapeDefinition {
  category: 'stickers';
  stickerCategory: Exclude<StickerCategory, 'all'>;
  glyph: string;
  accentHex: string;
  badgeStyle: number; // 0..9 geometric framing
  priceNaira: 0;
}

export const DECAL_FONTS: readonly DecalFontFamily[] = [
  'Arial',
  'Impact',
  'Oswald',
  'Racing',
  'Monospace',
];

function resolveCanvasFontSpec(layer?: Partial<VehicleVinylLayer>): {
  fontFamilyCss: string;
  weight: string;
  italic: boolean;
} {
  const family = layer?.fontFamily ?? 'Arial';
  let fontFamilyCss = 'Arial, Helvetica, sans-serif';
  if (family === 'Impact') fontFamilyCss = 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif';
  else if (family === 'Oswald') fontFamilyCss = '"Oswald", "Arial Narrow", sans-serif';
  else if (family === 'Racing') fontFamilyCss = '"Russo One", "Impact", "Arial Black", sans-serif';
  else if (family === 'Monospace') fontFamilyCss = '"Courier New", Consolas, monospace';

  const weight = layer?.bold === false ? '600' : '900';
  const italic = Boolean(layer?.italic);
  return { fontFamilyCss, weight, italic };
}

export const VINYL_SHAPES: readonly VinylShapeDefinition[] = [
  { id: 'square', label: 'Square', category: 'shapes', priceNaira: 0 },
  { id: 'letter_t', label: 'Text (T)', category: 'badges', priceNaira: 0 },
  { id: 'smiley', label: 'Smiley', category: 'badges', priceNaira: 0 },
  { id: 'fish', label: 'Fish', category: 'badges', priceNaira: 0 },
  { id: 'parallelogram', label: 'Slant', category: 'shapes', priceNaira: 0 },
  { id: 'pentagon', label: 'Pentagon', category: 'shapes', priceNaira: 0 },
  { id: 'diamond', label: 'Diamond', category: 'shapes', priceNaira: 0 },
  { id: 'house_pentagon', label: 'Shield', category: 'shapes', priceNaira: 0 },
  { id: 'wave_flag', label: 'Banner', category: 'stripes', priceNaira: 0 },
  { id: 'teardrop', label: 'Drop', category: 'shapes', priceNaira: 0 },
  { id: 'sunburst', label: 'Sunburst', category: 'badges', priceNaira: 0 },
  { id: 'ring', label: 'Ring', category: 'shapes', priceNaira: 0 },
  { id: 'chevron', label: 'Chevron', category: 'stripes', priceNaira: 0 },
  { id: 'flame_arrow', label: 'Spear', category: 'stripes', priceNaira: 0 },
  { id: 'm_stripes', label: 'M Stripes', category: 'stripes', defaultColor: '#2563eb', priceNaira: 0 },
  { id: 'twin_stripe', label: 'Twin Stripe', category: 'stripes', priceNaira: 0 },
  { id: 'star', label: 'Star', category: 'badges', priceNaira: 0 },
  { id: 'lightning', label: 'Bolt', category: 'badges', priceNaira: 0 },
  { id: 'crown', label: 'Crown', category: 'badges', priceNaira: 0 },
] as const;

// ============================================================================
// COUNTRY FLAGS CATALOG (74 Countries matching & expanding IMG_6306, all ₦0)
// ============================================================================

interface FlagRecipe {
  id: string;
  label: string;
  pattern:
    | 'h_tri'
    | 'v_tri'
    | 'bi_h'
    | 'cross'
    | 'saltire'
    | 'chevron_tri'
    | 'disc'
    | 'us'
    | 'gb'
    | 'br'
    | 'ca'
    | 'ch'
    | 'tr'
    | 'za'
    | 'sa'
    | 'kr'
    | 'cn'
    | 'ke'
    | 'kz'
    | 'kg'
    | 'pr'
    | 'gr'
    | 'il'
    | 'eu'
    | 'checkered';
  colors: string[];
  emblem?: string;
}

const FLAG_RECIPES: readonly FlagRecipe[] = [
  { id: 'flag_ng', label: 'Nigeria', pattern: 'v_tri', colors: ['#008751', '#ffffff', '#008751'] },
  { id: 'flag_us', label: 'United States', pattern: 'us', colors: ['#b22234', '#ffffff', '#3c3b6e'] },
  { id: 'flag_gb', label: 'United Kingdom', pattern: 'gb', colors: ['#012169', '#ffffff', '#c8102e'] },
  { id: 'flag_de', label: 'Germany', pattern: 'h_tri', colors: ['#000000', '#dd0000', '#ffce00'] },
  { id: 'flag_jp', label: 'Japan', pattern: 'disc', colors: ['#ffffff', '#bc002d'] },
  { id: 'flag_it', label: 'Italy', pattern: 'v_tri', colors: ['#009246', '#ffffff', '#ce2b37'] },
  { id: 'flag_fr', label: 'France', pattern: 'v_tri', colors: ['#0055a4', '#ffffff', '#ef4135'] },
  { id: 'flag_ir', label: 'Iran', pattern: 'h_tri', colors: ['#239f40', '#ffffff', '#da0000'], emblem: '✳' },
  { id: 'flag_iq', label: 'Iraq', pattern: 'h_tri', colors: ['#ce1126', '#ffffff', '#000000'], emblem: '★' },
  { id: 'flag_ie', label: 'Ireland', pattern: 'v_tri', colors: ['#169b62', '#ffffff', '#ff883e'] },
  { id: 'flag_jm', label: 'Jamaica', pattern: 'saltire', colors: ['#009b3a', '#000000', '#fed100'] },
  { id: 'flag_jo', label: 'Jordan', pattern: 'chevron_tri', colors: ['#000000', '#ffffff', '#007a3d', '#ce1126'], emblem: '★' },
  { id: 'flag_kz', label: 'Kazakhstan', pattern: 'kz', colors: ['#00afca', '#fec50c'] },
  { id: 'flag_kw', label: 'Kuwait', pattern: 'chevron_tri', colors: ['#007a3d', '#ffffff', '#ce1126', '#000000'] },
  { id: 'flag_kg', label: 'Kyrgyzstan', pattern: 'kg', colors: ['#e8112d', '#ffef00'] },
  { id: 'flag_lv', label: 'Latvia', pattern: 'h_tri', colors: ['#9e3039', '#ffffff', '#9e3039'] },
  { id: 'flag_lb', label: 'Lebanon', pattern: 'h_tri', colors: ['#ee161f', '#ffffff', '#ee161f'], emblem: '🌲' },
  { id: 'flag_lt', label: 'Lithuania', pattern: 'h_tri', colors: ['#fdb913', '#006a44', '#c1272d'] },
  { id: 'flag_my', label: 'Malaysia', pattern: 'us', colors: ['#cc0001', '#ffffff', '#010066'] },
  { id: 'flag_ca', label: 'Canada', pattern: 'ca', colors: ['#ff0000', '#ffffff'] },
  { id: 'flag_br', label: 'Brazil', pattern: 'br', colors: ['#009c3b', '#ffdf00', '#002776'] },
  { id: 'flag_es', label: 'Spain', pattern: 'h_tri', colors: ['#aa151b', '#f1bf00', '#aa151b'], emblem: '⚜' },
  { id: 'flag_pt', label: 'Portugal', pattern: 'v_tri', colors: ['#006600', '#ff0000', '#ff0000'], emblem: '●' },
  { id: 'flag_nl', label: 'Netherlands', pattern: 'h_tri', colors: ['#ae1c28', '#ffffff', '#21468b'] },
  { id: 'flag_be', label: 'Belgium', pattern: 'v_tri', colors: ['#000000', '#fae042', '#ed2939'] },
  { id: 'flag_se', label: 'Sweden', pattern: 'cross', colors: ['#006aa7', '#fecc00'] },
  { id: 'flag_no', label: 'Norway', pattern: 'cross', colors: ['#ba0c2f', '#ffffff', '#00205b'] },
  { id: 'flag_dk', label: 'Denmark', pattern: 'cross', colors: ['#c8102e', '#ffffff'] },
  { id: 'flag_fi', label: 'Finland', pattern: 'cross', colors: ['#ffffff', '#003580'] },
  { id: 'flag_ch', label: 'Switzerland', pattern: 'ch', colors: ['#d52b1e', '#ffffff'] },
  { id: 'flag_at', label: 'Austria', pattern: 'h_tri', colors: ['#ed2939', '#ffffff', '#ed2939'] },
  { id: 'flag_pl', label: 'Poland', pattern: 'bi_h', colors: ['#ffffff', '#dc143c'] },
  { id: 'flag_ua', label: 'Ukraine', pattern: 'bi_h', colors: ['#0057b7', '#ffd700'] },
  { id: 'flag_ru', label: 'Russia', pattern: 'h_tri', colors: ['#ffffff', '#0039a6', '#d52b1e'] },
  { id: 'flag_tr', label: 'Turkey', pattern: 'tr', colors: ['#e30a17', '#ffffff'] },
  { id: 'flag_gr', label: 'Greece', pattern: 'gr', colors: ['#0d5eaf', '#ffffff'] },
  { id: 'flag_ro', label: 'Romania', pattern: 'v_tri', colors: ['#002b7f', '#fcd116', '#ce1126'] },
  { id: 'flag_hu', label: 'Hungary', pattern: 'h_tri', colors: ['#cd2a3e', '#ffffff', '#436f4d'] },
  { id: 'flag_bg', label: 'Bulgaria', pattern: 'h_tri', colors: ['#ffffff', '#00966e', '#d62612'] },
  { id: 'flag_cz', label: 'Czechia', pattern: 'chevron_tri', colors: ['#ffffff', '#ffffff', '#d7141a', '#11457e'] },
  { id: 'flag_za', label: 'South Africa', pattern: 'za', colors: ['#e03c31', '#001489', '#007749', '#ffb81c', '#000000'] },
  { id: 'flag_ke', label: 'Kenya', pattern: 'ke', colors: ['#000000', '#bb0000', '#006600', '#ffffff'] },
  { id: 'flag_gh', label: 'Ghana', pattern: 'h_tri', colors: ['#cf0921', '#fcd20f', '#006b3d'], emblem: '★' },
  { id: 'flag_eg', label: 'Egypt', pattern: 'h_tri', colors: ['#ce1126', '#ffffff', '#000000'], emblem: '◆' },
  { id: 'flag_ma', label: 'Morocco', pattern: 'disc', colors: ['#c1272d', '#006233'] },
  { id: 'flag_sn', label: 'Senegal', pattern: 'v_tri', colors: ['#00853f', '#fdef42', '#e31b23'], emblem: '★' },
  { id: 'flag_cm', label: 'Cameroon', pattern: 'v_tri', colors: ['#007a5e', '#ce1126', '#fcd116'], emblem: '★' },
  { id: 'flag_ci', label: 'Ivory Coast', pattern: 'v_tri', colors: ['#f77f00', '#ffffff', '#009e60'] },
  { id: 'flag_et', label: 'Ethiopia', pattern: 'h_tri', colors: ['#078930', '#fcdd09', '#da121a'], emblem: '★' },
  { id: 'flag_ae', label: 'UAE', pattern: 'chevron_tri', colors: ['#00732f', '#ffffff', '#000000', '#ff0000'] },
  { id: 'flag_sa', label: 'Saudi Arabia', pattern: 'sa', colors: ['#006c35', '#ffffff'] },
  { id: 'flag_qa', label: 'Qatar', pattern: 'v_tri', colors: ['#ffffff', '#8a1538', '#8a1538'] },
  { id: 'flag_il', label: 'Israel', pattern: 'il', colors: ['#ffffff', '#0038b8'] },
  { id: 'flag_in', label: 'India', pattern: 'h_tri', colors: ['#ff9933', '#ffffff', '#138808'], emblem: '☸' },
  { id: 'flag_cn', label: 'China', pattern: 'cn', colors: ['#de2910', '#ffde00'] },
  { id: 'flag_kr', label: 'South Korea', pattern: 'kr', colors: ['#ffffff', '#cd2e3a', '#0047a0', '#000000'] },
  { id: 'flag_th', label: 'Thailand', pattern: 'h_tri', colors: ['#a51931', '#2d2a4a', '#a51931'] },
  { id: 'flag_vn', label: 'Vietnam', pattern: 'cn', colors: ['#da251d', '#ffff00'] },
  { id: 'flag_id', label: 'Indonesia', pattern: 'bi_h', colors: ['#ce1126', '#ffffff'] },
  { id: 'flag_sg', label: 'Singapore', pattern: 'bi_h', colors: ['#ef3340', '#ffffff'], emblem: '☾' },
  { id: 'flag_pk', label: 'Pakistan', pattern: 'tr', colors: ['#01411c', '#ffffff'] },
  { id: 'flag_bd', label: 'Bangladesh', pattern: 'disc', colors: ['#006a4e', '#f42a41'] },
  { id: 'flag_au', label: 'Australia', pattern: 'gb', colors: ['#00008b', '#ffffff', '#ff0000'] },
  { id: 'flag_nz', label: 'New Zealand', pattern: 'gb', colors: ['#00247d', '#ffffff', '#cc142b'] },
  { id: 'flag_mx', label: 'Mexico', pattern: 'v_tri', colors: ['#006847', '#ffffff', '#ce1126'], emblem: '◆' },
  { id: 'flag_ar', label: 'Argentina', pattern: 'h_tri', colors: ['#74acdf', '#ffffff', '#74acdf'], emblem: '☀' },
  { id: 'flag_co', label: 'Colombia', pattern: 'h_tri', colors: ['#fcd116', '#003893', '#ce1126'] },
  { id: 'flag_cl', label: 'Chile', pattern: 'bi_h', colors: ['#ffffff', '#d52b1e'], emblem: '★' },
  { id: 'flag_pe', label: 'Peru', pattern: 'v_tri', colors: ['#d91023', '#ffffff', '#d91023'] },
  { id: 'flag_cu', label: 'Cuba', pattern: 'chevron_tri', colors: ['#002a8f', '#ffffff', '#002a8f', '#cf142b'], emblem: '★' },
  { id: 'flag_pr', label: 'Puerto Rico', pattern: 'pr', colors: ['#ed0000', '#ffffff', '#0050f0'] },
  { id: 'flag_eu', label: 'Europe', pattern: 'eu', colors: ['#003399', '#ffcc00'] },
  { id: 'flag_checkered', label: 'Checkered Race', pattern: 'checkered', colors: ['#ffffff', '#111827'] },
];

const FLAG_BY_ID = new Map<string, FlagRecipe>(FLAG_RECIPES.map((f) => [f.id, f]));

export const COUNTRY_FLAGS: readonly VinylShapeDefinition[] = FLAG_RECIPES.map((f) => ({
  id: f.id,
  label: f.label,
  category: 'flags',
  defaultColor: '#FFFFFF',
  priceNaira: 0,
}));

function drawFlagRecipe(
  ctx: CanvasRenderingContext2D,
  recipe: FlagRecipe,
  size: number,
): void {
  const w = size * 0.92;
  const h = size * 0.62;
  const x0 = -w * 0.5;
  const y0 = -h * 0.5;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();

  const c = recipe.colors;
  switch (recipe.pattern) {
    case 'h_tri': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h / 3);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h / 3, w, h / 3);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0, y0 + (2 * h) / 3, w, h / 3 + 1);
      break;
    }
    case 'v_tri': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w / 3, h);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0 + w / 3, y0, w / 3, h);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0 + (2 * w) / 3, y0, w / 3 + 1, h);
      break;
    }
    case 'bi_h': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h * 0.5);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h * 0.5, w, h * 0.5 + 1);
      break;
    }
    case 'disc': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = c[1];
      ctx.fill();
      break;
    }
    case 'cross': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      if (c[2]) {
        ctx.fillStyle = c[1];
        ctx.fillRect(x0 + w * 0.28, y0, w * 0.16, h);
        ctx.fillRect(x0, y0 + h * 0.36, w, h * 0.28);
        ctx.fillStyle = c[2];
        ctx.fillRect(x0 + w * 0.31, y0, w * 0.10, h);
        ctx.fillRect(x0, y0 + h * 0.41, w, h * 0.18);
      } else {
        ctx.fillStyle = c[1];
        ctx.fillRect(x0 + w * 0.29, y0, w * 0.13, h);
        ctx.fillRect(x0, y0 + h * 0.41, w, h * 0.18);
      }
      break;
    }
    case 'saltire': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(0, 0);
      ctx.lineTo(x0, y0 + h);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x0 + w, y0);
      ctx.lineTo(0, 0);
      ctx.lineTo(x0 + w, y0 + h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = c[2];
      ctx.lineWidth = h * 0.16;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w, y0 + h);
      ctx.moveTo(x0 + w, y0);
      ctx.lineTo(x0, y0 + h);
      ctx.stroke();
      break;
    }
    case 'chevron_tri': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h / 3);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h / 3, w, h / 3);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0, y0 + (2 * h) / 3, w, h / 3 + 1);
      ctx.fillStyle = c[3] ?? '#ce1126';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w * 0.42, 0);
      ctx.lineTo(x0, y0 + h);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'us':
    case 'pr': {
      const stripes = recipe.pattern === 'pr' ? 5 : 9;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? c[0] : c[1];
        ctx.fillRect(x0, y0 + (i * h) / stripes, w, h / stripes + 1);
      }
      ctx.fillStyle = c[2];
      if (recipe.pattern === 'pr') {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + w * 0.44, 0);
        ctx.lineTo(x0, y0 + h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(h * 0.28)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', x0 + w * 0.16, 0);
      } else {
        ctx.fillRect(x0, y0, w * 0.44, h * 0.55);
        ctx.fillStyle = '#ffffff';
        const dotR = Math.max(1.2, h * 0.025);
        for (let r = 0; r < 3; r++) {
          for (let col = 0; col < 4; col++) {
            ctx.beginPath();
            ctx.arc(x0 + w * (0.07 + col * 0.095), y0 + h * (0.12 + r * 0.16), dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      break;
    }
    case 'gb': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.strokeStyle = c[1];
      ctx.lineWidth = h * 0.22;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w, y0 + h);
      ctx.moveTo(x0 + w, y0);
      ctx.lineTo(x0, y0 + h);
      ctx.stroke();
      ctx.strokeStyle = c[2];
      ctx.lineWidth = h * 0.10;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w, y0 + h);
      ctx.moveTo(x0 + w, y0);
      ctx.lineTo(x0, y0 + h);
      ctx.stroke();
      ctx.fillStyle = c[1];
      ctx.fillRect(x0 + w * 0.41, y0, w * 0.18, h);
      ctx.fillRect(x0, y0 + h * 0.36, w, h * 0.28);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0 + w * 0.44, y0, w * 0.12, h);
      ctx.fillRect(x0, y0 + h * 0.41, w, h * 0.18);
      break;
    }
    case 'br': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      ctx.beginPath();
      ctx.moveTo(0, y0 + h * 0.12);
      ctx.lineTo(x0 + w * 0.88, 0);
      ctx.lineTo(0, y0 + h * 0.88);
      ctx.lineTo(x0 + w * 0.12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.23, 0, Math.PI * 2);
      ctx.fillStyle = c[2];
      ctx.fill();
      break;
    }
    case 'ca': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w * 0.26, h);
      ctx.fillRect(x0 + w * 0.74, y0, w * 0.26, h);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0 + w * 0.26, y0, w * 0.48, h);
      ctx.fillStyle = c[0];
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.32);
      ctx.lineTo(w * 0.08, -h * 0.08);
      ctx.lineTo(w * 0.18, -h * 0.10);
      ctx.lineTo(w * 0.10, h * 0.08);
      ctx.lineTo(w * 0.13, h * 0.22);
      ctx.lineTo(0, h * 0.14);
      ctx.lineTo(-w * 0.13, h * 0.22);
      ctx.lineTo(-w * 0.10, h * 0.08);
      ctx.lineTo(-w * 0.18, -h * 0.10);
      ctx.lineTo(-w * 0.08, -h * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'ch': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      ctx.fillRect(-w * 0.08, -h * 0.28, w * 0.16, h * 0.56);
      ctx.fillRect(-w * 0.19, -h * 0.12, w * 0.38, h * 0.24);
      break;
    }
    case 'tr':
    case 'sa': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      ctx.beginPath();
      ctx.arc(-w * 0.06, 0, h * 0.26, 0, Math.PI * 2);
      ctx.fill();
      if (recipe.pattern === 'tr') {
        ctx.fillStyle = c[0];
        ctx.beginPath();
        ctx.arc(0, 0, h * 0.21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = c[1];
        ctx.font = `bold ${Math.round(h * 0.26)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', w * 0.14, 0);
      } else {
        ctx.fillRect(-w * 0.26, h * 0.16, w * 0.52, h * 0.08);
      }
      break;
    }
    case 'gr': {
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 === 0 ? c[0] : c[1];
        ctx.fillRect(x0, y0 + (i * h) / 9, w, h / 9 + 1);
      }
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, h * 0.56, h * 0.56);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0 + h * 0.22, y0, h * 0.12, h * 0.56);
      ctx.fillRect(x0, y0 + h * 0.22, h * 0.56, h * 0.12);
      break;
    }
    case 'za': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h * 0.42);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h * 0.58, w, h * 0.42);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0, y0 + h * 0.36, w, h * 0.28);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + w * 0.45, 0);
      ctx.lineTo(x0, y0 + h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c[4];
      ctx.beginPath();
      ctx.moveTo(x0, y0 + h * 0.14);
      ctx.lineTo(x0 + w * 0.28, 0);
      ctx.lineTo(x0, y0 + h * 0.86);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'ke': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h * 0.28);
      ctx.fillStyle = c[3];
      ctx.fillRect(x0, y0 + h * 0.28, w, h * 0.44);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h * 0.34, w, h * 0.32);
      ctx.fillStyle = c[2];
      ctx.fillRect(x0, y0 + h * 0.72, w, h * 0.28);
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.08, h * 0.24, 0, 0, Math.PI * 2);
      ctx.fillStyle = c[1];
      ctx.fill();
      break;
    }
    case 'kz':
    case 'kg':
    case 'cn':
    case 'eu': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      if (recipe.pattern === 'eu') {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * h * 0.32, Math.sin(a) * h * 0.32, h * 0.045, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(recipe.pattern === 'cn' ? -w * 0.22 : 0, recipe.pattern === 'cn' ? -h * 0.14 : 0, h * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'kr': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.26, Math.PI, 0);
      ctx.fillStyle = c[1];
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.26, 0, Math.PI);
      ctx.fillStyle = c[2];
      ctx.fill();
      break;
    }
    case 'il': {
      ctx.fillStyle = c[0];
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = c[1];
      ctx.fillRect(x0, y0 + h * 0.14, w, h * 0.14);
      ctx.fillRect(x0, y0 + h * 0.72, w, h * 0.14);
      ctx.font = `bold ${Math.round(h * 0.42)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✡', 0, 1);
      break;
    }
    case 'checkered': {
      const cols = 8;
      const rows = 5;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          ctx.fillStyle = (r + col) % 2 === 0 ? c[0] : c[1];
          ctx.fillRect(x0 + col * cw, y0 + r * ch, cw + 0.5, ch + 0.5);
        }
      }
      break;
    }
  }

  if (recipe.emblem) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${Math.round(h * 0.25)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(recipe.emblem, 0, 1);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  ctx.restore();
}

// ============================================================================
// 2,400+ LAZY-CACHED STICKERS CATALOG (Zero upfront memory, LRU thumbnail cache)
// ============================================================================

const STICKER_ACCENTS = [
  '#ffffff',
  '#ef4444',
  '#38bdf8',
  '#facc15',
  '#22c55e',
  '#f97316',
  '#ec4899',
  '#a855f7',
];

const RACING_WORDS = [
  'TURBO', 'DRIFT', 'APEX', 'GT', 'RS', 'CS', 'BOOST', 'NITRO', 'TRACK', 'SPRINT',
  'M-SPEC', 'TWIN', 'BI-TURBO', 'RACE', 'PRO', 'CLUB', 'RPM', 'V12', 'I6', 'S58',
  'STANCE', 'LOW', 'WIDE', 'AERO', 'CARBON', 'FORGED', 'SLIDE', 'APEX-1', 'SPEED', 'GRID',
];

const BADGE_WORDS = [
  'KING', 'BOSS', 'VIP', 'ELITE', 'OG', 'ALPHA', 'ACE', 'LEGEND', 'LAGOS', 'TOKYO',
  'BERLIN', 'MIAMI', 'LONDON', '90s', 'PURE', 'RAW', 'CLEAN', 'STREET', 'NIGHT', 'ZERO',
];

const TRIBAL_GLYPHS = ['⚡', '★', '✦', '❖', '▲', '◆', '⬢', '⬟', '✹', '✴', '♛', '☠', '✠', '✧', '❂', '⚙'];
const SYMBOL_GLYPHS = ['🏁', '🔥', '⚔', '🦅', '🐺', '🐍', '🐉', '👑', '💎', '🚀', '🎯', '⚠', '☢', '☯', '☮', '☣', '✚', '★', '☾', '☀'];

export const STICKER_CATALOG: readonly StickerDefinition[] = (() => {
  const list: StickerDefinition[] = [];
  const totalCount = 2400;
  for (let i = 0; i < totalCount; i++) {
    const idx = i + 1;
    const id = `sticker_${String(idx).padStart(4, '0')}`;
    const accentHex = STICKER_ACCENTS[i % STICKER_ACCENTS.length];
    const badgeStyle = i % 10;

    let stickerCategory: StickerDefinition['stickerCategory'];
    let glyph: string;
    let label: string;

    if (i < 600) {
      stickerCategory = 'numbers';
      const numStr = i < 100 ? String(i).padStart(2, '0') : String(i);
      glyph = `#${numStr}`;
      label = `Number #${numStr}`;
    } else if (i < 1100) {
      stickerCategory = 'racing';
      const w = RACING_WORDS[(i - 600) % RACING_WORDS.length];
      glyph = w;
      label = `${w} ${Math.floor((i - 600) / RACING_WORDS.length) + 1}`;
    } else if (i < 1550) {
      stickerCategory = 'badges';
      const b = BADGE_WORDS[(i - 1100) % BADGE_WORDS.length];
      glyph = b;
      label = `Badge ${b} ${Math.floor((i - 1100) / BADGE_WORDS.length) + 1}`;
    } else if (i < 1980) {
      stickerCategory = 'tribal';
      const g = TRIBAL_GLYPHS[(i - 1550) % TRIBAL_GLYPHS.length];
      glyph = g;
      label = `Tribal ${idx}`;
    } else {
      stickerCategory = 'symbols';
      const s = SYMBOL_GLYPHS[(i - 1980) % SYMBOL_GLYPHS.length];
      glyph = s;
      label = `Icon ${idx}`;
    }

    list.push({
      id,
      label,
      category: 'stickers',
      stickerCategory,
      glyph,
      accentHex,
      badgeStyle,
      defaultColor: accentHex,
      priceNaira: 0,
    });
  }
  return list;
})();

const STICKER_BY_ID = new Map<string, StickerDefinition>(STICKER_CATALOG.map((s) => [s.id, s]));

export function findDecalDefinition(shapeId: string): VinylShapeDefinition | null {
  return (
    VINYL_SHAPES.find((v) => v.id === shapeId) ??
    COUNTRY_FLAGS.find((f) => f.id === shapeId) ??
    STICKER_BY_ID.get(shapeId) ??
    null
  );
}

export function filterStickers(
  query: string,
  stickerCat: StickerCategory,
  favoriteOnly: boolean,
  favIds: readonly string[],
): StickerDefinition[] {
  const q = query.trim().toLowerCase();
  const favSet = favoriteOnly ? new Set(favIds) : null;
  const out: StickerDefinition[] = [];
  for (let i = 0; i < STICKER_CATALOG.length; i++) {
    const s = STICKER_CATALOG[i];
    if (stickerCat !== 'all' && s.stickerCategory !== stickerCat) continue;
    if (favSet && !favSet.has(s.id)) continue;
    if (q && !s.label.toLowerCase().includes(q) && !s.glyph.toLowerCase().includes(q)) continue;
    out.push(s);
  }
  return out;
}

function drawStickerOnCanvas(
  ctx: CanvasRenderingContext2D,
  def: StickerDefinition,
  size: number,
  overrideColorHex?: string,
): void {
  const r = size * 0.41;
  const mainCol =
    overrideColorHex && overrideColorHex.toUpperCase() !== '#FFFFFF'
      ? overrideColorHex
      : def.accentHex;
  const style = def.badgeStyle;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = mainCol;
  ctx.fillStyle = mainCol;

  // Frame geometry (10 distinct sticker frame styles)
  if (style === 0 || style === 5) {
    // Shield / Crest outline
    ctx.lineWidth = size * 0.055;
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.78);
    ctx.lineTo(r * 0.85, -r * 0.78);
    ctx.lineTo(r * 0.78, r * 0.25);
    ctx.lineTo(0, r * 0.92);
    ctx.lineTo(-r * 0.78, r * 0.25);
    ctx.closePath();
    if (style === 5) {
      ctx.fillStyle = 'rgba(10,16,28,0.85)';
      ctx.fill();
    }
    ctx.stroke();
  } else if (style === 1 || style === 6) {
    // Slanted motorsport plate
    ctx.save();
    ctx.transform(1, 0, -0.18, 1, 0, 0);
    ctx.fillStyle = style === 6 ? mainCol : 'rgba(10,16,28,0.85)';
    ctx.fillRect(-r * 0.9, -r * 0.56, r * 1.8, r * 1.12);
    ctx.lineWidth = size * 0.045;
    ctx.strokeRect(-r * 0.9, -r * 0.56, r * 1.8, r * 1.12);
    ctx.restore();
  } else if (style === 2 || style === 7) {
    // Circular roundel with inner ring
    ctx.lineWidth = size * 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    if (style === 7) {
      ctx.fillStyle = 'rgba(10,16,28,0.85)';
      ctx.fill();
    }
    ctx.stroke();
  } else if (style === 3 || style === 8) {
    // Hexagon crest
    ctx.lineWidth = size * 0.05;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.94;
      const py = Math.sin(a) * r * 0.94;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else {
    // Twin diagonal speed bars top & bottom
    ctx.fillRect(-r * 0.92, -r * 0.64, r * 1.84, r * 0.14);
    ctx.fillRect(-r * 0.92, r * 0.50, r * 1.84, r * 0.14);
  }

  // Crisp center glyph / text
  const textCol = style === 6 ? '#0f172a' : mainCol;
  ctx.fillStyle = textCol;
  const len = def.glyph.length;
  const fontPx =
    len <= 2
      ? Math.round(size * 0.48)
      : len <= 4
        ? Math.round(size * 0.34)
        : len <= 6
          ? Math.round(size * 0.25)
          : Math.round(size * 0.20);
  ctx.font = `900 ${fontPx}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(def.glyph, 0, size * 0.02, size * 0.82);

  ctx.restore();
}

export function drawVinylShapeOnCanvas(
  ctx: CanvasRenderingContext2D,
  shapeId: string,
  size: number,
  colorHex = '#ffffff',
  layer?: Partial<VehicleVinylLayer>,
): void {
  const flagRecipe = FLAG_BY_ID.get(shapeId);
  if (flagRecipe) {
    drawFlagRecipe(ctx, flagRecipe, size);
    return;
  }

  const stickerDef = STICKER_BY_ID.get(shapeId);
  if (stickerDef) {
    drawStickerOnCanvas(ctx, stickerDef, size, colorHex);
    return;
  }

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
      const displayText = layer?.text && layer.text.length > 0 ? layer.text : 'T';
      const isCustom = Boolean(layer?.text && layer.text.length > 0);
      const { fontFamilyCss, weight, italic } = resolveCanvasFontSpec(layer);
      const italicPrefix = italic || !isCustom ? 'italic ' : '';
      const charCount = Math.max(1, displayText.length);
      const scaleFactor =
        charCount === 1
          ? 0.76
          : charCount <= 4
            ? 0.44
            : charCount <= 8
              ? 0.30
              : 0.22;
      const fontPx = Math.round(size * scaleFactor);
      ctx.font = `${italicPrefix}${weight} ${fontPx}px ${fontFamilyCss}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (isCustom) {
        ctx.strokeStyle = 'rgba(0,0,0,0.72)';
        ctx.lineWidth = Math.max(2, Math.round(fontPx * 0.10));
        ctx.strokeText(displayText, 0, size * 0.02);
      }
      ctx.fillText(displayText, 0, size * 0.02);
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

// ============================================================================
// BOUNDED LRU THUMBNAIL CACHE FOR ZERO-LAG RENDERING ACROSS 2,400+ STICKERS & FLAGS
// ============================================================================

const LRU_MAX_ENTRIES = 360;
const decalThumbLru = new Map<string, string>();
let sharedThumbCanvas: HTMLCanvasElement | null = null;

export function getDecalThumbnailUrl(shapeId: string, colorHex = '#FFFFFF'): string {
  const key = `${shapeId}|${colorHex}`;
  const hit = decalThumbLru.get(key);
  if (hit) {
    // Refresh LRU order
    decalThumbLru.delete(key);
    decalThumbLru.set(key, hit);
    return hit;
  }
  if (typeof document === 'undefined') return '';

  if (!sharedThumbCanvas) {
    sharedThumbCanvas = document.createElement('canvas');
    sharedThumbCanvas.width = 80;
    sharedThumbCanvas.height = 80;
  }
  const ctx = sharedThumbCanvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, 80, 80);
  ctx.save();
  ctx.translate(40, 40);
  drawVinylShapeOnCanvas(ctx, shapeId, 64, colorHex);
  ctx.restore();

  const url = sharedThumbCanvas.toDataURL('image/png');
  decalThumbLru.set(key, url);
  if (decalThumbLru.size > LRU_MAX_ENTRIES) {
    const oldestKey = decalThumbLru.keys().next().value;
    if (oldestKey) decalThumbLru.delete(oldestKey);
  }
  return url;
}

/**
 * Renders up to 10 vinyl layers (shapes, country flags, stickers, and custom widened/shortened text)
 * into a 2x2 packed 1024x1024 transparent RGBA atlas:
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
  offscreen.width = 384;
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

    // Render decal cleanly onto temp buffer so holes/flags never corrupt prior layers
    oCtx.clearRect(0, 0, offscreen.width, offscreen.height);
    oCtx.save();
    oCtx.translate(offscreen.width * 0.5, offscreen.height * 0.5);
    const baseDrawSize = layer.text && layer.text.length > 2 ? 320 : 210;
    drawVinylShapeOnCanvas(oCtx, layer.shapeId, baseDrawSize, layer.colorHex || '#ffffff', layer);
    oCtx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(origin.ox, origin.oy, qSize, qSize);
    ctx.clip();

    const cx = origin.ox + (layer.x * 0.5 + 0.5) * qSize;
    const cy = origin.oy + (0.5 - layer.y * 0.5) * qSize;
    const baseScale = Math.max(0.15, Math.min(2.8, layer.scale || 1));
    const sx = Math.max(0.25, Math.min(3.6, layer.scaleX ?? 1));
    const sy = Math.max(0.25, Math.min(3.2, layer.scaleY ?? 1));

    const drawW = Math.max(20, qSize * 0.34 * baseScale * sx * (offscreen.width / 256));
    const drawH = Math.max(20, qSize * 0.34 * baseScale * sy);

    ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity ?? 1));
    ctx.translate(cx, cy);
    ctx.rotate(((layer.rotationDeg || 0) * Math.PI) / 180);
    ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
    ctx.drawImage(offscreen, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    ctx.restore();
  }
}
