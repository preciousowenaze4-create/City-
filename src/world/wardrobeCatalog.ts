import type { PedGender } from './pedAssetLibrary';

export type WardrobeSectionTab = 'appearance' | 'wardrobe' | 'animations' | 'packs';

export type AppearanceCategory = 'head' | 'hair' | 'skin' | 'facial' | 'build';
export type WardrobeCategory =
  | 'hats'
  | 'glasses'
  | 'masks'
  | 'shirts'
  | 'gloves'
  | 'bags'
  | 'pants'
  | 'shoes';
export type AnimationCategory = 'idle' | 'walk' | 'run' | 'emote' | 'phone' | 'sit';

export interface WardrobeConfig {
  /** Override Bip01 head model ID ('__match__' means use active body's own head) */
  headId: string;
  /** Skin tone preset ID ('__original__' means unchanged model skin) */
  skinToneId: string;
  /** Hair style ID ('__original__' means model's native hair) */
  hairStyleId: string;
  /** Hair hex color */
  hairColor: string;
  /** Facial hair / brow / detail ID ('none' default) */
  facialStyleId: string;
  /** Body build ID ('standard' default) */
  bodyBuildId: string;

  /** Equipped wardrobe item IDs ('none' = bare / original model layer) */
  hatId: string;
  glassesId: string;
  maskId: string;
  shirtId: string;
  glovesId: string;
  bagId: string;
  pantsId: string;
  shoesId: string;

  /** Selected real clips.json animation bases (without m_/f_ prefix) */
  idleClipId: string;
  walkClipId: string;
  runClipId: string;
  sitClipId: string;
  emoteClipId: string;
}

export interface PedHeadCatalogItem {
  id: string;
  avatarId: string;
  label: string;
  gender: PedGender;
  badge: string;
}

export interface SkinTonePreset {
  id: string;
  label: string;
  /** Target skin color hex for shader re-skinning ('__original__' = keep model texture) */
  hex: string;
  /** Luminance & warmth guidance */
  group: 'black' | 'brown' | 'olive' | 'fair' | 'original';
  targetLuma: number;
}

export interface HairColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export interface HairStyleRecipe {
  id: string;
  label: string;
  silhouette:
    | 'original'
    | 'ponytail'
    | 'fade'
    | 'afro'
    | 'braids'
    | 'buzz'
    | 'waves'
    | 'sidepart'
    | 'pompadour'
    | 'twins'
    | 'mohawk'
    | 'wolf'
    | 'dreads'
    | 'bob';
}

export interface FacialStyleItem {
  id: string;
  label: string;
  kind: 'none' | 'stubble' | 'beard' | 'goatee' | 'mustache' | 'brows' | 'facepaint';
  color: string;
}

export interface BodyBuildItem {
  id: string;
  label: string;
  shoulderScale: number;
  chestDepth: number;
  waistScale: number;
  heightScale: number;
}

export type WardrobePattern =
  | 'solid'
  | 'drift'
  | 'stripe'
  | 'raglan'
  | 'plaid'
  | 'camo'
  | 'paisley'
  | 'carbon'
  | 'hivis'
  | 'ripped'
  | 'number22'
  | 'checkered'
  | 'timberland';

export interface WardrobeItem {
  id: string;
  category: WardrobeCategory;
  label: string;
  shortLabel: string;
  style: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  pattern: WardrobePattern;
  badgeText?: string;
  /** Zero until currency is added by user */
  price: 0;
}

export interface AnimationCatalogItem {
  id: string;
  clipBase: string;
  category: AnimationCategory;
  label: string;
  slotTarget: 'idle' | 'walk' | 'run' | 'sit' | 'emote';
}

export interface OutfitPackItem {
  id: string;
  label: string;
  subtitle: string;
  accent: string;
  config: Partial<WardrobeConfig>;
}

// ---------------------------------------------------------------------------
// 53 Real Scanned Bip01 Avatars (verified against index.json)
// ---------------------------------------------------------------------------
export const ALL_PED_AVATAR_IDS: ReadonlyArray<{ id: string; g: PedGender; role: string }> = [
  { id: 'male_adult_08', g: 'm', role: 'Street Driver' },
  { id: 'sports_male_04', g: 'm', role: 'Sport Driver' },
  { id: 'male_adult_01', g: 'm', role: 'Urban Casual' },
  { id: 'sports_female_02', g: 'f', role: 'Sport Runner' },
  { id: 'female_adult_12', g: 'f', role: 'Street Style' },
  { id: 'female_adult_01', g: 'f', role: 'City Cruiser' },
  { id: 'business_male_01', g: 'm', role: 'Executive 01' },
  { id: 'business_male_02', g: 'm', role: 'Executive 02' },
  { id: 'business_male_03', g: 'm', role: 'Executive 03' },
  { id: 'business_male_04', g: 'm', role: 'Executive 04' },
  { id: 'business_male_05', g: 'm', role: 'Executive 05' },
  { id: 'business_male_06', g: 'm', role: 'Executive 06' },
  { id: 'business_male_07', g: 'm', role: 'Executive 07' },
  { id: 'construction_male_07', g: 'm', role: 'Builder' },
  { id: 'delivery_male_01', g: 'm', role: 'Courier' },
  { id: 'police_male_06', g: 'm', role: 'Patrol 06' },
  { id: 'police_male_07', g: 'm', role: 'Patrol 07' },
  { id: 'medical_male_04', g: 'm', role: 'Medic' },
  { id: 'male_adult_02', g: 'm', role: 'Adult M02' },
  { id: 'male_adult_03', g: 'm', role: 'Adult M03' },
  { id: 'male_adult_04', g: 'm', role: 'Adult M04' },
  { id: 'male_adult_05', g: 'm', role: 'Adult M05' },
  { id: 'male_adult_06', g: 'm', role: 'Adult M06' },
  { id: 'male_adult_07', g: 'm', role: 'Adult M07' },
  { id: 'male_adult_09', g: 'm', role: 'Adult M09' },
  { id: 'male_adult_10', g: 'm', role: 'Adult M10' },
  { id: 'male_adult_11', g: 'm', role: 'Adult M11' },
  { id: 'male_adult_12', g: 'm', role: 'Adult M12' },
  { id: 'male_adult_13', g: 'm', role: 'Adult M13' },
  { id: 'male_adult_14', g: 'm', role: 'Adult M14' },
  { id: 'male_adult_16', g: 'm', role: 'Adult M16' },
  { id: 'male_adult_17', g: 'm', role: 'Adult M17' },
  { id: 'male_adult_18', g: 'm', role: 'Adult M18' },
  { id: 'male_adult_20', g: 'm', role: 'Adult M20' },
  { id: 'business_female_01', g: 'f', role: 'Exec F01' },
  { id: 'business_female_02', g: 'f', role: 'Exec F02' },
  { id: 'business_female_03', g: 'f', role: 'Exec F03' },
  { id: 'business_female_04', g: 'f', role: 'Exec F04' },
  { id: 'female_party_01', g: 'f', role: 'Nightlife 01' },
  { id: 'female_party_02', g: 'f', role: 'Nightlife 02' },
  { id: 'medical_female_01', g: 'f', role: 'Medic F01' },
  { id: 'female_adult_02', g: 'f', role: 'Adult F02' },
  { id: 'female_adult_03', g: 'f', role: 'Adult F03' },
  { id: 'female_adult_04', g: 'f', role: 'Adult F04' },
  { id: 'female_adult_05', g: 'f', role: 'Adult F05' },
  { id: 'female_adult_07', g: 'f', role: 'Adult F07' },
  { id: 'female_adult_08', g: 'f', role: 'Adult F08' },
  { id: 'female_adult_09', g: 'f', role: 'Adult F09' },
  { id: 'female_adult_11', g: 'f', role: 'Adult F11' },
  { id: 'female_adult_13', g: 'f', role: 'Adult F13' },
  { id: 'female_adult_14', g: 'f', role: 'Adult F14' },
  { id: 'female_adult_15', g: 'f', role: 'Adult F15' },
  { id: 'female_adult_17', g: 'f', role: 'Adult F17' },
];

export const PED_HEAD_CATALOG: readonly PedHeadCatalogItem[] = [
  { id: '__match__', avatarId: '__match__', label: 'Match Body Head', gender: 'm', badge: 'ORIG' },
  ...ALL_PED_AVATAR_IDS.map((entry) => ({
    id: `head_${entry.id}`,
    avatarId: entry.id,
    label: entry.id.replace(/_/g, ' ').toUpperCase(),
    gender: entry.g,
    badge: entry.role,
  })),
];

// ---------------------------------------------------------------------------
// 24 Real-Time Skin Tones (Faces to Deep Black -> Rich Brown -> Olive -> Fair)
// ---------------------------------------------------------------------------
export const SKIN_TONE_PRESETS: readonly SkinTonePreset[] = [
  { id: '__original__', label: 'Original Skin', hex: '#d8b094', group: 'original', targetLuma: 0.65 },
  { id: 'skin_onyx', label: 'Deep Onyx Black', hex: '#281812', group: 'black', targetLuma: 0.14 },
  { id: 'skin_ebony', label: 'Deep Ebony', hex: '#342018', group: 'black', targetLuma: 0.18 },
  { id: 'skin_obsidian', label: 'Midnight Espresso', hex: '#3f261b', group: 'black', targetLuma: 0.22 },
  { id: 'skin_espresso', label: 'Dark Espresso', hex: '#4b2d20', group: 'black', targetLuma: 0.26 },
  { id: 'skin_cocoa', label: 'Rich Cocoa', hex: '#583525', group: 'black', targetLuma: 0.30 },
  { id: 'skin_mahogany', label: 'Mahogany', hex: '#653e2b', group: 'black', targetLuma: 0.34 },
  { id: 'skin_umber', label: 'Deep Umber', hex: '#714631', group: 'brown', targetLuma: 0.39 },
  { id: 'skin_chestnut', label: 'Chestnut', hex: '#7e4f37', group: 'brown', targetLuma: 0.43 },
  { id: 'skin_bronze', label: 'Warm Bronze', hex: '#8b583e', group: 'brown', targetLuma: 0.47 },
  { id: 'skin_sienna', label: 'Golden Sienna', hex: '#986346', group: 'brown', targetLuma: 0.51 },
  { id: 'skin_caramel', label: 'Caramel', hex: '#a46e4e', group: 'brown', targetLuma: 0.55 },
  { id: 'skin_amber', label: 'Toasted Amber', hex: '#b07958', group: 'brown', targetLuma: 0.59 },
  { id: 'skin_honey', label: 'Honey Tan', hex: '#bb8562', group: 'olive', targetLuma: 0.63 },
  { id: 'skin_olive', label: 'Mediterranean Olive', hex: '#c3906b', group: 'olive', targetLuma: 0.66 },
  { id: 'skin_sand', label: 'Desert Sand', hex: '#cca07a', group: 'olive', targetLuma: 0.70 },
  { id: 'skin_warm_tan', label: 'Sunlit Tan', hex: '#d3a581', group: 'olive', targetLuma: 0.72 },
  { id: 'skin_peach', label: 'Warm Peach', hex: '#dbb08e', group: 'fair', targetLuma: 0.76 },
  { id: 'skin_bisque', label: 'Natural Bisque', hex: '#e2ba99', group: 'fair', targetLuma: 0.79 },
  { id: 'skin_ivory', label: 'Warm Ivory', hex: '#e8c4a6', group: 'fair', targetLuma: 0.82 },
  { id: 'skin_alabaster', label: 'Soft Alabaster', hex: '#edceb3', group: 'fair', targetLuma: 0.85 },
  { id: 'skin_porcelain', label: 'Cool Porcelain', hex: '#f1d6c0', group: 'fair', targetLuma: 0.87 },
  { id: 'skin_rose_fair', label: 'Rose Fair', hex: '#f0cfc2', group: 'fair', targetLuma: 0.86 },
  { id: 'skin_pale', label: 'Nordic Pale', hex: '#f4dfd0', group: 'fair', targetLuma: 0.90 },
];

export const HAIR_COLOR_SWATCHES: readonly HairColorSwatch[] = [
  { id: 'jet_black', label: 'Jet Black', hex: '#141418' },
  { id: 'off_black', label: 'Natural Black', hex: '#211c1a' },
  { id: 'dark_espresso', label: 'Espresso', hex: '#34241c' },
  { id: 'chestnut', label: 'Chestnut', hex: '#4f3021' },
  { id: 'auburn', label: 'Auburn', hex: '#6f3220' },
  { id: 'copper', label: 'Copper Red', hex: '#984323' },
  { id: 'caramel', label: 'Caramel', hex: '#8b5b34' },
  { id: 'honey_blonde', label: 'Honey Blonde', hex: '#b68949' },
  { id: 'ash_blonde', label: 'Ash Blonde', hex: '#cbb78b' },
  { id: 'platinum', label: 'Platinum', hex: '#e5dfd3' },
  { id: 'silver', label: 'Silver Fox', hex: '#9ea5b0' },
  { id: 'crimson', label: 'Crimson', hex: '#a41e2a' },
  { id: 'rose_pink', label: 'Rose Pink', hex: '#cc587a' },
  { id: 'cobalt', label: 'Cobalt Blue', hex: '#2452a8' },
  { id: 'emerald', label: 'Drift Green', hex: '#1e7b4b' },
  { id: 'violet', label: 'Royal Violet', hex: '#5f3296' },
];

export const HAIR_STYLE_RECIPES: readonly HairStyleRecipe[] = [
  { id: '__original__', label: 'Model Default', silhouette: 'original' },
  { id: 'ponytail', label: 'High Ponytail', silhouette: 'ponytail' },
  { id: 'fade', label: 'Taper Fade', silhouette: 'fade' },
  { id: 'afro', label: 'Textured Fro', silhouette: 'afro' },
  { id: 'braids', label: 'Cornrow Braids', silhouette: 'braids' },
  { id: 'dreads', label: 'Street Dreads', silhouette: 'dreads' },
  { id: 'buzz', label: 'Clean Buzz', silhouette: 'buzz' },
  { id: 'waves', label: 'Long Waves', silhouette: 'waves' },
  { id: 'sidepart', label: 'Exec Side-Part', silhouette: 'sidepart' },
  { id: 'pompadour', label: 'Pompadour', silhouette: 'pompadour' },
  { id: 'twins', label: 'Space Buns', silhouette: 'twins' },
  { id: 'mohawk', label: 'Street Mohawk', silhouette: 'mohawk' },
  { id: 'wolf', label: 'Layered Wolf Cut', silhouette: 'wolf' },
  { id: 'bob', label: 'Sleek Bob', silhouette: 'bob' },
];

export const FACIAL_STYLE_ITEMS: readonly FacialStyleItem[] = [
  { id: 'none', label: 'Clean / Natural', kind: 'none', color: '#1b1715' },
  { id: 'stubble_black', label: 'Light Stubble Black', kind: 'stubble', color: '#1a1716' },
  { id: 'stubble_brown', label: 'Light Stubble Brown', kind: 'stubble', color: '#3b2920' },
  { id: 'beard_black', label: 'Full Beard Black', kind: 'beard', color: '#141212' },
  { id: 'beard_brown', label: 'Full Beard Chestnut', kind: 'beard', color: '#452b1e' },
  { id: 'beard_silver', label: 'Full Beard Silver', kind: 'beard', color: '#8d929c' },
  { id: 'goatee_black', label: 'Precision Goatee Black', kind: 'goatee', color: '#161414' },
  { id: 'goatee_brown', label: 'Precision Goatee Brown', kind: 'goatee', color: '#43281d' },
  { id: 'mustache_black', label: 'Driver Mustache', kind: 'mustache', color: '#181414' },
  { id: 'mustache_silver', label: 'Silver Mustache', kind: 'mustache', color: '#8c929c' },
  { id: 'brows_bold', label: 'Bold Groomed Brows', kind: 'brows', color: '#181414' },
  { id: 'facepaint_drift', label: 'Racing Eye-Black', kind: 'facepaint', color: '#16181c' },
];

export const BODY_BUILD_ITEMS: readonly BodyBuildItem[] = [
  { id: 'standard', label: 'Standard Fit', shoulderScale: 1.0, chestDepth: 1.0, waistScale: 1.0, heightScale: 1.0 },
  { id: 'slim', label: 'Slim Track', shoulderScale: 0.94, chestDepth: 0.94, waistScale: 0.92, heightScale: 1.0 },
  { id: 'athletic', label: 'Athletic Build', shoulderScale: 1.05, chestDepth: 1.04, waistScale: 0.98, heightScale: 1.01 },
  { id: 'broad', label: 'Broad Shoulders', shoulderScale: 1.11, chestDepth: 1.08, waistScale: 1.02, heightScale: 1.02 },
  { id: 'compact', label: 'Compact Racer', shoulderScale: 0.98, chestDepth: 0.99, waistScale: 0.98, heightScale: 0.96 },
  { id: 'tall', label: 'Tall Pro', shoulderScale: 1.03, chestDepth: 1.02, waistScale: 0.98, heightScale: 1.05 },
];

// ---------------------------------------------------------------------------
// 1,150+ Procedural Style x Colorway Wardrobe Generator (All Price = 0)
// ---------------------------------------------------------------------------
interface ColorwaySpec {
  id: string;
  label: string;
  p: string;
  s: string;
  a: string;
}

const PRO_COLORS: readonly ColorwaySpec[] = [
  { id: 'obsidian', label: 'Obsidian Black', p: '#181a1f', s: '#2c3038', a: '#d4af37' },
  { id: 'white', label: 'Chalk White', p: '#eceef2', s: '#cfd5de', a: '#1b1d24' },
  { id: 'crimson', label: 'Crimson Red', p: '#b82028', s: '#1c1d21', a: '#f2f4f7' },
  { id: 'drift_green', label: 'Drift Green', p: '#177542', s: '#114729', a: '#e9ecef' },
  { id: 'cobalt', label: 'Cobalt Blue', p: '#1d4da8', s: '#15274e', a: '#f5c400' },
  { id: 'navy', label: 'Midnight Navy', p: '#1b263b', s: '#324363', a: '#d8dee9' },
  { id: 'wheat', label: 'Wheat Nubuck', p: '#c68a3e', s: '#5c3419', a: '#2b1c12' },
  { id: 'olive', label: 'Tactical Olive', p: '#485436', s: '#2d3621', a: '#c4b898' },
  { id: 'khaki', label: 'Sand Khaki', p: '#b9a684', s: '#7d6b52', a: '#2a241d' },
  { id: 'charcoal', label: 'Graphite Slate', p: '#3d434d', s: '#22262c', a: '#9aa4b2' },
  { id: 'burgundy', label: 'Burgundy Wine', p: '#6e1e2e', s: '#331118', a: '#e5c17d' },
  { id: 'orange', label: 'Track Orange', p: '#d95b1e', s: '#23262c', a: '#f5d90a' },
  { id: 'yellow', label: 'Race Yellow', p: '#e3b819', s: '#1f2126', a: '#ffffff' },
  { id: 'purple', label: 'Midnight Violet', p: '#5c2c8c', s: '#221833', a: '#e2d4f0' },
  { id: 'teal', label: 'Iridium Teal', p: '#167d87', s: '#112c33', a: '#b8f2f5' },
  { id: 'silver', label: 'Liquid Silver', p: '#b6bec9', s: '#5f6773', a: '#1b1f26' },
  { id: 'gold', label: 'Brushed Gold', p: '#c79b2c', s: '#221e16', a: '#fff0c2' },
  { id: 'espresso', label: 'Dark Espresso', p: '#472c1e', s: '#241710', a: '#c89b63' },
  { id: 'rose', label: 'Dusty Rose', p: '#b85c72', s: '#472630', a: '#f7dfe5' },
  { id: 'ice_blue', label: 'Glacier Blue', p: '#6ba5d6', s: '#274766', a: '#f0f7ff' },
];

interface StyleRecipe {
  style: string;
  label: string;
  pattern: WardrobePattern;
  badge?: string;
}

function buildCategoryItems(
  category: WardrobeCategory,
  noneLabel: string,
  styles: readonly StyleRecipe[],
  colors: readonly ColorwaySpec[],
): WardrobeItem[] {
  const items: WardrobeItem[] = [
    {
      id: 'none',
      category,
      label: noneLabel,
      shortLabel: 'Default',
      style: 'none',
      primaryColor: '#252830',
      secondaryColor: '#1a1c22',
      accentColor: '#9ca3af',
      pattern: 'solid',
      price: 0,
    },
  ];
  for (const st of styles) {
    for (const col of colors) {
      items.push({
        id: `${category}_${st.style}_${col.id}`,
        category,
        label: `${col.label} ${st.label}`,
        shortLabel: `${st.label}`,
        style: st.style,
        primaryColor: col.p,
        secondaryColor: col.s,
        accentColor: col.a,
        pattern: st.pattern,
        badgeText: st.badge,
        price: 0,
      });
    }
  }
  return items;
}

const HAT_STYLES: readonly StyleRecipe[] = [
  { style: 'cap', label: 'Snapback Cap', pattern: 'solid', badge: 'GT' },
  { style: 'cap_back', label: 'Backwards Cap', pattern: 'stripe' },
  { style: 'trucker', label: 'Trucker Cap', pattern: 'drift', badge: 'DRIFT' },
  { style: 'mx_open', label: 'Open-Face Helmet', pattern: 'stripe', badge: '76' },
  { style: 'full_helmet', label: 'Full-Face Racing Helmet', pattern: 'carbon', badge: 'PRO' },
  { style: 'hardhat', label: 'Crew Hard Hat', pattern: 'hivis' },
  { style: 'police_cap', label: 'Officer Cap', pattern: 'solid', badge: 'PD' },
  { style: 'cowboy', label: 'Outlaw Cowboy Hat', pattern: 'solid' },
  { style: 'beanie', label: 'Cuffed Knit Beanie', pattern: 'stripe' },
  { style: 'keffiyeh', label: 'Desert Keffiyeh', pattern: 'checkered' },
];

const GLASSES_STYLES: readonly StyleRecipe[] = [
  { style: 'aviator', label: 'Classic Aviators', pattern: 'solid' },
  { style: 'wayfarer', label: 'Wayfarer Shades', pattern: 'solid' },
  { style: 'round', label: 'Round Wireframe', pattern: 'solid' },
  { style: 'biker', label: 'Sport Wraparound', pattern: 'carbon' },
  { style: 'cateye', label: 'Cat-Eye Frames', pattern: 'solid' },
  { style: 'heart', label: 'Heart Frames', pattern: 'solid' },
  { style: 'shutter', label: 'Shutter Shades', pattern: 'stripe' },
  { style: 'goggles', label: 'MX Racing Goggles', pattern: 'stripe' },
  { style: 'rimless', label: 'Rimless Driver', pattern: 'solid' },
];

const MASK_STYLES: readonly StyleRecipe[] = [
  { style: 'bandana', label: 'Paisley Biker Bandana', pattern: 'paisley' },
  { style: 'scarf', label: 'Silk Neck Scarf', pattern: 'stripe' },
  { style: 'surgical', label: 'Street Nose Mask', pattern: 'solid' },
  { style: 'respirator', label: 'Half-Face Respirator', pattern: 'carbon' },
  { style: 'balaclava', label: 'Full Racing Balaclava', pattern: 'carbon' },
  { style: 'chain', label: 'Heavy Cuban Chain', pattern: 'solid' },
  { style: 'neck_phones', label: 'Studio Neck Headphones', pattern: 'stripe' },
];

const SHIRT_STYLES: readonly StyleRecipe[] = [
  { style: 'tee', label: 'Street Crew Tee', pattern: 'solid' },
  { style: 'drift_tee', label: 'Drift King Tee', pattern: 'drift', badge: 'DRIFT KING' },
  { style: 'raglan', label: 'Two-Tone Raglan Longsleeve', pattern: 'raglan' },
  { style: 'hoodie', label: 'Heavyweight Street Hoodie', pattern: 'solid' },
  { style: 'leather', label: 'Padded Moto Leather Jacket', pattern: 'carbon' },
  { style: 'varsity', label: 'Varsity Bomber Jacket', pattern: 'raglan', badge: '08' },
  { style: 'flannel', label: 'Plaid Overshirt', pattern: 'plaid' },
  { style: 'polo', label: 'Paddock Polo', pattern: 'stripe', badge: 'M' },
  { style: 'blazer', label: 'Tailored Suit Jacket', pattern: 'solid' },
  { style: 'hivis', label: 'Safety Crew Vest', pattern: 'hivis' },
  { style: 'tactical', label: 'Tactical Armored Top', pattern: 'camo' },
  { style: 'race_suit', label: 'Pro Race Jacket', pattern: 'stripe', badge: '22' },
];

const GLOVE_STYLES: readonly StyleRecipe[] = [
  { style: 'fingerless', label: 'Fingerless Biker Gloves', pattern: 'solid' },
  { style: 'moto_carbon', label: 'Carbon-Knuckle Moto Gloves', pattern: 'carbon' },
  { style: 'nomex_race', label: 'Pro Racing Gloves', pattern: 'stripe' },
  { style: 'watch_chrono', label: 'Sport Chrono Watch', pattern: 'solid' },
  { style: 'watch_gold', label: 'Luxury Dress Watch', pattern: 'solid' },
  { style: 'combo_watch_glove', label: 'Gloves + Wrist Watch', pattern: 'carbon' },
];

const BAG_STYLES: readonly StyleRecipe[] = [
  { style: 'backpack', label: 'Daypack Backpack', pattern: 'solid' },
  { style: 'tactical_pack', label: 'Molle Tactical Pack', pattern: 'camo' },
  { style: 'moto_shell', label: 'Aero Moto Hardshell', pattern: 'carbon' },
  { style: 'sling', label: 'Crossbody Street Sling', pattern: 'stripe' },
  { style: 'duffel', label: 'Shoulder Duffel Bag', pattern: 'solid' },
  { style: 'chest_rig', label: 'Tactical Chest Rig', pattern: 'carbon' },
];

const PANTS_STYLES: readonly StyleRecipe[] = [
  { style: 'jeans', label: 'Slim Denim Jeans', pattern: 'solid' },
  { style: 'ripped', label: 'Distressed Ripped Jeans', pattern: 'ripped' },
  { style: 'joggers22', label: 'Track Joggers #22', pattern: 'number22', badge: '22' },
  { style: 'cargo', label: 'Cargo Tactical Pants', pattern: 'camo' },
  { style: 'chinos', label: 'Tailored Chinos', pattern: 'solid' },
  { style: 'moto_pants', label: 'Armored Moto Pants', pattern: 'carbon' },
  { style: 'shorts', label: 'Athletic Short Knickers', pattern: 'stripe' },
  { style: 'cargo_shorts', label: 'Knee-Length Knickers', pattern: 'solid' },
  { style: 'skirt', label: 'Pleated Skirt', pattern: 'stripe' },
];

const SHOE_STYLES: readonly StyleRecipe[] = [
  { style: 'timb', label: 'Timberland-Style Work Boots', pattern: 'timberland' },
  { style: 'hightop', label: 'High-Top Court Sneakers', pattern: 'stripe' },
  { style: 'low_skate', label: 'Low Skate Shoes', pattern: 'stripe' },
  { style: 'canvas_hi', label: 'Canvas High-Tops', pattern: 'solid' },
  { style: 'runner', label: 'Mesh Street Runners', pattern: 'stripe' },
  { style: 'slides', label: 'Cushioned Slide Slippers', pattern: 'solid' },
  { style: 'sandals', label: 'Cross-Strap Sandals', pattern: 'solid' },
  { style: 'platform_boot', label: 'Chunky Lug Boots', pattern: 'carbon' },
  { style: 'race_boot', label: 'Pro Driving Boots', pattern: 'carbon' },
];

const HATS_LIST = buildCategoryItems('hats', 'No Hat', HAT_STYLES, PRO_COLORS.slice(0, 14));
const GLASSES_LIST = buildCategoryItems('glasses', 'No Glasses', GLASSES_STYLES, PRO_COLORS.slice(0, 16));
const MASKS_LIST = buildCategoryItems('masks', 'No Mask / Neckwear', MASK_STYLES, PRO_COLORS.slice(0, 17));
const SHIRTS_LIST = buildCategoryItems('shirts', 'Original Model Top', SHIRT_STYLES, PRO_COLORS);
const GLOVES_LIST = buildCategoryItems('gloves', 'Bare Hands', GLOVE_STYLES, PRO_COLORS.slice(0, 18));
const BAGS_LIST = buildCategoryItems('bags', 'No Backpack', BAG_STYLES, PRO_COLORS.slice(0, 17));
const PANTS_LIST = buildCategoryItems('pants', 'Original Model Bottoms', PANTS_STYLES, PRO_COLORS.slice(0, 16));
const SHOES_LIST = buildCategoryItems('shoes', 'Original Shoes', SHOE_STYLES, PRO_COLORS.slice(0, 17));

export const WARDROBE_CATALOG: Readonly<Record<WardrobeCategory, readonly WardrobeItem[]>> = {
  hats: HATS_LIST,
  glasses: GLASSES_LIST,
  masks: MASKS_LIST,
  shirts: SHIRTS_LIST,
  gloves: GLOVES_LIST,
  bags: BAGS_LIST,
  pants: PANTS_LIST,
  shoes: SHOES_LIST,
};

const ALL_WARDROBE_BY_ID = new Map<string, WardrobeItem>();
for (const cat of Object.keys(WARDROBE_CATALOG) as WardrobeCategory[]) {
  for (const item of WARDROBE_CATALOG[cat]) {
    ALL_WARDROBE_BY_ID.set(`${cat}:${item.id}`, item);
    if (item.id !== 'none') {
      ALL_WARDROBE_BY_ID.set(item.id, item);
    }
  }
}

export function getWardrobeItem(category: WardrobeCategory, id: string): WardrobeItem {
  return (
    ALL_WARDROBE_BY_ID.get(`${category}:${id}`) ??
    WARDROBE_CATALOG[category][0]
  );
}

export function getTotalWardrobeItemCount(): number {
  let count = 0;
  for (const cat of Object.keys(WARDROBE_CATALOG) as WardrobeCategory[]) {
    count += WARDROBE_CATALOG[cat].length - 1;
  }
  count += PED_HEAD_CATALOG.length - 1;
  count += (HAIR_STYLE_RECIPES.length - 1) * HAIR_COLOR_SWATCHES.length;
  count += SKIN_TONE_PRESETS.length - 1;
  count += FACIAL_STYLE_ITEMS.length - 1;
  return count;
}

// ---------------------------------------------------------------------------
// Real Mocap Animations Catalog (directly backed by clips.json / clips.bin)
// ---------------------------------------------------------------------------
export const ANIMATION_CATALOG: readonly AnimationCatalogItem[] = [
  // IDLE / STAND
  { id: 'anim_idle_neutral_01', clipBase: 'idle_neutral_01', category: 'idle', label: 'Neutral Stand', slotTarget: 'idle' },
  { id: 'anim_idle_breathe_01', clipBase: 'idle_breathe_01', category: 'idle', label: 'Relaxed Breathe', slotTarget: 'idle' },
  { id: 'anim_idle_look_01', clipBase: 'idle_look_around_01', category: 'idle', label: 'Look Around 1', slotTarget: 'idle' },
  { id: 'anim_idle_look_02', clipBase: 'idle_look_around_02', category: 'idle', label: 'Look Around 2', slotTarget: 'idle' },
  { id: 'anim_idle_wait_01', clipBase: 'idle_waiting_01', category: 'idle', label: 'Street Wait 1', slotTarget: 'idle' },
  { id: 'anim_idle_wait_02', clipBase: 'idle_waiting_02', category: 'idle', label: 'Street Wait 2', slotTarget: 'idle' },
  { id: 'anim_idle_neutral_02', clipBase: 'idle_neutral_02', category: 'idle', label: 'Stance 02', slotTarget: 'idle' },
  { id: 'anim_idle_neutral_03', clipBase: 'idle_neutral_03', category: 'idle', label: 'Stance 03', slotTarget: 'idle' },
  { id: 'anim_idle_neutral_04', clipBase: 'idle_neutral_04', category: 'idle', label: 'Stance 04', slotTarget: 'idle' },
  { id: 'anim_idle_hair', clipBase: 'idle_touch_hair_01', category: 'idle', label: 'Check Hair', slotTarget: 'idle' },
  { id: 'anim_idle_scratch', clipBase: 'idle_scratch_head_01', category: 'idle', label: 'Think / Scratch', slotTarget: 'idle' },

  // WALK (persists into Open-World On-Foot mode)
  { id: 'anim_walk_neutral', clipBase: 'walk_neutral', category: 'walk', label: 'Standard Walk', slotTarget: 'walk' },
  { id: 'anim_walk_cool', clipBase: 'walk_cool_01', category: 'walk', label: 'Cool Swag Walk', slotTarget: 'walk' },
  { id: 'anim_walk_assured', clipBase: 'walk_self-assured', category: 'walk', label: 'Confident Stride', slotTarget: 'walk' },
  { id: 'anim_walk_stroll_01', clipBase: 'walk_stroll_01', category: 'walk', label: 'Casual Stroll 1', slotTarget: 'walk' },
  { id: 'anim_walk_stroll_02', clipBase: 'walk_stroll_02', category: 'walk', label: 'Casual Stroll 2', slotTarget: 'walk' },
  { id: 'anim_walk_fast_01', clipBase: 'walk_fast_01', category: 'walk', label: 'Power Walk 1', slotTarget: 'walk' },
  { id: 'anim_walk_fast_02', clipBase: 'walk_fast_02', category: 'walk', label: 'Power Walk 2', slotTarget: 'walk' },
  { id: 'anim_walk_slow_01', clipBase: 'walk_slow_01', category: 'walk', label: 'Chill Slow Walk', slotTarget: 'walk' },
  { id: 'anim_walk_slow_02', clipBase: 'walk_slow_02', category: 'walk', label: 'Night Cruise Walk', slotTarget: 'walk' },
  { id: 'anim_walk_n02', clipBase: 'walk_neutral_02', category: 'walk', label: 'Natural Stride 2', slotTarget: 'walk' },
  { id: 'anim_walk_n03', clipBase: 'walk_neutral_03', category: 'walk', label: 'Natural Stride 3', slotTarget: 'walk' },

  // RUN (persists into Open-World On-Foot sprint)
  { id: 'anim_run_neutral', clipBase: 'run_neutral', category: 'run', label: 'Standard Run', slotTarget: 'run' },
  { id: 'anim_run_fast_01', clipBase: 'run_fast_01', category: 'run', label: 'Full Sprint', slotTarget: 'run' },
  { id: 'anim_run_fast_02', clipBase: 'run_fast_02', category: 'run', label: 'Track Sprint', slotTarget: 'run' },
  { id: 'anim_run_slow_01', clipBase: 'run_slow_01', category: 'run', label: 'Easy Jog', slotTarget: 'run' },
  { id: 'anim_run_n01', clipBase: 'run_neutral_01', category: 'run', label: 'Street Run', slotTarget: 'run' },

  // EMOTES / GESTURES
  { id: 'anim_wave_01', clipBase: 'wave_01', category: 'emote', label: 'Friendly Wave', slotTarget: 'emote' },
  { id: 'anim_wave_02', clipBase: 'wave_02', category: 'emote', label: 'Big Shoutout Wave', slotTarget: 'emote' },
  { id: 'anim_talk_01', clipBase: 'gestic_talk_neutral_01', category: 'emote', label: 'Crew Chat 1', slotTarget: 'emote' },
  { id: 'anim_talk_02', clipBase: 'gestic_talk_relaxed_01', category: 'emote', label: 'Relaxed Chat', slotTarget: 'emote' },
  { id: 'anim_laugh_01', clipBase: 'gestic_laugh_low', category: 'emote', label: 'Chuckle Laugh', slotTarget: 'emote' },
  { id: 'anim_listen_01', clipBase: 'gestic_listen_relaxed_01', category: 'emote', label: 'Nod & Listen', slotTarget: 'emote' },
  { id: 'anim_door_try', clipBase: 'try_door_outwards', category: 'emote', label: 'Car Door Reach', slotTarget: 'emote' },
  { id: 'anim_crouch', clipBase: 'crouch_in', category: 'emote', label: 'Low Crouch', slotTarget: 'emote' },

  // PHONE / PROPS
  { id: 'anim_phone_talk1', clipBase: 'cell_phone_talk_01', category: 'phone', label: 'Phone Call 1', slotTarget: 'emote' },
  { id: 'anim_phone_talk2', clipBase: 'cell_phone_talk_02', category: 'phone', label: 'Phone Call 2', slotTarget: 'emote' },
  { id: 'anim_phone_text', clipBase: 'cell_phone_textmessage', category: 'phone', label: 'Texting Phone', slotTarget: 'emote' },
  { id: 'anim_take_pic', clipBase: 'take_picture', category: 'phone', label: 'Snap Car Photo', slotTarget: 'emote' },
  { id: 'anim_headphones', clipBase: 'headphones_idle', category: 'phone', label: 'Vibe Headphones', slotTarget: 'idle' },
  { id: 'anim_drink', clipBase: 'drink_idle', category: 'phone', label: 'Hold Coffee / Drink', slotTarget: 'emote' },
  { id: 'anim_bag_hold', clipBase: 'hold_bag_idle_01', category: 'phone', label: 'Carry Bag Stance', slotTarget: 'idle' },
  { id: 'anim_umbrella', clipBase: 'umbrella_idle_01', category: 'phone', label: 'Rain Stance', slotTarget: 'idle' },

  // SIT POSES
  { id: 'anim_sit_neutral', clipBase: 'sit_chair_idle_neutral_01', category: 'sit', label: 'Sit Upright', slotTarget: 'sit' },
  { id: 'anim_sit_relaxed', clipBase: 'sit_chair_idle_relaxed_01', category: 'sit', label: 'Sit Chilled', slotTarget: 'sit' },
  { id: 'anim_sit_look', clipBase: 'sit_chair_idle_look_around', category: 'sit', label: 'Sit Look Around', slotTarget: 'sit' },
];

// ---------------------------------------------------------------------------
// 16 Complete Curated Outfit Packs (1-tap equip, zero fake money)
// ---------------------------------------------------------------------------
export const OUTFIT_PACKS: readonly OutfitPackItem[] = [
  {
    id: 'pack_default',
    label: 'Factory Original',
    subtitle: 'Clean native character look',
    accent: '#9ca3af',
    config: {
      headId: '__match__',
      skinToneId: '__original__',
      hairStyleId: '__original__',
      facialStyleId: 'none',
      bodyBuildId: 'standard',
      hatId: 'none',
      glassesId: 'none',
      maskId: 'none',
      shirtId: 'none',
      glovesId: 'none',
      bagId: 'none',
      pantsId: 'none',
      shoesId: 'none',
    },
  },
  {
    id: 'pack_drift_king',
    label: 'Drift King Pro',
    subtitle: 'Green tee, #22 joggers, helmet & bandana',
    accent: '#22c55e',
    config: {
      hatId: 'hats_mx_open_drift_green',
      glassesId: 'glasses_biker_obsidian',
      maskId: 'masks_bandana_purple',
      shirtId: 'shirts_drift_tee_drift_green',
      glovesId: 'gloves_fingerless_obsidian',
      pantsId: 'pants_joggers22_crimson',
      shoesId: 'shoes_race_boot_obsidian',
    },
  },
  {
    id: 'pack_timb_street',
    label: 'Wheat Timb Street',
    subtitle: 'Nubuck Timberland boots, hoodie, chain & fades',
    accent: '#d97706',
    config: {
      skinToneId: 'skin_cocoa',
      hairStyleId: 'fade',
      hairColor: '#141418',
      hatId: 'hats_cap_back_obsidian',
      glassesId: 'glasses_wayfarer_obsidian',
      maskId: 'masks_chain_gold',
      shirtId: 'shirts_hoodie_obsidian',
      glovesId: 'gloves_watch_gold_gold',
      pantsId: 'pants_ripped_cobalt',
      shoesId: 'shoes_timb_wheat',
    },
  },
  {
    id: 'pack_moto_rider',
    label: 'Superbike Rider',
    subtitle: 'Full-face helmet, padded leather, carbon gloves',
    accent: '#ef4444',
    config: {
      hatId: 'hats_full_helmet_crimson',
      glassesId: 'none',
      maskId: 'masks_balaclava_obsidian',
      shirtId: 'shirts_leather_obsidian',
      glovesId: 'gloves_moto_carbon_crimson',
      bagId: 'bags_moto_shell_obsidian',
      pantsId: 'pants_moto_pants_obsidian',
      shoesId: 'shoes_race_boot_crimson',
    },
  },
  {
    id: 'pack_summer_slides',
    label: 'Cruiser Slides & Knickers',
    subtitle: 'Relaxed shorts, tee & cushioned slippers',
    accent: '#38bdf8',
    config: {
      hatId: 'hats_trucker_cobalt',
      glassesId: 'glasses_aviator_gold',
      shirtId: 'shirts_tee_white',
      pantsId: 'pants_cargo_shorts_khaki',
      shoesId: 'shoes_slides_obsidian',
      walkClipId: 'walk_cool_01',
    },
  },
  {
    id: 'pack_exec_vip',
    label: 'VIP Executive',
    subtitle: 'Tailored suit, luxury gold watch, aviators',
    accent: '#eab308',
    config: {
      hatId: 'none',
      glassesId: 'glasses_rimless_gold',
      maskId: 'none',
      shirtId: 'shirts_blazer_obsidian',
      glovesId: 'gloves_watch_gold_gold',
      pantsId: 'pants_chinos_obsidian',
      shoesId: 'shoes_low_skate_obsidian',
      walkClipId: 'walk_self-assured',
    },
  },
  {
    id: 'pack_desert_sheikh',
    label: 'Desert Cruiser',
    subtitle: 'Keffiyeh headwrap, dark shades, crisp polo',
    accent: '#f59e0b',
    config: {
      hatId: 'hats_keffiyeh_crimson',
      glassesId: 'glasses_aviator_gold',
      shirtId: 'shirts_polo_white',
      glovesId: 'gloves_watch_gold_gold',
      pantsId: 'pants_chinos_khaki',
      shoesId: 'shoes_sandals_espresso',
    },
  },
  {
    id: 'pack_police_patrol',
    label: 'Highway Patrol',
    subtitle: 'Officer cap, aviators, navy uniform',
    accent: '#3b82f6',
    config: {
      hatId: 'hats_police_cap_navy',
      glassesId: 'glasses_aviator_silver',
      shirtId: 'shirts_tactical_navy',
      glovesId: 'gloves_fingerless_obsidian',
      pantsId: 'pants_cargo_navy',
      shoesId: 'shoes_platform_boot_obsidian',
    },
  },
  {
    id: 'pack_crew_builder',
    label: 'Pit Crew & Builder',
    subtitle: 'Hard hat, hi-vis vest, work boots',
    accent: '#facc15',
    config: {
      hatId: 'hats_hardhat_yellow',
      glassesId: 'glasses_biker_orange',
      shirtId: 'shirts_hivis_orange',
      glovesId: 'gloves_moto_carbon_charcoal',
      pantsId: 'pants_cargo_charcoal',
      shoesId: 'shoes_timb_espresso',
    },
  },
  {
    id: 'pack_night_biker',
    label: 'Midnight Red Raglan',
    subtitle: 'Signature bandana, red raglan, fingerless gloves',
    accent: '#dc2626',
    config: {
      hatId: 'none',
      glassesId: 'glasses_cateye_obsidian',
      maskId: 'masks_bandana_crimson',
      shirtId: 'shirts_raglan_charcoal',
      glovesId: 'gloves_fingerless_obsidian',
      pantsId: 'pants_jeans_olive',
      shoesId: 'shoes_canvas_hi_crimson',
    },
  },
  {
    id: 'pack_tactician',
    label: 'Night Ops',
    subtitle: 'Respirator mask, camo chest rig, cargo pants',
    accent: '#64748b',
    config: {
      hatId: 'hats_beanie_obsidian',
      glassesId: 'glasses_goggles_obsidian',
      maskId: 'masks_respirator_obsidian',
      shirtId: 'shirts_tactical_obsidian',
      glovesId: 'gloves_moto_carbon_obsidian',
      bagId: 'bags_tactical_pack_olive',
      pantsId: 'pants_cargo_olive',
      shoesId: 'shoes_platform_boot_obsidian',
    },
  },
  {
    id: 'pack_outlaw',
    label: 'Outlaw Ranch',
    subtitle: 'Cowboy hat, flannel overshirt, wheat Timbs',
    accent: '#b45309',
    config: {
      hatId: 'hats_cowboy_espresso',
      facialStyleId: 'beard_brown',
      shirtId: 'shirts_flannel_crimson',
      pantsId: 'pants_jeans_cobalt',
      shoesId: 'shoes_timb_wheat',
    },
  },
  {
    id: 'pack_skater_90s',
    label: '90s Street Skater',
    subtitle: 'Beanie, plaid flannel, baggy cargos, canvas hi-tops',
    accent: '#a855f7',
    config: {
      hatId: 'hats_beanie_burgundy',
      glassesId: 'glasses_round_silver',
      maskId: 'masks_neck_phones_obsidian',
      shirtId: 'shirts_varsity_purple',
      bagId: 'bags_backpack_obsidian',
      pantsId: 'pants_cargo_khaki',
      shoesId: 'shoes_canvas_hi_purple',
    },
  },
  {
    id: 'pack_ebony_boss',
    label: 'Ebony Track Boss',
    subtitle: 'Deep ebony skin, dreads, gold chrono, varsity',
    accent: '#f59e0b',
    config: {
      skinToneId: 'skin_ebony',
      hairStyleId: 'dreads',
      hairColor: '#141418',
      facialStyleId: 'goatee_black',
      glassesId: 'glasses_aviator_gold',
      maskId: 'masks_chain_gold',
      shirtId: 'shirts_varsity_crimson',
      glovesId: 'gloves_watch_gold_gold',
      pantsId: 'pants_joggers22_obsidian',
      shoesId: 'shoes_hightop_crimson',
    },
  },
  {
    id: 'pack_cobalt_sprint',
    label: 'Cobalt Track Runner',
    subtitle: 'Aero runners, blue court hi-tops, sporty knit',
    accent: '#2563eb',
    config: {
      hatId: 'hats_cap_cobalt',
      glassesId: 'glasses_shutter_ice_blue',
      shirtId: 'shirts_race_suit_cobalt',
      bagId: 'bags_sling_cobalt',
      pantsId: 'pants_joggers22_navy',
      shoesId: 'shoes_hightop_ice_blue',
    },
  },
  {
    id: 'pack_flannel_sand',
    label: 'Weekend Lounge',
    subtitle: 'Beanie, flannel, short knickers & comfy slides',
    accent: '#10b981',
    config: {
      hatId: 'hats_beanie_olive',
      shirtId: 'shirts_flannel_olive',
      pantsId: 'pants_shorts_obsidian',
      shoesId: 'shoes_slides_white',
    },
  },
];

export function createDefaultWardrobeConfig(): WardrobeConfig {
  return {
    headId: '__match__',
    skinToneId: '__original__',
    hairStyleId: '__original__',
    hairColor: '#141418',
    facialStyleId: 'none',
    bodyBuildId: 'standard',
    hatId: 'none',
    glassesId: 'none',
    maskId: 'none',
    shirtId: 'none',
    glovesId: 'none',
    bagId: 'none',
    pantsId: 'none',
    shoesId: 'none',
    idleClipId: 'idle_neutral_01',
    walkClipId: 'walk_neutral',
    runClipId: 'run_neutral',
    sitClipId: 'sit_chair_idle_neutral_01',
    emoteClipId: 'wave_01',
  };
}

export function normalizeWardrobeConfig(
  raw: Partial<WardrobeConfig> | null | undefined,
): WardrobeConfig {
  const def = createDefaultWardrobeConfig();
  if (!raw || typeof raw !== 'object') return def;
  const pickStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim().slice(0, 64) : fallback;
  return {
    headId: pickStr(raw.headId, def.headId),
    skinToneId: pickStr(raw.skinToneId, def.skinToneId),
    hairStyleId: pickStr(raw.hairStyleId, def.hairStyleId),
    hairColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.hairColor ?? ''))
      ? String(raw.hairColor)
      : def.hairColor,
    facialStyleId: pickStr(raw.facialStyleId, def.facialStyleId),
    bodyBuildId: pickStr(raw.bodyBuildId, def.bodyBuildId),
    hatId: pickStr(raw.hatId, def.hatId),
    glassesId: pickStr(raw.glassesId, def.glassesId),
    maskId: pickStr(raw.maskId, def.maskId),
    shirtId: pickStr(raw.shirtId, def.shirtId),
    glovesId: pickStr(raw.glovesId, def.glovesId),
    bagId: pickStr(raw.bagId, def.bagId),
    pantsId: pickStr(raw.pantsId, def.pantsId),
    shoesId: pickStr(raw.shoesId, def.shoesId),
    idleClipId: pickStr(raw.idleClipId, def.idleClipId),
    walkClipId: pickStr(raw.walkClipId, def.walkClipId),
    runClipId: pickStr(raw.runClipId, def.runClipId),
    sitClipId: pickStr(raw.sitClipId, def.sitClipId),
    emoteClipId: pickStr(raw.emoteClipId, def.emoteClipId),
  };
}

export function getSkinTonePreset(id: string): SkinTonePreset {
  return SKIN_TONE_PRESETS.find((s) => s.id === id) ?? SKIN_TONE_PRESETS[0];
}

export function getBodyBuildPreset(id: string): BodyBuildItem {
  return BODY_BUILD_ITEMS.find((b) => b.id === id) ?? BODY_BUILD_ITEMS[0];
}

export function getFacialStylePreset(id: string): FacialStyleItem {
  return FACIAL_STYLE_ITEMS.find((f) => f.id === id) ?? FACIAL_STYLE_ITEMS[0];
}
