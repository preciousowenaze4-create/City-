import type { PedGender } from './pedAssetLibrary';
import type { WearableModelSpec } from './wearableAssetLoader';

export type WardrobeSectionTab = 'appearance' | 'wardrobe' | 'animations' | 'packs';

export type AppearanceCategory = 'head' | 'hair' | 'skin' | 'build';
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
  /** Hair color mode ('__original__' or 'custom') */
  hairStyleId: string;
  /** Hair hex color applied to real hair vertices */
  hairColor: string;
  /** Reserved legacy field kept for storage backward-compatibility */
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
  hex: string;
  group: 'black' | 'brown' | 'olive' | 'fair' | 'original';
  targetLuma: number;
}

export interface HairColorSwatch {
  id: string;
  label: string;
  hex: string;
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
  | 'carbon'
  | 'hivis'
  | 'ripped'
  | 'number22';

export type WardrobeGenderTag = 'm' | 'f' | 'unisex';

export interface WardrobeItem {
  id: string;
  category: WardrobeCategory;
  label: string;
  shortLabel: string;
  style: string;
  gender?: WardrobeGenderTag;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  pattern: WardrobePattern;
  badgeText?: string;
  /** Real 3D .glb/.gltf model specification (for physical 3D wearables) */
  model?: WearableModelSpec;
  /** Optional explicit left/right split models for asymmetric paired footwear */
  shoeLeftModel?: WearableModelSpec;
  shoeRightModel?: WearableModelSpec;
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
  gender?: WardrobeGenderTag;
  config: Partial<WardrobeConfig>;
}

// ---------------------------------------------------------------------------
// 53 Real Scanned Bip01 Avatars & Heads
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
// 24 Real-Time Skin Tones (Deep Onyx Black -> Fair) applied directly on real skin texels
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

export const BODY_BUILD_ITEMS: readonly BodyBuildItem[] = [
  { id: 'standard', label: 'Standard Fit', shoulderScale: 1.0, chestDepth: 1.0, waistScale: 1.0, heightScale: 1.0 },
  { id: 'slim', label: 'Slim Track', shoulderScale: 0.94, chestDepth: 0.94, waistScale: 0.92, heightScale: 1.0 },
  { id: 'athletic', label: 'Athletic Build', shoulderScale: 1.05, chestDepth: 1.04, waistScale: 0.98, heightScale: 1.01 },
  { id: 'broad', label: 'Broad Shoulders', shoulderScale: 1.11, chestDepth: 1.08, waistScale: 1.02, heightScale: 1.02 },
  { id: 'compact', label: 'Compact Racer', shoulderScale: 0.98, chestDepth: 0.99, waistScale: 0.98, heightScale: 0.96 },
  { id: 'tall', label: 'Tall Pro', shoulderScale: 1.03, chestDepth: 1.02, waistScale: 0.98, heightScale: 1.05 },
];

// ---------------------------------------------------------------------------
// Verified Real 3D .glb/.gltf Wardrobe Assets (Zero Procedural Primitives)
// ---------------------------------------------------------------------------
const URLS = {
  // Eyewear
  khronosShades: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/SunglassesKhronos/glTF-Binary/SunglassesKhronos.glb',
  wrGlasses1: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOGlasses/assets/models3D/glasses1.glb',
  wrGlasses2: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOGlasses/assets/models3D/glasses2.glb',
  mClassicBlack: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/classic_black_oval.glb',
  mYellow: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/glasses_yellow.glb',
  mAviator: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/sunglasses_aviator_round.glb',
  mHeart: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/sunglasses_square.glb',
  emSunGlasses: 'https://raw.githubusercontent.com/EMTIAZ-RUET/face-filter-app/main/models/sun_glasses_fbx_346kb.glb',
  br01: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-01/scene.gltf',
  br02: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-02/scene.gltf',
  br03: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-03/scene.gltf',
  br04: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-04/scene.gltf',
  br05: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-05/scene.gltf',
  br06: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-06/scene.gltf',
  br07: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-07/scene.gltf',

  // Headwear
  wrMotoHelm: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHelmet/assets/models3D/motorcycleHelmet.glb',
  pfSkateHelm: 'https://polyfork.dev/cdn/skate-helmet-cf1e6e.glb',
  pfSteelHelm: 'https://polyfork.dev/cdn/steel-helmet-f5aa7d.glb',
  khrFlightHelm: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/FlightHelmet/glTF/FlightHelmet.gltf',
  pfRideCap: 'https://polyfork.dev/cdn/fur-trimmed-felt-riding-c69cda.glb',
  sbFedora: 'https://raw.githubusercontent.com/ukkas234/sandbox-hat/main/sandbox-fedora.glb',
  wrHatGltf: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHat/dev/hat3DModel/GLTF/scene.gltf',
  emLuffyHat: 'https://raw.githubusercontent.com/EMTIAZ-RUET/face-filter-app/main/models/luffy_hat.glb',
  pfCrown: 'https://polyfork.dev/cdn/crown-a294ce.glb',

  // Audio / Masks / Chains
  wrHeadphones: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHelmet/assets/models3D/headphones.glb',
  pfHeadphones: 'https://polyfork.dev/cdn/headphones-d3e940.glb',
  wrJokerMask: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/flexibleMask/assets/joker.glb',
  wrTigerMask: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/flexibleMask/assets/tiger.glb',
  wrPantherChain: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTONecklace/assets/models3D/blackPanther.glb',

  // Bags & School Backpacks
  pfPupilBag: 'https://polyfork.dev/cdn/pupil-backpack-d9b5fb.glb',
  pfAdvBag: 'https://polyfork.dev/cdn/adventurer-s-backpack-b1365c.glb',
  pfSatchel: 'https://polyfork.dev/cdn/leather-belt-satchel-5bb107.glb',
  pfKitBag: 'https://polyfork.dev/cdn/kit-bag-7d617f.glb',
  waJetpack: 'https://raw.githubusercontent.com/osgeolabUD-org/webaverse_assets/master/jetpack.glb',

  // Footwear
  svNike: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/NikeShoe.glb',
  svAdidas: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Adidas.glb',
  svPuma: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Puma.glb',
  svNb: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Nbshoe.glb',
  svSneakers: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Sneakers.glb',
  khronosShoe: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/MaterialsVariantsShoe/glTF-Binary/MaterialsVariantsShoe.glb',

  // Wristwear
  khronosWatch: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/ChronographWatch/glTF-Binary/ChronographWatch.glb',
  pfPocketWatch: 'https://polyfork.dev/cdn/pocket-watch-mount-f8ec49.glb',
} as const;

function noneItem(category: WardrobeCategory, label: string): WardrobeItem {
  return {
    id: 'none',
    category,
    label,
    shortLabel: 'Default',
    style: 'none',
    primaryColor: '#252830',
    secondaryColor: '#1a1c22',
    accentColor: '#9ca3af',
    pattern: 'solid',
    price: 0,
  };
}

const HATS_LIST: WardrobeItem[] = [
  noneItem('hats', 'No Hat'),
  {
    id: 'hat_moto_agv',
    category: 'hats',
    gender: 'unisex',
    label: 'AGV Racing Helmet',
    shortLabel: 'AGV Helmet',
    style: 'full_helmet',
    primaryColor: '#b82028',
    secondaryColor: '#181a1f',
    accentColor: '#f2f4f7',
    pattern: 'carbon',
    model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.62, seatBiasZ: -0.015 },
    price: 0,
  },
  {
    id: 'hat_moto_stealth',
    category: 'hats',
    gender: 'm',
    label: 'Stealth Black Helmet',
    shortLabel: 'Stealth Helm',
    style: 'full_helmet',
    primaryColor: '#1c1e24',
    secondaryColor: '#111216',
    accentColor: '#d4af37',
    pattern: 'carbon',
    model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.62, seatBiasZ: -0.015, tintPrimary: '#24272f' },
    price: 0,
  },
  {
    id: 'hat_moto_white',
    category: 'hats',
    gender: 'unisex',
    label: 'Pearl Track Helmet',
    shortLabel: 'Pearl Helmet',
    style: 'full_helmet',
    primaryColor: '#eceef2',
    secondaryColor: '#22262e',
    accentColor: '#e11d48',
    pattern: 'stripe',
    model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.62, seatBiasZ: -0.015, tintPrimary: '#eef2f6' },
    price: 0,
  },
  {
    id: 'hat_moto_rose',
    category: 'hats',
    gender: 'f',
    label: 'Rose Gold Track Helmet',
    shortLabel: 'Rose Helmet',
    style: 'full_helmet',
    primaryColor: '#d47f92',
    secondaryColor: '#241a1d',
    accentColor: '#fde4e9',
    pattern: 'stripe',
    model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.62, seatBiasZ: -0.015, tintPrimary: '#cc6e84' },
    price: 0,
  },
  {
    id: 'hat_flight_aviator',
    category: 'hats',
    gender: 'unisex',
    label: 'Leather Aviator Helmet',
    shortLabel: 'Aviator Helm',
    style: 'flight_helmet',
    primaryColor: '#5c3c24',
    secondaryColor: '#1b1d21',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: {
      url: URLS.khrFlightHelm,
      rotYDeg: 180,
      meshIncludePattern: 'LeatherParts_low|GlassPlastic_low|Lenses_low',
      fitScale: 1.0,
      seatBiasY: 0.68,
      seatBiasZ: -0.014,
    },
    price: 0,
  },
  {
    id: 'hat_tactical_olive',
    category: 'hats',
    gender: 'm',
    label: 'Tactical Steel Helmet',
    shortLabel: 'Tactical Helm',
    style: 'tactical_helmet',
    primaryColor: '#485436',
    secondaryColor: '#2d3621',
    accentColor: '#c4b898',
    pattern: 'camo',
    model: { url: URLS.pfSteelHelm, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.42, seatBiasZ: -0.008 },
    price: 0,
  },
  {
    id: 'hat_tactical_black',
    category: 'hats',
    gender: 'm',
    label: 'Night Ops Helmet',
    shortLabel: 'Night Ops',
    style: 'tactical_helmet',
    primaryColor: '#1d2026',
    secondaryColor: '#14161a',
    accentColor: '#9ca3af',
    pattern: 'carbon',
    model: { url: URLS.pfSteelHelm, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.42, seatBiasZ: -0.008, tintPrimary: '#232730' },
    price: 0,
  },
  {
    id: 'hat_skate_cobalt',
    category: 'hats',
    gender: 'unisex',
    label: 'Cobalt Skate Helmet',
    shortLabel: 'Skate Blue',
    style: 'open_helmet',
    primaryColor: '#1d4da8',
    secondaryColor: '#151820',
    accentColor: '#f5c400',
    pattern: 'solid',
    model: { url: URLS.pfSkateHelm, rotYDeg: 0, fitScale: 1.04, seatBiasY: 0.48, seatBiasZ: -0.01 },
    price: 0,
  },
  {
    id: 'hat_skate_obsidian',
    category: 'hats',
    gender: 'm',
    label: 'Matte Black Skate',
    shortLabel: 'Black Skate',
    style: 'open_helmet',
    primaryColor: '#1c1e24',
    secondaryColor: '#14161a',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.pfSkateHelm, rotYDeg: 0, fitScale: 1.04, seatBiasY: 0.48, seatBiasZ: -0.01, tintPrimary: '#23262e' },
    price: 0,
  },
  {
    id: 'hat_fedora_charcoal',
    category: 'hats',
    gender: 'm',
    label: 'Executive Charcoal Fedora',
    shortLabel: 'Fedora Black',
    style: 'fedora',
    primaryColor: '#24262b',
    secondaryColor: '#141518',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: { url: URLS.sbFedora, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.28 },
    price: 0,
  },
  {
    id: 'hat_wide_brim',
    category: 'hats',
    gender: 'f',
    label: 'Classic Wide-Brim Hat',
    shortLabel: 'Wide Brim',
    style: 'fedora',
    primaryColor: '#3a2b20',
    secondaryColor: '#201811',
    accentColor: '#c9a326',
    pattern: 'solid',
    model: { url: URLS.wrHatGltf, rotYDeg: 180, fitScale: 1.04, seatBiasY: 0.26 },
    price: 0,
  },
  {
    id: 'hat_straw_cruiser',
    category: 'hats',
    gender: 'f',
    label: 'Woven Sun Straw Hat',
    shortLabel: 'Sun Hat',
    style: 'straw',
    primaryColor: '#d8b467',
    secondaryColor: '#b82028',
    accentColor: '#f5d90a',
    pattern: 'solid',
    model: { url: URLS.emLuffyHat, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.24 },
    price: 0,
  },
  {
    id: 'hat_crown_gold',
    category: 'hats',
    gender: 'f',
    label: 'Royal Gold Crown',
    shortLabel: 'Gold Crown',
    style: 'crown',
    primaryColor: '#d4af37',
    secondaryColor: '#8c6b10',
    accentColor: '#ffffff',
    pattern: 'solid',
    model: { url: URLS.pfCrown, rotYDeg: 0, fitScale: 0.94, seatBiasY: 0.16 },
    price: 0,
  },
];

const GLASSES_LIST: WardrobeItem[] = [
  noneItem('glasses', 'No Eyewear'),
  {
    id: 'gls_khronos_obsidian',
    category: 'glasses',
    label: 'Khronos Polarized Black',
    shortLabel: 'Studio Black',
    style: 'wayfarer',
    primaryColor: '#181a1f',
    secondaryColor: '#0f1014',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: { url: URLS.khronosShades, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_aviator_gold',
    category: 'glasses',
    label: 'Classic Gold Aviators',
    shortLabel: 'Gold Aviator',
    style: 'aviator',
    primaryColor: '#c9a227',
    secondaryColor: '#161b22',
    accentColor: '#facc15',
    pattern: 'solid',
    model: { url: URLS.br05, rotYDeg: 180, fitScale: 0.98 },
    price: 0,
  },
  {
    id: 'gls_vto_wayfarer',
    category: 'glasses',
    label: 'Midnight Wayfarer Shades',
    shortLabel: 'Wayfarer',
    style: 'wayfarer',
    primaryColor: '#15171c',
    secondaryColor: '#252830',
    accentColor: '#9ca3af',
    pattern: 'solid',
    model: { url: URLS.wrGlasses1, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_vto_goldrim',
    category: 'glasses',
    label: 'Gold-Bridge Noir Shades',
    shortLabel: 'Noir Gold',
    style: 'wayfarer',
    primaryColor: '#22242a',
    secondaryColor: '#c8a034',
    accentColor: '#f5d90a',
    pattern: 'solid',
    model: { url: URLS.wrGlasses2, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_oval_black',
    category: 'glasses',
    label: 'Retro Oval Blacks',
    shortLabel: 'Oval Black',
    style: 'oval',
    primaryColor: '#141518',
    secondaryColor: '#26282e',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.mClassicBlack, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_amber_yellow',
    category: 'glasses',
    label: 'Solar Amber Street',
    shortLabel: 'Amber Shade',
    style: 'square',
    primaryColor: '#e3b819',
    secondaryColor: '#22252b',
    accentColor: '#f59e0b',
    pattern: 'solid',
    model: { url: URLS.mYellow, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_round_aviator',
    category: 'glasses',
    label: 'Wire Round Sunglasses',
    shortLabel: 'Wire Round',
    style: 'round',
    primaryColor: '#485460',
    secondaryColor: '#161a1f',
    accentColor: '#cbd5e1',
    pattern: 'solid',
    model: { url: URLS.mAviator, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_heart_frames',
    category: 'glasses',
    label: 'Heart Designer Shades',
    shortLabel: 'Heart Frames',
    style: 'heart',
    primaryColor: '#cc3b66',
    secondaryColor: '#2e1620',
    accentColor: '#fda4af',
    pattern: 'solid',
    model: { url: URLS.mHeart, rotYDeg: 180, fitScale: 0.95 },
    price: 0,
  },
  {
    id: 'gls_sport_shield',
    category: 'glasses',
    label: 'Dark Track Wrap Shades',
    shortLabel: 'Track Wrap',
    style: 'biker',
    primaryColor: '#181b20',
    secondaryColor: '#0e1116',
    accentColor: '#38bdf8',
    pattern: 'carbon',
    model: { url: URLS.emSunGlasses, rotYDeg: 0, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_clubmaster_01',
    category: 'glasses',
    label: 'Clubmaster Dark',
    shortLabel: 'Clubmaster',
    style: 'wayfarer',
    primaryColor: '#1b1d22',
    secondaryColor: '#8d6e4e',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: { url: URLS.br01, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_navigator_02',
    category: 'glasses',
    label: 'Navigator Tint',
    shortLabel: 'Navigator',
    style: 'square',
    primaryColor: '#2c3038',
    secondaryColor: '#1a1d24',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.br02, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_racer_03',
    category: 'glasses',
    label: 'Aero Racer Frames',
    shortLabel: 'Aero Racer',
    style: 'biker',
    primaryColor: '#1d4da8',
    secondaryColor: '#151820',
    accentColor: '#93c5fd',
    pattern: 'solid',
    model: { url: URLS.br03, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_optical_04',
    category: 'glasses',
    label: 'Studio Optical Tortoise',
    shortLabel: 'Optical Pro',
    style: 'optical',
    primaryColor: '#5c3c24',
    secondaryColor: '#241810',
    accentColor: '#f3f4f6',
    pattern: 'solid',
    model: { url: URLS.br04, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_round_06',
    category: 'glasses',
    label: 'Vintage Gold Round',
    shortLabel: 'Vintage Round',
    style: 'round',
    primaryColor: '#b58d34',
    secondaryColor: '#221d14',
    accentColor: '#fef08a',
    pattern: 'solid',
    model: { url: URLS.br06, rotYDeg: 180, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'gls_oversized_07',
    category: 'glasses',
    label: 'Oversized Cruise Shades',
    shortLabel: 'Cruise Shade',
    style: 'square',
    primaryColor: '#262328',
    secondaryColor: '#141215',
    accentColor: '#f5d90a',
    pattern: 'solid',
    model: { url: URLS.br07, rotYDeg: 180, fitScale: 0.98 },
    price: 0,
  },
];

const MASKS_LIST: WardrobeItem[] = [
  noneItem('masks', 'No Headgear / Chain'),
  {
    id: 'mask_panther_chain',
    category: 'masks',
    gender: 'unisex',
    label: 'Silver Claw Necklace',
    shortLabel: 'Claw Chain',
    style: 'necklace',
    primaryColor: '#cbd5e1',
    secondaryColor: '#1e2430',
    accentColor: '#f8fafc',
    pattern: 'solid',
    model: { url: URLS.wrPantherChain, rotYDeg: 180, fitScale: 1.0 },
    price: 0,
  },
  {
    id: 'mask_joker_face',
    category: 'masks',
    gender: 'm',
    label: 'Street Joker Mask',
    shortLabel: 'Joker Mask',
    style: 'face_mask',
    primaryColor: '#eceef2',
    secondaryColor: '#b82028',
    accentColor: '#22c55e',
    pattern: 'solid',
    model: { url: URLS.wrJokerMask, rotYDeg: 180, fitScale: 1.02 },
    price: 0,
  },
  {
    id: 'mask_tiger_face',
    category: 'masks',
    gender: 'unisex',
    label: 'Bengal Tiger Mask',
    shortLabel: 'Tiger Mask',
    style: 'face_mask',
    primaryColor: '#d97724',
    secondaryColor: '#181a1f',
    accentColor: '#fde68a',
    pattern: 'solid',
    model: { url: URLS.wrTigerMask, rotYDeg: 180, fitScale: 1.02 },
    price: 0,
  },
  {
    id: 'mask_studio_headphones',
    category: 'masks',
    gender: 'unisex',
    label: 'Pro Studio Headphones',
    shortLabel: 'Studio Cans',
    style: 'headphones',
    primaryColor: '#262930',
    secondaryColor: '#15171c',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.02, seatBiasY: 0.5 },
    price: 0,
  },
  {
    id: 'mask_studio_crimson',
    category: 'masks',
    gender: 'm',
    label: 'Crimson DJ Headphones',
    shortLabel: 'Crimson DJ',
    style: 'headphones',
    primaryColor: '#b82028',
    secondaryColor: '#181a1f',
    accentColor: '#ffffff',
    pattern: 'solid',
    model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.02, seatBiasY: 0.5, tintPrimary: '#b82028' },
    price: 0,
  },
  {
    id: 'mask_compact_phones',
    category: 'masks',
    gender: 'unisex',
    label: 'Wireless Street Phones',
    shortLabel: 'Street Phones',
    style: 'headphones',
    primaryColor: '#2a2e38',
    secondaryColor: '#17191f',
    accentColor: '#38bdf8',
    pattern: 'solid',
    model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.04, seatBiasY: 0.55 },
    price: 0,
  },
  {
    id: 'mask_compact_white',
    category: 'masks',
    gender: 'f',
    label: 'Pearl White Headphones',
    shortLabel: 'Pearl Phones',
    style: 'headphones',
    primaryColor: '#eceef2',
    secondaryColor: '#9ca3af',
    accentColor: '#111827',
    pattern: 'solid',
    model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.04, seatBiasY: 0.55, tintPrimary: '#eef1f6' },
    price: 0,
  },
];

const BAGS_LIST: WardrobeItem[] = [
  noneItem('bags', 'No Backpack'),
  {
    id: 'bag_school_navy',
    category: 'bags',
    gender: 'unisex',
    label: 'Classic Canvas Backpack',
    shortLabel: 'Canvas Pack',
    style: 'school_bag',
    primaryColor: '#25334a',
    secondaryColor: '#141b26',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0 },
    price: 0,
  },
  {
    id: 'bag_school_obsidian',
    category: 'bags',
    gender: 'm',
    label: 'Obsidian Street Pack',
    shortLabel: 'Black Pack',
    style: 'school_bag',
    primaryColor: '#1e2026',
    secondaryColor: '#111216',
    accentColor: '#9ca3af',
    pattern: 'solid',
    model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#242730', tintSecondary: '#13151b' },
    price: 0,
  },
  {
    id: 'bag_school_crimson',
    category: 'bags',
    gender: 'f',
    label: 'Burgundy Daypack',
    shortLabel: 'Wine Pack',
    style: 'school_bag',
    primaryColor: '#6e212b',
    secondaryColor: '#1e1518',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#7d2431', tintSecondary: '#1e181b' },
    price: 0,
  },
  {
    id: 'bag_adv_olive',
    category: 'bags',
    gender: 'm',
    label: 'Expedition Rucksack',
    shortLabel: 'Rucksack',
    style: 'rucksack',
    primaryColor: '#485436',
    secondaryColor: '#2d3621',
    accentColor: '#c4b898',
    pattern: 'camo',
    model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.02 },
    price: 0,
  },
  {
    id: 'bag_adv_obsidian',
    category: 'bags',
    gender: 'm',
    label: 'Tactical Black Pack',
    shortLabel: 'Tactical Pack',
    style: 'rucksack',
    primaryColor: '#23262e',
    secondaryColor: '#16181d',
    accentColor: '#9ca3af',
    pattern: 'carbon',
    model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.02, tintPrimary: '#262932' },
    price: 0,
  },
  {
    id: 'bag_satchel_leather',
    category: 'bags',
    gender: 'f',
    label: 'Brown Leather Satchel',
    shortLabel: 'Satchel',
    style: 'satchel',
    primaryColor: '#5c3822',
    secondaryColor: '#362012',
    accentColor: '#d4af37',
    pattern: 'solid',
    model: { url: URLS.pfSatchel, rotYDeg: 0, fitScale: 0.96 },
    price: 0,
  },
  {
    id: 'bag_kit_duffel',
    category: 'bags',
    gender: 'unisex',
    label: 'Canvas Track Duffel',
    shortLabel: 'Track Duffel',
    style: 'duffel',
    primaryColor: '#50564d',
    secondaryColor: '#292d27',
    accentColor: '#d4c39c',
    pattern: 'solid',
    model: { url: URLS.pfKitBag, rotYDeg: 0, fitScale: 1.04 },
    price: 0,
  },
  {
    id: 'bag_street_jetpack',
    category: 'bags',
    gender: 'm',
    label: 'Aero Thruster Pack',
    shortLabel: 'Jetpack',
    style: 'jetpack',
    primaryColor: '#3c4654',
    secondaryColor: '#181c24',
    accentColor: '#38bdf8',
    pattern: 'carbon',
    model: { url: URLS.waJetpack, rotYDeg: 180, fitScale: 1.04 },
    price: 0,
  },
];

const SHOES_LIST: WardrobeItem[] = [
  noneItem('shoes', 'Original Shoes'),
  {
    id: 'shoe_nike_classic',
    category: 'shoes',
    label: 'Nike Air Street',
    shortLabel: 'Nike Air',
    style: 'sneaker',
    primaryColor: '#e5e7eb',
    secondaryColor: '#181a1f',
    accentColor: '#ef4444',
    pattern: 'solid',
    model: { url: URLS.svNike, rotYDeg: 180, fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_nike_obsidian',
    category: 'shoes',
    label: 'Nike Air Obsidian',
    shortLabel: 'Nike Black',
    style: 'sneaker',
    primaryColor: '#20242c',
    secondaryColor: '#111318',
    accentColor: '#f5f5f5',
    pattern: 'solid',
    model: { url: URLS.svNike, rotYDeg: 180, fitScale: 1.08, tintPrimary: '#2a2e38' },
    price: 0,
  },
  {
    id: 'shoe_nike_crimson',
    category: 'shoes',
    label: 'Nike Air Crimson',
    shortLabel: 'Nike Red',
    style: 'sneaker',
    primaryColor: '#b82028',
    secondaryColor: '#181a1f',
    accentColor: '#ffffff',
    pattern: 'solid',
    model: { url: URLS.svNike, rotYDeg: 180, fitScale: 1.08, tintPrimary: '#c62828' },
    price: 0,
  },
  {
    id: 'shoe_adidas_white',
    category: 'shoes',
    label: 'Adidas Court Pro',
    shortLabel: 'Adidas Court',
    style: 'sneaker',
    primaryColor: '#f3f4f6',
    secondaryColor: '#1d4da8',
    accentColor: '#181a1f',
    pattern: 'stripe',
    model: { url: URLS.svAdidas, rotYDeg: 180, fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_adidas_obsidian',
    category: 'shoes',
    label: 'Adidas Stealth Black',
    shortLabel: 'Adidas Black',
    style: 'sneaker',
    primaryColor: '#1f232b',
    secondaryColor: '#111318',
    accentColor: '#e5e7eb',
    pattern: 'stripe',
    model: { url: URLS.svAdidas, rotYDeg: 180, fitScale: 1.08, tintPrimary: '#2a2e36' },
    price: 0,
  },
  {
    id: 'shoe_puma_runner',
    category: 'shoes',
    label: 'Puma RS Runner',
    shortLabel: 'Puma RS',
    style: 'runner',
    primaryColor: '#d4d8df',
    secondaryColor: '#22262e',
    accentColor: '#f59e0b',
    pattern: 'solid',
    model: { url: URLS.svPuma, rotYDeg: 180, fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_puma_cobalt',
    category: 'shoes',
    label: 'Puma RS Cobalt',
    shortLabel: 'Puma Blue',
    style: 'runner',
    primaryColor: '#1d4da8',
    secondaryColor: '#152038',
    accentColor: '#f3f4f6',
    pattern: 'solid',
    model: { url: URLS.svPuma, rotYDeg: 180, fitScale: 1.08, tintPrimary: '#2d63c8' },
    price: 0,
  },
  {
    id: 'shoe_nb_slate',
    category: 'shoes',
    label: 'New Balance 574',
    shortLabel: 'NB 574',
    style: 'runner',
    primaryColor: '#6b7280',
    secondaryColor: '#e5e7eb',
    accentColor: '#1e293b',
    pattern: 'solid',
    model: { url: URLS.svNb, rotYDeg: 180, fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_nb_wheat',
    category: 'shoes',
    label: 'NB 574 Wheat Tan',
    shortLabel: 'NB Wheat',
    style: 'runner',
    primaryColor: '#c68a3e',
    secondaryColor: '#5c3419',
    accentColor: '#f3f4f6',
    pattern: 'solid',
    model: { url: URLS.svNb, rotYDeg: 180, fitScale: 1.08, tintPrimary: '#d1984a' },
    price: 0,
  },
  {
    id: 'shoe_converse_hi',
    category: 'shoes',
    label: 'Converse Chuck Hi-Top',
    shortLabel: 'Chuck Hi-Top',
    style: 'hightop',
    primaryColor: '#242730',
    secondaryColor: '#eceef2',
    accentColor: '#d1d5db',
    pattern: 'solid',
    model: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.08 },
    shoeLeftModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'lConv', fitScale: 1.08 },
    shoeRightModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_converse_crimson',
    category: 'shoes',
    label: 'Converse Chuck Crimson',
    shortLabel: 'Chuck Red',
    style: 'hightop',
    primaryColor: '#b82028',
    secondaryColor: '#eceef2',
    accentColor: '#ffffff',
    pattern: 'solid',
    model: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.08, tintPrimary: '#c92a2a' },
    shoeLeftModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'lConv', fitScale: 1.08, tintPrimary: '#c92a2a' },
    shoeRightModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.08, tintPrimary: '#c92a2a' },
    price: 0,
  },
  {
    id: 'shoe_khronos_street',
    category: 'shoes',
    label: 'Street Trainer Pro',
    shortLabel: 'Trainer Pro',
    style: 'sneaker',
    primaryColor: '#9ca3af',
    secondaryColor: '#1f232b',
    accentColor: '#38bdf8',
    pattern: 'solid',
    model: { url: URLS.khronosShoe, rotYDeg: 90, fitScale: 1.08 },
    price: 0,
  },
  {
    id: 'shoe_khronos_dark',
    category: 'shoes',
    label: 'Trainer Pro Midnight',
    shortLabel: 'Trainer Black',
    style: 'sneaker',
    primaryColor: '#1f242d',
    secondaryColor: '#111318',
    accentColor: '#f5d90a',
    pattern: 'solid',
    model: { url: URLS.khronosShoe, rotYDeg: 90, fitScale: 1.08, tintPrimary: '#2a2f3a' },
    price: 0,
  },
];

const GLOVES_LIST: WardrobeItem[] = [
  noneItem('gloves', 'Bare Hands'),
  {
    id: 'glv_watch_chrono',
    category: 'gloves',
    label: 'Khronos Steel Watch',
    shortLabel: 'Steel Watch',
    style: 'watch_chrono',
    primaryColor: '#b6bec9',
    secondaryColor: '#1b1f26',
    accentColor: '#e5e7eb',
    pattern: 'solid',
    model: { url: URLS.khronosWatch, rotYDeg: 0, fitScale: 1.0 },
    price: 0,
  },
  {
    id: 'glv_watch_gold',
    category: 'gloves',
    label: 'Gold Chronograph Watch',
    shortLabel: 'Gold Watch',
    style: 'watch_gold',
    primaryColor: '#d4af37',
    secondaryColor: '#181a1f',
    accentColor: '#fff0c2',
    pattern: 'solid',
    model: { url: URLS.khronosWatch, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#d4af37' },
    price: 0,
  },
  {
    id: 'glv_wrist_dial',
    category: 'gloves',
    label: 'Heritage Brass Watch',
    shortLabel: 'Brass Watch',
    style: 'watch_vintage',
    primaryColor: '#c79b2c',
    secondaryColor: '#241710',
    accentColor: '#f5e1a4',
    pattern: 'solid',
    model: { url: URLS.pfPocketWatch, rotYDeg: 0, fitScale: 0.9 },
    price: 0,
  },
  {
    id: 'glv_driver_black',
    category: 'gloves',
    label: 'Black Leather Driving Gloves',
    shortLabel: 'Leather Gloves',
    style: 'leather_gloves',
    primaryColor: '#1b1d22',
    secondaryColor: '#2c3038',
    accentColor: '#d4af37',
    pattern: 'carbon',
    price: 0,
  },
  {
    id: 'glv_driver_crimson',
    category: 'gloves',
    label: 'Crimson Nomex Race Gloves',
    shortLabel: 'Race Gloves',
    style: 'nomex_gloves',
    primaryColor: '#b82028',
    secondaryColor: '#181a1f',
    accentColor: '#ffffff',
    pattern: 'stripe',
    price: 0,
  },
];

// Curated Garment Finishes driven directly on skinned Bip01 vertices (fit never clips!)
const SHIRTS_LIST: WardrobeItem[] = [
  noneItem('shirts', 'Original Model Top'),
  { id: 'shirt_hoodie_obsidian', category: 'shirts', gender: 'unisex', label: 'Obsidian Heavy Hoodie', shortLabel: 'Black Hoodie', style: 'hoodie', primaryColor: '#181a1f', secondaryColor: '#252830', accentColor: '#e5e7eb', pattern: 'solid', price: 0 },
  { id: 'shirt_hoodie_white', category: 'shirts', gender: 'unisex', label: 'Chalk White Hoodie', shortLabel: 'White Hoodie', style: 'hoodie', primaryColor: '#e6e8ec', secondaryColor: '#c5cad3', accentColor: '#181a1f', pattern: 'solid', price: 0 },
  { id: 'shirt_drift_green', category: 'shirts', gender: 'm', label: 'Drift King Tee', shortLabel: 'Drift King', style: 'drift_tee', primaryColor: '#177542', secondaryColor: '#114729', accentColor: '#f3f4f6', pattern: 'drift', badgeText: 'DRIFT', price: 0 },
  { id: 'shirt_raglan_crimson', category: 'shirts', gender: 'unisex', label: 'Crimson Raglan Longsleeve', shortLabel: 'Red Raglan', style: 'raglan', primaryColor: '#3a3f48', secondaryColor: '#b82028', accentColor: '#ffffff', pattern: 'raglan', price: 0 },
  { id: 'shirt_varsity_cobalt', category: 'shirts', gender: 'm', label: 'Cobalt Varsity Jacket', shortLabel: 'Cobalt Varsity', style: 'varsity', primaryColor: '#1d4da8', secondaryColor: '#e5e7eb', accentColor: '#f5c400', pattern: 'raglan', price: 0 },
  { id: 'shirt_leather_moto', category: 'shirts', gender: 'unisex', label: 'Carbon Moto Leather', shortLabel: 'Moto Leather', style: 'leather', primaryColor: '#1b1d22', secondaryColor: '#2d313a', accentColor: '#d4af37', pattern: 'carbon', price: 0 },
  { id: 'shirt_flannel_red', category: 'shirts', gender: 'm', label: 'Crimson Plaid Flannel', shortLabel: 'Red Flannel', style: 'flannel', primaryColor: '#8e1b22', secondaryColor: '#1a1c22', accentColor: '#e5e7eb', pattern: 'plaid', price: 0 },
  { id: 'shirt_flannel_olive', category: 'shirts', gender: 'm', label: 'Olive Plaid Overshirt', shortLabel: 'Olive Flannel', style: 'flannel', primaryColor: '#485436', secondaryColor: '#1f2618', accentColor: '#c4b898', pattern: 'plaid', price: 0 },
  { id: 'shirt_racing_pro', category: 'shirts', gender: 'unisex', label: 'Racing Team Jacket', shortLabel: 'Race Team', style: 'race_suit', primaryColor: '#152038', secondaryColor: '#b82028', accentColor: '#f5d90a', pattern: 'stripe', badgeText: 'PRO', price: 0 },
  { id: 'shirt_blazer_vip', category: 'shirts', gender: 'm', label: 'Tailored Suit Jacket', shortLabel: 'Suit Jacket', style: 'blazer', primaryColor: '#1c1f26', secondaryColor: '#2a2e38', accentColor: '#d4af37', pattern: 'solid', price: 0 },
  { id: 'shirt_tactical_camo', category: 'shirts', gender: 'm', label: 'Urban Camo Top', shortLabel: 'Camo Top', style: 'tactical', primaryColor: '#485436', secondaryColor: '#2b3320', accentColor: '#181a1f', pattern: 'camo', price: 0 },
  { id: 'shirt_hivis_crew', category: 'shirts', gender: 'm', label: 'Pit Crew Hi-Vis Vest', shortLabel: 'Hi-Vis Vest', style: 'hivis', primaryColor: '#d95b1e', secondaryColor: '#22252b', accentColor: '#eef6ff', pattern: 'hivis', price: 0 },
  { id: 'shirt_tee_burgundy', category: 'shirts', gender: 'f', label: 'Burgundy Fitted Tee', shortLabel: 'Wine Tee', style: 'tee', primaryColor: '#6e1e2e', secondaryColor: '#331118', accentColor: '#e5c17d', pattern: 'solid', price: 0 },
  { id: 'shirt_tee_rose', category: 'shirts', gender: 'f', label: 'Rose Street Top', shortLabel: 'Rose Top', style: 'tee', primaryColor: '#b95b78', secondaryColor: '#5c2838', accentColor: '#fde4ec', pattern: 'solid', price: 0 },
  { id: 'shirt_raglan_lilac', category: 'shirts', gender: 'f', label: 'Lilac Raglan Sport Top', shortLabel: 'Lilac Sport', style: 'raglan', primaryColor: '#eef0f4', secondaryColor: '#7c5ca8', accentColor: '#ffffff', pattern: 'raglan', price: 0 },
  { id: 'shirt_blazer_ivory', category: 'shirts', gender: 'f', label: 'Ivory Tailored Blazer', shortLabel: 'Ivory Blazer', style: 'blazer', primaryColor: '#e8e2d8', secondaryColor: '#c7bcae', accentColor: '#c9a227', pattern: 'solid', price: 0 },
];

const PANTS_LIST: WardrobeItem[] = [
  noneItem('pants', 'Original Model Bottoms'),
  { id: 'pants_jeans_indigo', category: 'pants', gender: 'unisex', label: 'Classic Indigo Denim', shortLabel: 'Indigo Denim', style: 'jeans', primaryColor: '#213f73', secondaryColor: '#152645', accentColor: '#d4af37', pattern: 'solid', price: 0 },
  { id: 'pants_jeans_black', category: 'pants', gender: 'unisex', label: 'Obsidian Slim Denim', shortLabel: 'Black Denim', style: 'jeans', primaryColor: '#181a1f', secondaryColor: '#252830', accentColor: '#9ca3af', pattern: 'solid', price: 0 },
  { id: 'pants_ripped_blue', category: 'pants', gender: 'unisex', label: 'Distressed Ripped Jeans', shortLabel: 'Ripped Jeans', style: 'ripped', primaryColor: '#244a8a', secondaryColor: '#162b52', accentColor: '#ffffff', pattern: 'ripped', price: 0 },
  { id: 'pants_joggers22_black', category: 'pants', gender: 'm', label: 'Track Joggers #22 Black', shortLabel: '#22 Black', style: 'joggers22', primaryColor: '#181a1f', secondaryColor: '#2a2e38', accentColor: '#ffffff', pattern: 'number22', badgeText: '22', price: 0 },
  { id: 'pants_joggers22_red', category: 'pants', gender: 'm', label: 'Track Joggers #22 Crimson', shortLabel: '#22 Crimson', style: 'joggers22', primaryColor: '#9e1b24', secondaryColor: '#181a1f', accentColor: '#ffffff', pattern: 'number22', badgeText: '22', price: 0 },
  { id: 'pants_cargo_olive', category: 'pants', gender: 'm', label: 'Tactical Cargo Olive', shortLabel: 'Cargo Olive', style: 'cargo', primaryColor: '#485436', secondaryColor: '#2d3621', accentColor: '#c4b898', pattern: 'camo', price: 0 },
  { id: 'pants_cargo_khaki', category: 'pants', gender: 'm', label: 'Sand Khaki Cargo', shortLabel: 'Cargo Khaki', style: 'chinos', primaryColor: '#b9a684', secondaryColor: '#7d6b52', accentColor: '#1f232b', pattern: 'solid', price: 0 },
  { id: 'pants_moto_carbon', category: 'pants', gender: 'unisex', label: 'Armored Moto Pants', shortLabel: 'Moto Pants', style: 'moto_pants', primaryColor: '#1b1d22', secondaryColor: '#2c3038', accentColor: '#d4af37', pattern: 'carbon', price: 0 },
  { id: 'pants_shorts_khaki', category: 'pants', gender: 'm', label: 'Knee-Length Knickers', shortLabel: 'Knickers', style: 'cargo_shorts', primaryColor: '#b9a684', secondaryColor: '#7d6b52', accentColor: '#181a1f', pattern: 'solid', price: 0 },
  { id: 'pants_shorts_black', category: 'pants', gender: 'unisex', label: 'Athletic Short Knickers', shortLabel: 'Shorts', style: 'shorts', primaryColor: '#1b1e24', secondaryColor: '#2c3038', accentColor: '#ffffff', pattern: 'stripe', price: 0 },
  { id: 'pants_skirt_pleated', category: 'pants', gender: 'f', label: 'Track Pleated Skirt', shortLabel: 'Track Skirt', style: 'skirt', primaryColor: '#1b1d22', secondaryColor: '#b82028', accentColor: '#ffffff', pattern: 'stripe', price: 0 },
  { id: 'pants_skirt_rose', category: 'pants', gender: 'f', label: 'Blush Street Skirt', shortLabel: 'Blush Skirt', style: 'skirt', primaryColor: '#a64d68', secondaryColor: '#5c2838', accentColor: '#fde4ec', pattern: 'solid', price: 0 },
  { id: 'pants_leggings_slate', category: 'pants', gender: 'f', label: 'High-Waist Sport Leggings', shortLabel: 'Leggings', style: 'jeans', primaryColor: '#2c3240', secondaryColor: '#1b202b', accentColor: '#e5e7eb', pattern: 'stripe', price: 0 },
];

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

export function isItemAllowedForGender(
  item: { id: string; gender?: WardrobeGenderTag },
  gender: PedGender,
): boolean {
  if (item.id === 'none') return true;
  if (!item.gender || item.gender === 'unisex') return true;
  return item.gender === gender;
}

export function getWardrobeItemsForGender(
  category: WardrobeCategory,
  gender: PedGender,
): readonly WardrobeItem[] {
  return WARDROBE_CATALOG[category].filter((it) => isItemAllowedForGender(it, gender));
}

export function getHeadsForGender(gender: PedGender): readonly PedHeadCatalogItem[] {
  return PED_HEAD_CATALOG.filter((h) => h.avatarId === '__match__' || h.gender === gender);
}

export function getOutfitPacksForGender(gender: PedGender): readonly OutfitPackItem[] {
  return OUTFIT_PACKS.filter((p) => !p.gender || p.gender === 'unisex' || p.gender === gender);
}

export function sanitizeWardrobeForGender(
  cfg: WardrobeConfig,
  gender: PedGender,
): Partial<WardrobeConfig> {
  const patch: Partial<WardrobeConfig> = {};
  if (cfg.headId !== '__match__') {
    const headEntry = PED_HEAD_CATALOG.find((h) => h.avatarId === cfg.headId);
    if (!headEntry || headEntry.gender !== gender) {
      patch.headId = '__match__';
    }
  }
  const slotMap: Array<[WardrobeCategory, keyof WardrobeConfig]> = [
    ['hats', 'hatId'],
    ['glasses', 'glassesId'],
    ['masks', 'maskId'],
    ['shirts', 'shirtId'],
    ['gloves', 'glovesId'],
    ['bags', 'bagId'],
    ['pants', 'pantsId'],
    ['shoes', 'shoesId'],
  ];
  for (const [cat, field] of slotMap) {
    const val = cfg[field];
    if (val === 'none') continue;
    const item = getWardrobeItem(cat, val);
    if (!isItemAllowedForGender(item, gender)) {
      patch[field] = 'none';
    }
  }
  return patch;
}

export function getTotalWardrobeItemCount(): number {
  let count = 0;
  for (const cat of Object.keys(WARDROBE_CATALOG) as WardrobeCategory[]) {
    count += WARDROBE_CATALOG[cat].length - 1;
  }
  count += PED_HEAD_CATALOG.length - 1;
  count += HAIR_COLOR_SWATCHES.length;
  count += SKIN_TONE_PRESETS.length - 1;
  count += BODY_BUILD_ITEMS.length;
  return count;
}

// ---------------------------------------------------------------------------
// Real Mocap Animations Catalog (directly backed by clips.json / clips.bin)
// ---------------------------------------------------------------------------
export const ANIMATION_CATALOG: readonly AnimationCatalogItem[] = [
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

  { id: 'anim_run_neutral', clipBase: 'run_neutral', category: 'run', label: 'Standard Run', slotTarget: 'run' },
  { id: 'anim_run_fast_01', clipBase: 'run_fast_01', category: 'run', label: 'Full Sprint', slotTarget: 'run' },
  { id: 'anim_run_fast_02', clipBase: 'run_fast_02', category: 'run', label: 'Track Sprint', slotTarget: 'run' },
  { id: 'anim_run_slow_01', clipBase: 'run_slow_01', category: 'run', label: 'Easy Jog', slotTarget: 'run' },
  { id: 'anim_run_n01', clipBase: 'run_neutral_01', category: 'run', label: 'Street Run', slotTarget: 'run' },

  { id: 'anim_wave_01', clipBase: 'wave_01', category: 'emote', label: 'Friendly Wave', slotTarget: 'emote' },
  { id: 'anim_wave_02', clipBase: 'wave_02', category: 'emote', label: 'Big Shoutout Wave', slotTarget: 'emote' },
  { id: 'anim_talk_01', clipBase: 'gestic_talk_neutral_01', category: 'emote', label: 'Crew Chat 1', slotTarget: 'emote' },
  { id: 'anim_talk_02', clipBase: 'gestic_talk_relaxed_01', category: 'emote', label: 'Relaxed Chat', slotTarget: 'emote' },
  { id: 'anim_laugh_01', clipBase: 'gestic_laugh_low', category: 'emote', label: 'Chuckle Laugh', slotTarget: 'emote' },
  { id: 'anim_listen_01', clipBase: 'gestic_listen_relaxed_01', category: 'emote', label: 'Nod & Listen', slotTarget: 'emote' },
  { id: 'anim_door_try', clipBase: 'try_door_outwards', category: 'emote', label: 'Car Door Reach', slotTarget: 'emote' },
  { id: 'anim_crouch', clipBase: 'crouch_in', category: 'emote', label: 'Low Crouch', slotTarget: 'emote' },

  { id: 'anim_phone_talk1', clipBase: 'cell_phone_talk_01', category: 'phone', label: 'Phone Call 1', slotTarget: 'emote' },
  { id: 'anim_phone_talk2', clipBase: 'cell_phone_talk_02', category: 'phone', label: 'Phone Call 2', slotTarget: 'emote' },
  { id: 'anim_phone_text', clipBase: 'cell_phone_textmessage', category: 'phone', label: 'Texting Phone', slotTarget: 'emote' },
  { id: 'anim_take_pic', clipBase: 'take_picture', category: 'phone', label: 'Snap Car Photo', slotTarget: 'emote' },
  { id: 'anim_headphones', clipBase: 'headphones_idle', category: 'phone', label: 'Vibe Headphones', slotTarget: 'idle' },
  { id: 'anim_drink', clipBase: 'drink_idle', category: 'phone', label: 'Hold Coffee / Drink', slotTarget: 'emote' },
  { id: 'anim_bag_hold', clipBase: 'hold_bag_idle_01', category: 'phone', label: 'Carry Bag Stance', slotTarget: 'idle' },
  { id: 'anim_umbrella', clipBase: 'umbrella_idle_01', category: 'phone', label: 'Rain Stance', slotTarget: 'idle' },

  { id: 'anim_sit_neutral', clipBase: 'sit_chair_idle_neutral_01', category: 'sit', label: 'Sit Upright', slotTarget: 'sit' },
  { id: 'anim_sit_relaxed', clipBase: 'sit_chair_idle_relaxed_01', category: 'sit', label: 'Sit Chilled', slotTarget: 'sit' },
  { id: 'anim_sit_look', clipBase: 'sit_chair_idle_look_around', category: 'sit', label: 'Sit Look Around', slotTarget: 'sit' },
];

// ---------------------------------------------------------------------------
// Complete Real-3D Outfit Packs (1-tap equip, zero fake prices)
// ---------------------------------------------------------------------------
export const OUTFIT_PACKS: readonly OutfitPackItem[] = [
  {
    id: 'pack_default',
    gender: 'unisex',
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
    id: 'pack_superbike',
    gender: 'unisex',
    label: 'Superbike Racer',
    subtitle: 'AGV helmet, carbon moto gear, sneakers',
    accent: '#ef4444',
    config: {
      hatId: 'hat_moto_agv',
      glassesId: 'none',
      maskId: 'none',
      shirtId: 'shirt_leather_moto',
      glovesId: 'glv_driver_crimson',
      bagId: 'none',
      pantsId: 'pants_moto_carbon',
      shoesId: 'shoe_nike_crimson',
    },
  },
  {
    id: 'pack_street_school',
    gender: 'm',
    label: 'Street Campus Fit',
    subtitle: 'Canvas backpack, shades, varsity & Chucks',
    accent: '#3b82f6',
    config: {
      hatId: 'none',
      glassesId: 'gls_khronos_obsidian',
      maskId: 'mask_panther_chain',
      shirtId: 'shirt_varsity_cobalt',
      glovesId: 'glv_watch_chrono',
      bagId: 'bag_school_navy',
      pantsId: 'pants_ripped_blue',
      shoesId: 'shoe_converse_hi',
    },
  },
  {
    id: 'pack_female_city',
    gender: 'f',
    label: 'City Chic Cruise',
    subtitle: 'Wide-brim hat, ivory blazer, skirt & leather satchel',
    accent: '#ec4899',
    config: {
      hatId: 'hat_wide_brim',
      glassesId: 'gls_oversized_07',
      maskId: 'none',
      shirtId: 'shirt_blazer_ivory',
      glovesId: 'glv_watch_gold',
      bagId: 'bag_satchel_leather',
      pantsId: 'pants_skirt_pleated',
      shoesId: 'shoe_adidas_white',
    },
  },
  {
    id: 'pack_female_track',
    gender: 'f',
    label: 'Rose Track Queen',
    subtitle: 'Rose helmet, lilac top, leggings & Chucks',
    accent: '#f472b6',
    config: {
      hatId: 'hat_moto_rose',
      glassesId: 'none',
      maskId: 'none',
      shirtId: 'shirt_raglan_lilac',
      glovesId: 'glv_watch_chrono',
      bagId: 'bag_school_crimson',
      pantsId: 'pants_leggings_slate',
      shoesId: 'shoe_converse_crimson',
    },
  },
  {
    id: 'pack_drift_king',
    gender: 'm',
    label: 'Drift King Pro',
    subtitle: 'Drift tee, #22 joggers, shield shades & Pumas',
    accent: '#22c55e',
    config: {
      hatId: 'hat_flight_aviator',
      glassesId: 'none',
      maskId: 'none',
      shirtId: 'shirt_drift_green',
      glovesId: 'glv_driver_black',
      bagId: 'none',
      pantsId: 'pants_joggers22_black',
      shoesId: 'shoe_puma_runner',
    },
  },
  {
    id: 'pack_ebony_exec',
    gender: 'm',
    label: 'Ebony VIP Cruiser',
    subtitle: 'Deep ebony skin, gold aviators, suit & gold watch',
    accent: '#eab308',
    config: {
      skinToneId: 'skin_ebony',
      hatId: 'hat_fedora_charcoal',
      glassesId: 'gls_aviator_gold',
      maskId: 'none',
      shirtId: 'shirt_blazer_vip',
      glovesId: 'glv_watch_gold',
      bagId: 'none',
      pantsId: 'pants_jeans_black',
      shoesId: 'shoe_adidas_obsidian',
      walkClipId: 'walk_self-assured',
    },
  },
  {
    id: 'pack_night_dj',
    gender: 'unisex',
    label: 'Nightlife DJ',
    subtitle: 'Studio headphones, crimson raglan & Chucks',
    accent: '#f43f5e',
    config: {
      hatId: 'none',
      glassesId: 'gls_amber_yellow',
      maskId: 'mask_studio_headphones',
      shirtId: 'shirt_raglan_crimson',
      glovesId: 'glv_watch_chrono',
      bagId: 'bag_school_navy',
      pantsId: 'pants_jeans_black',
      shoesId: 'shoe_converse_hi',
    },
  },
  {
    id: 'pack_tactical_ops',
    gender: 'm',
    label: 'Tactical Night Ops',
    subtitle: 'Steel helmet, rucksack, camo & midnight Nikes',
    accent: '#64748b',
    config: {
      hatId: 'hat_tactical_olive',
      glassesId: 'gls_racer_03',
      maskId: 'mask_tiger_face',
      shirtId: 'shirt_tactical_camo',
      glovesId: 'glv_driver_black',
      bagId: 'bag_adv_olive',
      pantsId: 'pants_cargo_olive',
      shoesId: 'shoe_nike_obsidian',
    },
  },
  {
    id: 'pack_summer_cruise',
    gender: 'f',
    label: 'Coastline Sun Queen',
    subtitle: 'Woven straw hat, gold round shades, burgundy tee',
    accent: '#38bdf8',
    config: {
      hatId: 'hat_straw_cruiser',
      glassesId: 'gls_round_06',
      maskId: 'mask_panther_chain',
      shirtId: 'shirt_tee_burgundy',
      glovesId: 'glv_wrist_dial',
      bagId: 'bag_satchel_leather',
      pantsId: 'pants_shorts_black',
      shoesId: 'shoe_nb_wheat',
      walkClipId: 'walk_cool_01',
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
