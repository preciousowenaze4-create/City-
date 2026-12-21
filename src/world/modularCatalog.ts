import type { WearableModelSpec } from './wearableAssetLoader';

export type ModularSex = 'male' | 'female';
export type ModularGenderTag = 'm' | 'f' | 'unisex';

export type ModularSectionTab = 'appearance' | 'wardrobe' | 'animations' | 'packs';
export type ModularAppearanceCategory = 'face' | 'hair' | 'skin' | 'eyes' | 'build';
export type ModularWardrobeCategory =
  | 'hats'
  | 'glasses'
  | 'masks'
  | 'tops'
  | 'outerwear'
  | 'bottoms'
  | 'shoes'
  | 'bags'
  | 'watches';
export type ModularAnimCategory = 'idle' | 'walk' | 'run' | 'emote' | 'phone' | 'sit';

export type ModularFaceValues = Partial<{
  noseWidth: number;
  noseLength: number;
  noseHeight: number;
  jawWidth: number;
  chin: number;
  cheekbones: number;
  eyeSize: number;
  eyeSpacing: number;
  eyeTilt: number;
  lips: number;
  mouthWidth: number;
  earSize: number;
  forehead: number;
}>;

export interface ModularCharacterConfig {
  sex: ModularSex;
  facePresetId: string;
  skinHex: string;
  eyeHex: string;
  hairStyleId: string; // 'none' or hair.json id
  hairColor: string;
  buildId: string;

  /** Modular garment item IDs (from MODULAR_CATALOG) or 'none' */
  topId: string;
  outerwearId: string;
  bottomId: string;
  footwearId: string;
  underwearOn: boolean;

  /** Fitted real GLB accessory IDs or 'none' */
  hatId: string;
  glassesId: string;
  maskId: string;
  bagId: string;
  watchId: string;

  /** Selected animation ID */
  animId: string;
}

export interface ModularFacePreset {
  id: string;
  label: string;
  subtitle: string;
  sex: ModularSex;
  skinHex: string;
  eyeHex: string;
  hairStyleId: string;
  hairColor: string;
  values: ModularFaceValues;
}

export interface ModularHairPreset {
  id: string;
  hairFileId: string; // e.g. 'short02' or 'none'
  label: string;
  gender: ModularGenderTag;
}

export interface ModularColorSwatch {
  id: string;
  label: string;
  hex: string;
  group?: string;
}

export interface ModularBuildPreset {
  id: string;
  label: string;
  age: number; // kept in young-adult range (-0.34 .. -0.06)
  height: number;
  weight: number;
  muscle: number;
  proportions: number;
  breastSize?: number;
  breastFirmness?: number;
}

export interface ModularGarmentOption {
  id: string;
  category: 'tops' | 'outerwear' | 'bottoms' | 'shoes';
  label: string;
  shortLabel: string;
  gender: ModularGenderTag;
  /** 'cc' = real kblood/CharacterCreator skinned GLB; 'glb' = real fitted external sneaker GLB */
  kind: 'none' | 'cc' | 'glb';
  ccId?: string; // matches clothing.json item id
  primaryColor: string;
  secondaryColor?: string;
  accentColor?: string;
  model?: WearableModelSpec;
  shoeLeftModel?: WearableModelSpec;
  shoeRightModel?: WearableModelSpec;
  price: 0;
}

export interface ModularAccessoryOption {
  id: string;
  category: 'hats' | 'glasses' | 'masks' | 'bags' | 'watches';
  label: string;
  shortLabel: string;
  style: string;
  gender: ModularGenderTag;
  primaryColor: string;
  secondaryColor?: string;
  model?: WearableModelSpec;
  price: 0;
}

export interface ModularAnimOption {
  id: string;
  category: ModularAnimCategory;
  label: string;
  shortLabel: string;
  /** 'cc' loads output/animations/<clip>.json; 'pose' plays smooth procedural 53-bone pose */
  kind: 'cc' | 'pose';
  clipName: string;
  seatVisible?: boolean;
  thumbTint: 'red' | 'white';
}

export interface ModularOutfitPack {
  id: string;
  label: string;
  subtitle: string;
  gender: ModularGenderTag;
  config: Partial<ModularCharacterConfig>;
}

// ---------------------------------------------------------------------------
// Verified high-detail external GLB accessory URLs
// ---------------------------------------------------------------------------
const URLS = {
  khronosShades: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/SunglassesKhronos/glTF-Binary/SunglassesKhronos.glb',
  wrGlasses1: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOGlasses/assets/models3D/glasses1.glb',
  wrGlasses2: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOGlasses/assets/models3D/glasses2.glb',
  mClassicBlack: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/classic_black_oval.glb',
  mYellow: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/glasses_yellow.glb',
  mAviator: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/sunglasses_aviator_round.glb',
  mSquare: 'https://raw.githubusercontent.com/mahdichouchen/glasses-3d-models/main/sunglasses_square.glb',
  emSunGlasses: 'https://raw.githubusercontent.com/EMTIAZ-RUET/face-filter-app/main/models/sun_glasses_fbx_346kb.glb',
  br01: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-01/scene.gltf',
  br02: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-02/scene.gltf',
  br04: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-04/scene.gltf',
  br05: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-05/scene.gltf',
  br06: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-06/scene.gltf',
  br07: 'https://raw.githubusercontent.com/bensonruan/Virtual-Glasses-Try-on/main/3dmodel/glasses-07/scene.gltf',

  wrMotoHelm: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHelmet/assets/models3D/motorcycleHelmet.glb',
  khrFlightHelm: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/FlightHelmet/glTF/FlightHelmet.gltf',
  sbFedora: 'https://raw.githubusercontent.com/ukkas234/sandbox-hat/main/sandbox-fedora.glb',
  wrHatGltf: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHat/dev/hat3DModel/GLTF/scene.gltf',
  emLuffyHat: 'https://raw.githubusercontent.com/EMTIAZ-RUET/face-filter-app/main/models/luffy_hat.glb',
  pfCrown: 'https://polyfork.dev/cdn/crown-a294ce.glb',

  wrHeadphones: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTOHelmet/assets/models3D/headphones.glb',
  pfHeadphones: 'https://polyfork.dev/cdn/headphones-d3e940.glb',
  wrJokerMask: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/flexibleMask/assets/joker.glb',
  wrTigerMask: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/flexibleMask/assets/tiger.glb',
  wrPantherChain: 'https://raw.githubusercontent.com/WebAR-rocks/WebAR.rocks.face/master/demos/VTONecklace/assets/models3D/blackPanther.glb',

  pfPupilBag: 'https://polyfork.dev/cdn/pupil-backpack-d9b5fb.glb',
  pfAdvBag: 'https://polyfork.dev/cdn/adventurer-s-backpack-b1365c.glb',
  pfSatchel: 'https://polyfork.dev/cdn/leather-belt-satchel-5bb107.glb',
  pfKitBag: 'https://polyfork.dev/cdn/kit-bag-7d617f.glb',
  waJetpack: 'https://raw.githubusercontent.com/osgeolabUD-org/webaverse_assets/master/jetpack.glb',

  svNike: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/NikeShoe.glb',
  svAdidas: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Adidas.glb',
  svPuma: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Puma.glb',
  svNb: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Nbshoe.glb',
  svSneakers: 'https://raw.githubusercontent.com/varathamani06/SneakerVerse/main/src/components/models/Sneakers.glb',
  khronosShoe: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/MaterialsVariantsShoe/glTF-Binary/MaterialsVariantsShoe.glb',

  khronosWatch: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/ChronographWatch/glTF-Binary/ChronographWatch.glb',
  pfPocketWatch: 'https://polyfork.dev/cdn/pocket-watch-mount-f8ec49.glb',
} as const;

// ---------------------------------------------------------------------------
// Young Adult Face / Head Presets (All tuned for fresh young adult features)
// ---------------------------------------------------------------------------
export const MODULAR_FACE_PRESETS: readonly ModularFacePreset[] = [
  // 8 Young Men
  {
    id: 'face_m_marcus',
    label: 'Marcus',
    subtitle: 'Sharp Athletic',
    sex: 'male',
    skinHex: '#7e4f37',
    eyeHex: '#3c2414',
    hairStyleId: 'short04',
    hairColor: '#1b1614',
    values: { jawWidth: 0.42, chin: 0.25, cheekbones: 0.35, noseWidth: 0.12, noseLength: -0.05, eyeSize: 0.08, eyeTilt: 0.18, lips: 0.18, forehead: -0.1 },
  },
  {
    id: 'face_m_lucas',
    label: 'Lucas',
    subtitle: 'Classic Street',
    sex: 'male',
    skinHex: '#d3a581',
    eyeHex: '#4f6d82',
    hairStyleId: 'short02',
    hairColor: '#3b2a1e',
    values: { jawWidth: 0.28, chin: 0.15, cheekbones: 0.2, noseLength: 0.1, noseHeight: 0.15, eyeSize: 0.1, lips: 0.05, earSize: -0.1 },
  },
  {
    id: 'face_m_jayden',
    label: 'Jayden',
    subtitle: 'Fresh Youth',
    sex: 'male',
    skinHex: '#583525',
    eyeHex: '#2b1b12',
    hairStyleId: 'afro01',
    hairColor: '#141214',
    values: { jawWidth: 0.22, chin: 0.12, cheekbones: 0.28, noseWidth: 0.3, noseHeight: -0.08, eyeSize: 0.2, lips: 0.34, mouthWidth: 0.12, forehead: -0.15 },
  },
  {
    id: 'face_m_leo',
    label: 'Leo',
    subtitle: 'Clean Euro',
    sex: 'male',
    skinHex: '#e2ba99',
    eyeHex: '#4a7a5c',
    hairStyleId: 'short04',
    hairColor: '#6f4e32',
    values: { jawWidth: 0.35, chin: 0.28, cheekbones: 0.4, noseWidth: -0.18, noseLength: 0.12, eyeSize: 0.14, eyeTilt: 0.2, lips: -0.05, forehead: -0.08 },
  },
  {
    id: 'face_m_kenji',
    label: 'Kenji',
    subtitle: 'Tokyo Tuner',
    sex: 'male',
    skinHex: '#d8b493',
    eyeHex: '#291c14',
    hairStyleId: 'short02',
    hairColor: '#19191d',
    values: { jawWidth: -0.08, chin: -0.12, cheekbones: 0.32, noseWidth: -0.12, noseHeight: -0.1, eyeSize: -0.1, eyeTilt: 0.35, eyeSpacing: 0.2, lips: 0.08 },
  },
  {
    id: 'face_m_mateo',
    label: 'Mateo',
    subtitle: 'Warm Bronze',
    sex: 'male',
    skinHex: '#a46e4e',
    eyeHex: '#3f2818',
    hairStyleId: 'short04',
    hairColor: '#211815',
    values: { jawWidth: 0.45, chin: 0.22, cheekbones: 0.26, noseLength: 0.18, noseHeight: 0.2, eyeSize: 0.12, eyeTilt: 0.12, lips: 0.16 },
  },
  {
    id: 'face_m_daniel',
    label: 'Daniel',
    subtitle: 'Ebony Model',
    sex: 'male',
    skinHex: '#342018',
    eyeHex: '#261810',
    hairStyleId: 'short02',
    hairColor: '#121215',
    values: { jawWidth: 0.38, chin: 0.3, cheekbones: 0.48, noseWidth: 0.26, eyeSize: 0.18, eyeTilt: 0.16, lips: 0.42, forehead: -0.12 },
  },
  {
    id: 'face_m_ethan',
    label: 'Ethan',
    subtitle: 'Racer Edge',
    sex: 'male',
    skinHex: '#c89b79',
    eyeHex: '#597590',
    hairStyleId: 'short02',
    hairColor: '#8d663c',
    values: { jawWidth: 0.32, chin: 0.3, cheekbones: 0.18, noseLength: 0.05, noseHeight: 0.1, eyeSize: 0.02, eyeTilt: 0.15, mouthWidth: 0.18, forehead: -0.18 },
  },

  // 8 Young Women
  {
    id: 'face_f_maya',
    label: 'Maya',
    subtitle: 'City Glam',
    sex: 'female',
    skinHex: '#b88360',
    eyeHex: '#422818',
    hairStyleId: 'ponytail01',
    hairColor: '#1d1614',
    values: { jawWidth: -0.22, chin: -0.14, cheekbones: 0.38, noseWidth: -0.12, noseLength: -0.12, eyeSize: 0.36, eyeTilt: 0.28, lips: 0.35, forehead: -0.1 },
  },
  {
    id: 'face_f_zara',
    label: 'Zara',
    subtitle: 'Ebony Luxe',
    sex: 'female',
    skinHex: '#4b2d20',
    eyeHex: '#2a1a12',
    hairStyleId: 'braid01',
    hairColor: '#171416',
    values: { jawWidth: -0.18, chin: -0.06, cheekbones: 0.45, noseWidth: 0.15, noseLength: -0.1, eyeSize: 0.38, eyeTilt: 0.25, lips: 0.48, forehead: -0.12 },
  },
  {
    id: 'face_f_sophia',
    label: 'Sophia',
    subtitle: 'Soft Classic',
    sex: 'female',
    skinHex: '#e4bfa0',
    eyeHex: '#4f7c5e',
    hairStyleId: 'long01',
    hairColor: '#5c3824',
    values: { jawWidth: -0.28, chin: -0.18, cheekbones: 0.28, noseWidth: -0.22, noseLength: -0.08, noseHeight: 0.08, eyeSize: 0.4, eyeTilt: 0.22, lips: 0.26, earSize: -0.2 },
  },
  {
    id: 'face_f_chloe',
    label: 'Chloe',
    subtitle: 'Runway Blonde',
    sex: 'female',
    skinHex: '#ecd0b8',
    eyeHex: '#4d78a0',
    hairStyleId: 'bob02',
    hairColor: '#c9ad76',
    values: { jawWidth: -0.32, chin: -0.12, cheekbones: 0.42, noseWidth: -0.26, noseLength: -0.14, eyeSize: 0.34, eyeTilt: 0.3, lips: 0.32, forehead: -0.08 },
  },
  {
    id: 'face_f_amara',
    label: 'Amara',
    subtitle: 'Rich Cocoa',
    sex: 'female',
    skinHex: '#653e2b',
    eyeHex: '#2f1c12',
    hairStyleId: 'afro01',
    hairColor: '#181414',
    values: { jawWidth: -0.2, chin: -0.1, cheekbones: 0.4, noseWidth: 0.14, noseLength: -0.15, eyeSize: 0.42, eyeTilt: 0.18, lips: 0.45, forehead: -0.14 },
  },
  {
    id: 'face_f_hana',
    label: 'Hana',
    subtitle: 'Shibuya Sleek',
    sex: 'female',
    skinHex: '#e6c5a8',
    eyeHex: '#2b1c14',
    hairStyleId: 'bob01',
    hairColor: '#1b1b21',
    values: { jawWidth: -0.35, chin: -0.22, cheekbones: 0.24, noseWidth: -0.2, noseHeight: -0.12, eyeSize: 0.26, eyeTilt: 0.32, eyeSpacing: 0.16, lips: 0.22 },
  },
  {
    id: 'face_f_elena',
    label: 'Elena',
    subtitle: 'Sunlit Olive',
    sex: 'female',
    skinHex: '#c89773',
    eyeHex: '#5c4128',
    hairStyleId: 'long01',
    hairColor: '#2d1c16',
    values: { jawWidth: -0.24, chin: -0.12, cheekbones: 0.36, noseLength: -0.06, noseHeight: 0.12, eyeSize: 0.32, eyeTilt: 0.24, lips: 0.38 },
  },
  {
    id: 'face_f_aria',
    label: 'Aria',
    subtitle: 'Nightlife Edge',
    sex: 'female',
    skinHex: '#9c6c50',
    eyeHex: '#4f6d78',
    hairStyleId: 'ponytail01',
    hairColor: '#7d2f2b',
    values: { jawWidth: -0.26, chin: -0.08, cheekbones: 0.48, noseWidth: -0.14, eyeSize: 0.34, eyeTilt: 0.38, lips: 0.42, mouthWidth: 0.1 },
  },
];

// ---------------------------------------------------------------------------
// 8 Real 3D Hairstyles (kblood/CharacterCreator hair.json) + Bald Option
// ---------------------------------------------------------------------------
export const MODULAR_HAIR_PRESETS: readonly ModularHairPreset[] = [
  { id: 'none', hairFileId: 'none', label: 'No Hair', gender: 'unisex' },
  { id: 'hair_short02', hairFileId: 'short02', label: 'Short Natural', gender: 'unisex' },
  { id: 'hair_short04', hairFileId: 'short04', label: 'Short Sleek', gender: 'm' },
  { id: 'hair_afro01', hairFileId: 'afro01', label: 'Afro Volume', gender: 'unisex' },
  { id: 'hair_bob02', hairFileId: 'bob02', label: 'Classic Bob', gender: 'f' },
  { id: 'hair_bob01', hairFileId: 'bob01', label: 'Long Bob', gender: 'f' },
  { id: 'hair_long01', hairFileId: 'long01', label: 'Long Straight', gender: 'f' },
  { id: 'hair_ponytail01', hairFileId: 'ponytail01', label: 'High Ponytail', gender: 'f' },
  { id: 'hair_braid01', hairFileId: 'braid01', label: 'Single Braid', gender: 'f' },
];

export const MODULAR_HAIR_COLORS: readonly ModularColorSwatch[] = [
  { id: 'hc_jet', label: 'Jet Black', hex: '#141418' },
  { id: 'hc_natural', label: 'Natural Black', hex: '#211c1a' },
  { id: 'hc_espresso', label: 'Espresso', hex: '#34241c' },
  { id: 'hc_chestnut', label: 'Chestnut', hex: '#4f3021' },
  { id: 'hc_auburn', label: 'Auburn', hex: '#6f3220' },
  { id: 'hc_copper', label: 'Copper Red', hex: '#984323' },
  { id: 'hc_caramel', label: 'Caramel', hex: '#8b5b34' },
  { id: 'hc_honey', label: 'Honey Blonde', hex: '#b68949' },
  { id: 'hc_ash', label: 'Ash Blonde', hex: '#cbb78b' },
  { id: 'hc_platinum', label: 'Platinum', hex: '#e5dfd3' },
  { id: 'hc_silver', label: 'Silver', hex: '#9ea5b0' },
  { id: 'hc_crimson', label: 'Crimson', hex: '#9e202c' },
  { id: 'hc_rose', label: 'Rose Pink', hex: '#c85c7e' },
  { id: 'hc_cobalt', label: 'Cobalt Blue', hex: '#2852a4' },
  { id: 'hc_emerald', label: 'Emerald', hex: '#1f7448' },
  { id: 'hc_violet', label: 'Violet', hex: '#5f3296' },
];

export const MODULAR_SKIN_TONES: readonly ModularColorSwatch[] = [
  { id: 'sk_onyx', label: 'Deep Onyx', hex: '#281812', group: 'black' },
  { id: 'sk_ebony', label: 'Deep Ebony', hex: '#342018', group: 'black' },
  { id: 'sk_midnight', label: 'Midnight', hex: '#3f261b', group: 'black' },
  { id: 'sk_espresso', label: 'Espresso', hex: '#4b2d20', group: 'black' },
  { id: 'sk_cocoa', label: 'Rich Cocoa', hex: '#583525', group: 'black' },
  { id: 'sk_mahogany', label: 'Mahogany', hex: '#653e2b', group: 'black' },
  { id: 'sk_umber', label: 'Deep Umber', hex: '#714631', group: 'brown' },
  { id: 'sk_chestnut', label: 'Chestnut', hex: '#7e4f37', group: 'brown' },
  { id: 'sk_bronze', label: 'Warm Bronze', hex: '#8b583e', group: 'brown' },
  { id: 'sk_sienna', label: 'Sienna', hex: '#986346', group: 'brown' },
  { id: 'sk_caramel', label: 'Caramel', hex: '#a46e4e', group: 'brown' },
  { id: 'sk_amber', label: 'Amber', hex: '#b07958', group: 'brown' },
  { id: 'sk_honey', label: 'Honey Tan', hex: '#bb8562', group: 'olive' },
  { id: 'sk_olive', label: 'Olive', hex: '#c3906b', group: 'olive' },
  { id: 'sk_sand', label: 'Warm Sand', hex: '#cca07a', group: 'olive' },
  { id: 'sk_tan', label: 'Sunlit Tan', hex: '#d3a581', group: 'olive' },
  { id: 'sk_peach', label: 'Warm Peach', hex: '#dbb08e', group: 'fair' },
  { id: 'sk_bisque', label: 'Bisque', hex: '#e2ba99', group: 'fair' },
  { id: 'sk_ivory', label: 'Warm Ivory', hex: '#e8c4a6', group: 'fair' },
  { id: 'sk_alabaster', label: 'Alabaster', hex: '#edceb3', group: 'fair' },
  { id: 'sk_porcelain', label: 'Porcelain', hex: '#f1d6c0', group: 'fair' },
  { id: 'sk_rose', label: 'Rose Fair', hex: '#f0cfc2', group: 'fair' },
  { id: 'sk_pale', label: 'Nordic Pale', hex: '#f4dfd0', group: 'fair' },
];

export const MODULAR_EYE_COLORS: readonly ModularColorSwatch[] = [
  { id: 'eye_espresso', label: 'Dark Brown', hex: '#2a1a12' },
  { id: 'eye_chestnut', label: 'Warm Brown', hex: '#4a2f19' },
  { id: 'eye_amber', label: 'Amber Honey', hex: '#7a5220' },
  { id: 'eye_hazel', label: 'Hazel', hex: '#635d35' },
  { id: 'eye_emerald', label: 'Green', hex: '#3d704e' },
  { id: 'eye_blue', label: 'Ocean Blue', hex: '#3d6d96' },
  { id: 'eye_ice', label: 'Ice Blue', hex: '#759db8' },
  { id: 'eye_grey', label: 'Storm Grey', hex: '#67737e' },
  { id: 'eye_violet', label: 'Violet', hex: '#684e8e' },
];

// All builds strictly keep `age` in the fresh young-adult range (never elderly!)
export const MODULAR_BUILD_PRESETS: readonly ModularBuildPreset[] = [
  { id: 'build_standard', label: 'Standard Fit', age: -0.22, height: 0.0, weight: 0.0, muscle: 0.16, proportions: 0.35, breastSize: 0.28, breastFirmness: 0.65 },
  { id: 'build_slim', label: 'Slim Model', age: -0.26, height: 0.08, weight: -0.35, muscle: 0.0, proportions: 0.48, breastSize: 0.22, breastFirmness: 0.72 },
  { id: 'build_athletic', label: 'Athletic Pro', age: -0.2, height: 0.06, weight: -0.05, muscle: 0.55, proportions: 0.45, breastSize: 0.3, breastFirmness: 0.75 },
  { id: 'build_muscular', label: 'Strong Build', age: -0.16, height: 0.08, weight: 0.2, muscle: 0.82, proportions: 0.38, breastSize: 0.34, breastFirmness: 0.68 },
  { id: 'build_curvy', label: 'Curvy Chic', age: -0.22, height: -0.02, weight: 0.34, muscle: 0.05, proportions: 0.32, breastSize: 0.58, breastFirmness: 0.6 },
  { id: 'build_tall', label: 'Tall Runway', age: -0.24, height: 0.26, weight: -0.18, muscle: 0.12, proportions: 0.55, breastSize: 0.26, breastFirmness: 0.7 },
];

// ---------------------------------------------------------------------------
// Real 3D Separate Removable Clothing (kblood/CharacterCreator GLBs)
// ---------------------------------------------------------------------------
export const MODULAR_TOPS: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'tops', label: 'No Top', shortLabel: 'Remove Top', gender: 'unisex', kind: 'none', primaryColor: '#252830', price: 0 },
  // T-Shirts
  { id: 'top_tshirt_white', category: 'tops', label: 'Crisp White T-Shirt', shortLabel: 'White Tee', gender: 'unisex', kind: 'cc', ccId: 'tshirt', primaryColor: '#e8e9ec', secondaryColor: '#d2d4d9', price: 0 },
  { id: 'top_tshirt_black', category: 'tops', label: 'Obsidian T-Shirt', shortLabel: 'Black Tee', gender: 'unisex', kind: 'cc', ccId: 'tshirt', primaryColor: '#22242a', secondaryColor: '#363942', price: 0 },
  { id: 'top_tshirt_navy', category: 'tops', label: 'Royal Navy T-Shirt', shortLabel: 'Navy Tee', gender: 'unisex', kind: 'cc', ccId: 'tshirt', primaryColor: '#274d84', secondaryColor: '#d9912d', price: 0 },
  { id: 'top_tshirt_crimson', category: 'tops', label: 'Crimson Sport Tee', shortLabel: 'Red Tee', gender: 'unisex', kind: 'cc', ccId: 'tshirt', primaryColor: '#9e202a', secondaryColor: '#1d1f24', price: 0 },
  { id: 'top_tshirt_emerald', category: 'tops', label: 'Emerald Drift Tee', shortLabel: 'Green Tee', gender: 'unisex', kind: 'cc', ccId: 'tshirt', primaryColor: '#1b6d43', secondaryColor: '#e8e9ec', price: 0 },
  { id: 'top_tshirt_rose', category: 'tops', label: 'Blush Rose Tee', shortLabel: 'Rose Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#c46c88', secondaryColor: '#f5dce5', price: 0 },
  // Hoodies
  { id: 'top_hoodie_charcoal', category: 'tops', label: 'Charcoal Street Hoodie', shortLabel: 'Dark Hoodie', gender: 'unisex', kind: 'cc', ccId: 'hoodie', primaryColor: '#2c313b', secondaryColor: '#1b1d24', price: 0 },
  { id: 'top_hoodie_grey', category: 'tops', label: 'Heather Grey Hoodie', shortLabel: 'Grey Hoodie', gender: 'unisex', kind: 'cc', ccId: 'hoodie', primaryColor: '#8d949e', secondaryColor: '#555c66', price: 0 },
  { id: 'top_hoodie_cream', category: 'tops', label: 'Cream Heavy Hoodie', shortLabel: 'Cream Hoodie', gender: 'unisex', kind: 'cc', ccId: 'hoodie', primaryColor: '#ded8ce', secondaryColor: '#a89f92', price: 0 },
  { id: 'top_hoodie_burgundy', category: 'tops', label: 'Wine Red Hoodie', shortLabel: 'Wine Hoodie', gender: 'unisex', kind: 'cc', ccId: 'hoodie', primaryColor: '#6d2332', secondaryColor: '#3d151d', price: 0 },
  { id: 'top_hoodie_olive', category: 'tops', label: 'Olive Cargo Hoodie', shortLabel: 'Olive Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#48543a', secondaryColor: '#2b3322', price: 0 },
  { id: 'top_hoodie_lilac', category: 'tops', label: 'Soft Lilac Hoodie', shortLabel: 'Lilac Hoodie', gender: 'f', kind: 'cc', ccId: 'hoodie', primaryColor: '#8c74a8', secondaryColor: '#5a496f', price: 0 },
  // Collared Long-Sleeve Shirts
  { id: 'top_shirt_sky', category: 'tops', label: 'Sky Oxford Shirt', shortLabel: 'Sky Shirt', gender: 'unisex', kind: 'cc', ccId: 'shirt', primaryColor: '#8eaac9', secondaryColor: '#f0f2f5', price: 0 },
  { id: 'top_shirt_white', category: 'tops', label: 'Tailored White Shirt', shortLabel: 'White Shirt', gender: 'unisex', kind: 'cc', ccId: 'shirt', primaryColor: '#eceeef', secondaryColor: '#d0d3d8', price: 0 },
  { id: 'top_shirt_black', category: 'tops', label: 'Noir Dress Shirt', shortLabel: 'Black Shirt', gender: 'unisex', kind: 'cc', ccId: 'shirt', primaryColor: '#1f2228', secondaryColor: '#383d47', price: 0 },
  { id: 'top_shirt_sand', category: 'tops', label: 'Warm Sand Shirt', shortLabel: 'Sand Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#b99f7d', secondaryColor: '#f2ece2', price: 0 },
  // Real 3D Dresses (Female only — occupies top+bottom cleanly!)
  { id: 'top_dress_burgundy', category: 'tops', label: 'Velvet Wine Dress', shortLabel: 'Wine Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#782234', secondaryColor: '#22181a', price: 0 },
  { id: 'top_dress_noir', category: 'tops', label: 'Little Black Dress', shortLabel: 'Black Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#1f2026', secondaryColor: '#121318', price: 0 },
  { id: 'top_dress_emerald', category: 'tops', label: 'Emerald Evening Dress', shortLabel: 'Green Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#1e5c45', secondaryColor: '#123326', price: 0 },
  { id: 'top_dress_rose', category: 'tops', label: 'Blush Satin Dress', shortLabel: 'Rose Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#be647e', secondaryColor: '#692d3e', price: 0 },
  { id: 'top_dress_cobalt', category: 'tops', label: 'Royal Blue Dress', shortLabel: 'Blue Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#224782', secondaryColor: '#122647', price: 0 },
];

export const MODULAR_OUTERWEAR: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'outerwear', label: 'No Jacket / Coat', shortLabel: 'Remove Coat', gender: 'unisex', kind: 'none', primaryColor: '#252830', price: 0 },
  { id: 'out_jacket_camel', category: 'outerwear', label: 'Camel Street Jacket', shortLabel: 'Camel Jacket', gender: 'unisex', kind: 'cc', ccId: 'jacket', primaryColor: '#8d7350', secondaryColor: '#483424', price: 0 },
  { id: 'out_jacket_black', category: 'outerwear', label: 'Noir Leather Jacket', shortLabel: 'Black Jacket', gender: 'unisex', kind: 'cc', ccId: 'jacket', primaryColor: '#202229', secondaryColor: '#121418', price: 0 },
  { id: 'out_jacket_navy', category: 'outerwear', label: 'Tailored Navy Blazer', shortLabel: 'Navy Blazer', gender: 'unisex', kind: 'cc', ccId: 'jacket', primaryColor: '#20314d', secondaryColor: '#121b2c', price: 0 },
  { id: 'out_jacket_burgundy', category: 'outerwear', label: 'Crimson Moto Blazer', shortLabel: 'Wine Jacket', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#732432', secondaryColor: '#2e1218', price: 0 },
  { id: 'out_trench_black', category: 'outerwear', label: 'Midnight Trench Coat', shortLabel: 'Black Coat', gender: 'unisex', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#24262b', secondaryColor: '#16161a', price: 0 },
  { id: 'out_trench_beige', category: 'outerwear', label: 'Classic Beige Trench', shortLabel: 'Beige Coat', gender: 'unisex', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#b39a79', secondaryColor: '#5c4935', price: 0 },
  { id: 'out_trench_olive', category: 'outerwear', label: 'Olive Long Coat', shortLabel: 'Olive Coat', gender: 'm', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#444e39', secondaryColor: '#22281c', price: 0 },
  { id: 'out_trench_plum', category: 'outerwear', label: 'Plum Runway Trench', shortLabel: 'Plum Coat', gender: 'f', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#573145', secondaryColor: '#26151e', price: 0 },
];

export const MODULAR_BOTTOMS: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'bottoms', label: 'No Bottoms', shortLabel: 'Remove', gender: 'unisex', kind: 'none', primaryColor: '#252830', price: 0 },
  // Real 3D Jeans
  { id: 'bot_jeans_indigo', category: 'bottoms', label: 'Classic Indigo Jeans', shortLabel: 'Indigo Jeans', gender: 'unisex', kind: 'cc', ccId: 'jeans', primaryColor: '#365887', price: 0 },
  { id: 'bot_jeans_black', category: 'bottoms', label: 'Obsidian Slim Jeans', shortLabel: 'Black Jeans', gender: 'unisex', kind: 'cc', ccId: 'jeans', primaryColor: '#1e2128', price: 0 },
  { id: 'bot_jeans_light', category: 'bottoms', label: 'Ice Wash Denim', shortLabel: 'Light Denim', gender: 'unisex', kind: 'cc', ccId: 'jeans', primaryColor: '#7b9bc0', price: 0 },
  { id: 'bot_jeans_slate', category: 'bottoms', label: 'Charcoal Cargo Denim', shortLabel: 'Grey Jeans', gender: 'unisex', kind: 'cc', ccId: 'jeans', primaryColor: '#474c54', price: 0 },
  { id: 'bot_jeans_sand', category: 'bottoms', label: 'Sand Chino Trousers', shortLabel: 'Sand Chinos', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#a89270', price: 0 },
  // Real 3D Shorts / Knickers
  { id: 'bot_shorts_khaki', category: 'bottoms', label: 'Khaki Street Shorts', shortLabel: 'Khaki Shorts', gender: 'unisex', kind: 'cc', ccId: 'shorts', primaryColor: '#9f8b67', price: 0 },
  { id: 'bot_shorts_black', category: 'bottoms', label: 'Obsidian Sport Shorts', shortLabel: 'Black Shorts', gender: 'unisex', kind: 'cc', ccId: 'shorts', primaryColor: '#1f2228', price: 0 },
  { id: 'bot_shorts_denim', category: 'bottoms', label: 'Blue Denim Shorts', shortLabel: 'Denim Shorts', gender: 'unisex', kind: 'cc', ccId: 'shorts', primaryColor: '#416596', price: 0 },
  { id: 'bot_shorts_olive', category: 'bottoms', label: 'Olive Cargo Knickers', shortLabel: 'Olive Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#4a5539', price: 0 },
  // Real 3D Flared A-Line Skirts (Female only!)
  { id: 'bot_skirt_charcoal', category: 'bottoms', label: 'Charcoal Pleated Skirt', shortLabel: 'Black Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#292b32', price: 0 },
  { id: 'bot_skirt_rose', category: 'bottoms', label: 'Rose Street Skirt', shortLabel: 'Rose Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#b35975', price: 0 },
  { id: 'bot_skirt_cream', category: 'bottoms', label: 'Ivory Chic Skirt', shortLabel: 'Ivory Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#dfd8cd', price: 0 },
  { id: 'bot_skirt_burgundy', category: 'bottoms', label: 'Burgundy A-Line Skirt', shortLabel: 'Wine Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#722334', price: 0 },
  { id: 'bot_skirt_navy', category: 'bottoms', label: 'Royal Navy Skirt', shortLabel: 'Navy Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#233b66', price: 0 },
  { id: 'bot_skirt_camel', category: 'bottoms', label: 'Warm Camel Skirt', shortLabel: 'Camel Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#9c7852', price: 0 },
];

export const MODULAR_SHOES: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'shoes', label: 'Barefoot', shortLabel: 'Barefoot', gender: 'unisex', kind: 'none', primaryColor: '#252830', price: 0 },
  // Real 3D Modular Skinned Shoes & Boots (fit morphs & sit/walk cleanly with 0 clipping!)
  { id: 'shoe_cc_leather_brown', category: 'shoes', label: 'Chestnut Classic Shoes', shortLabel: 'Brown Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#6b3f24', secondaryColor: '#e2e2e2', price: 0 },
  { id: 'shoe_cc_obsidian', category: 'shoes', label: 'Jet Black Classic Shoes', shortLabel: 'Black Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#1f2127', secondaryColor: '#d4d6dc', price: 0 },
  { id: 'shoe_cc_white', category: 'shoes', label: 'Crisp White Low Shoes', shortLabel: 'White Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#eceef2', secondaryColor: '#b8bcc4', price: 0 },
  { id: 'shoe_cc_crimson', category: 'shoes', label: 'Crimson Street Shoes', shortLabel: 'Red Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#9c232d', secondaryColor: '#e8e9ec', price: 0 },
  { id: 'shoe_cc_boots_timber', category: 'shoes', label: 'Timberland Wheat Boots', shortLabel: 'Timber Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#b9823c', secondaryColor: '#4e3319', price: 0 },
  { id: 'shoe_cc_boots_black', category: 'shoes', label: 'Stealth Leather Boots', shortLabel: 'Black Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#202127', secondaryColor: '#141519', price: 0 },
  { id: 'shoe_cc_boots_brown', category: 'shoes', label: 'Espresso Ankle Boots', shortLabel: 'Brown Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#4c3222', secondaryColor: '#261a12', price: 0 },
  { id: 'shoe_cc_boots_burgundy', category: 'shoes', label: 'Wine Combat Boots', shortLabel: 'Wine Boots', gender: 'f', kind: 'cc', ccId: 'boots', primaryColor: '#5c1f2d', secondaryColor: '#1f1518', price: 0 },
  // Real 3D Fitted Sneaker GLBs
  { id: 'shoe_glb_nike', category: 'shoes', label: 'Nike Air Street', shortLabel: 'Nike Air', gender: 'unisex', kind: 'glb', primaryColor: '#e5e7eb', model: { url: URLS.svNike, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_adidas', category: 'shoes', label: 'Adidas Court Pro', shortLabel: 'Adidas', gender: 'unisex', kind: 'glb', primaryColor: '#eef0f4', model: { url: URLS.svAdidas, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_puma', category: 'shoes', label: 'Puma RS Runner', shortLabel: 'Puma RS', gender: 'unisex', kind: 'glb', primaryColor: '#cfd4dc', model: { url: URLS.svPuma, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_nb', category: 'shoes', label: 'New Balance 574', shortLabel: 'NB 574', gender: 'unisex', kind: 'glb', primaryColor: '#6f7782', model: { url: URLS.svNb, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_converse', category: 'shoes', label: 'Converse Chuck Hi', shortLabel: 'Converse', gender: 'unisex', kind: 'glb', primaryColor: '#242730', model: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.06 }, shoeLeftModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'lConv', fitScale: 1.06 }, shoeRightModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_trainer', category: 'shoes', label: 'Street Trainer Pro', shortLabel: 'Trainer Pro', gender: 'unisex', kind: 'glb', primaryColor: '#8d949e', model: { url: URLS.khronosShoe, rotYDeg: 90, fitScale: 1.06 }, price: 0 },
];

// ---------------------------------------------------------------------------
// Real 3D High-Detail Accessories (Zero low-poly junk!)
// ---------------------------------------------------------------------------
export const MODULAR_HATS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'hats', label: 'No Hat', shortLabel: 'No Hat', style: 'none', gender: 'unisex', primaryColor: '#252830', price: 0 },
  { id: 'hat_moto_agv', category: 'hats', label: 'AGV Racing Helmet', shortLabel: 'AGV Helmet', style: 'full_helmet', gender: 'unisex', primaryColor: '#b82028', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012 }, price: 0 },
  { id: 'hat_moto_stealth', category: 'hats', label: 'Stealth Black Helmet', shortLabel: 'Stealth Helm', style: 'full_helmet', gender: 'm', primaryColor: '#1f2228', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#242830' }, price: 0 },
  { id: 'hat_moto_pearl', category: 'hats', label: 'Pearl White Helmet', shortLabel: 'Pearl Helmet', style: 'full_helmet', gender: 'unisex', primaryColor: '#eceef2', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#eef1f6' }, price: 0 },
  { id: 'hat_moto_rose', category: 'hats', label: 'Rose Gold Helmet', shortLabel: 'Rose Helmet', style: 'full_helmet', gender: 'f', primaryColor: '#cf748a', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#cc6e84' }, price: 0 },
  { id: 'hat_flight_aviator', category: 'hats', label: 'Leather Aviator Helmet', shortLabel: 'Aviator Helm', style: 'flight_helmet', gender: 'unisex', primaryColor: '#5c3c24', model: { url: URLS.khrFlightHelm, rotYDeg: 180, meshIncludePattern: 'LeatherParts_low|GlassPlastic_low|Lenses_low', fitScale: 1.0, seatBiasY: 0.58, seatBiasZ: -0.01 }, price: 0 },
  { id: 'hat_fedora_charcoal', category: 'hats', label: 'Charcoal Fedora', shortLabel: 'Fedora', style: 'fedora', gender: 'm', primaryColor: '#24262b', model: { url: URLS.sbFedora, rotYDeg: 0, fitScale: 1.0, seatBiasY: 0.24 }, price: 0 },
  { id: 'hat_wide_brim', category: 'hats', label: 'Wide-Brim Sun Hat', shortLabel: 'Wide Brim', style: 'fedora', gender: 'f', primaryColor: '#2b231d', model: { url: URLS.wrHatGltf, rotYDeg: 180, fitScale: 1.02, seatBiasY: 0.22 }, price: 0 },
  { id: 'hat_straw_cruiser', category: 'hats', label: 'Woven Straw Hat', shortLabel: 'Straw Hat', style: 'straw', gender: 'f', primaryColor: '#d8b467', model: { url: URLS.emLuffyHat, rotYDeg: 0, fitScale: 1.0, seatBiasY: 0.22 }, price: 0 },
  { id: 'hat_crown_gold', category: 'hats', label: 'Royal Gold Crown', shortLabel: 'Gold Crown', style: 'crown', gender: 'f', primaryColor: '#d4af37', model: { url: URLS.pfCrown, rotYDeg: 0, fitScale: 0.96, seatBiasY: 0.14 }, price: 0 },
];

export const MODULAR_GLASSES: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'glasses', label: 'No Glasses', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#252830', price: 0 },
  { id: 'gls_khronos', category: 'glasses', label: 'Studio Black Shades', shortLabel: 'Studio Black', style: 'wayfarer', gender: 'unisex', primaryColor: '#181a1f', model: { url: URLS.khronosShades, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_aviator_gold', category: 'glasses', label: 'Gold Aviators', shortLabel: 'Gold Aviator', style: 'aviator', gender: 'unisex', primaryColor: '#c9a227', model: { url: URLS.br05, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'gls_wayfarer', category: 'glasses', label: 'Midnight Wayfarer', shortLabel: 'Wayfarer', style: 'wayfarer', gender: 'unisex', primaryColor: '#181a1f', model: { url: URLS.wrGlasses1, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_noir_gold', category: 'glasses', label: 'Gold-Bridge Noir', shortLabel: 'Noir Gold', style: 'wayfarer', gender: 'unisex', primaryColor: '#22242a', model: { url: URLS.wrGlasses2, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_oval_black', category: 'glasses', label: 'Retro Oval Blacks', shortLabel: 'Oval Black', style: 'oval', gender: 'unisex', primaryColor: '#141518', model: { url: URLS.mClassicBlack, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_amber', category: 'glasses', label: 'Solar Amber Street', shortLabel: 'Amber Shade', style: 'square', gender: 'unisex', primaryColor: '#e3b819', model: { url: URLS.mYellow, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_round', category: 'glasses', label: 'Wire Round Shades', shortLabel: 'Wire Round', style: 'round', gender: 'unisex', primaryColor: '#485460', model: { url: URLS.mAviator, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_square', category: 'glasses', label: 'Chic Square Frames', shortLabel: 'Square Frame', style: 'square', gender: 'f', primaryColor: '#cc3b66', model: { url: URLS.mSquare, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_shield', category: 'glasses', label: 'Sport Track Wrap', shortLabel: 'Track Wrap', style: 'biker', gender: 'm', primaryColor: '#181b20', model: { url: URLS.emSunGlasses, rotYDeg: 0, fitScale: 0.98 }, price: 0 },
  { id: 'gls_clubmaster', category: 'glasses', label: 'Clubmaster Dark', shortLabel: 'Clubmaster', style: 'wayfarer', gender: 'unisex', primaryColor: '#1b1d22', model: { url: URLS.br01, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_navigator', category: 'glasses', label: 'Navigator Tint', shortLabel: 'Navigator', style: 'square', gender: 'unisex', primaryColor: '#2c3038', model: { url: URLS.br02, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_optical', category: 'glasses', label: 'Tortoise Optical', shortLabel: 'Optical Pro', style: 'optical', gender: 'unisex', primaryColor: '#5c3c24', model: { url: URLS.br04, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_vintage_gold', category: 'glasses', label: 'Vintage Gold Round', shortLabel: 'Vintage Gold', style: 'round', gender: 'unisex', primaryColor: '#b58d34', model: { url: URLS.br06, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_oversized', category: 'glasses', label: 'Oversized Cruise', shortLabel: 'Oversized', style: 'square', gender: 'f', primaryColor: '#262328', model: { url: URLS.br07, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
];

export const MODULAR_MASKS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'masks', label: 'None', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#252830', price: 0 },
  { id: 'mask_panther_chain', category: 'masks', label: 'Silver Claw Necklace', shortLabel: 'Claw Chain', style: 'necklace', gender: 'unisex', primaryColor: '#cbd5e1', model: { url: URLS.wrPantherChain, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'mask_studio_cans', category: 'masks', label: 'Pro Studio Headphones', shortLabel: 'Studio Cans', style: 'headphones', gender: 'unisex', primaryColor: '#262930', model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.48 }, price: 0 },
  { id: 'mask_crimson_dj', category: 'masks', label: 'Crimson DJ Headphones', shortLabel: 'Crimson DJ', style: 'headphones', gender: 'm', primaryColor: '#b82028', model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.48, tintPrimary: '#b82028' }, price: 0 },
  { id: 'mask_street_phones', category: 'masks', label: 'Wireless Street Phones', shortLabel: 'Street Phones', style: 'headphones', gender: 'unisex', primaryColor: '#2a2e38', model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.5 }, price: 0 },
  { id: 'mask_pearl_phones', category: 'masks', label: 'Pearl Headphones', shortLabel: 'Pearl Phones', style: 'headphones', gender: 'f', primaryColor: '#eceef2', model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.5, tintPrimary: '#eef1f6' }, price: 0 },
  { id: 'mask_joker', category: 'masks', label: 'Street Joker Mask', shortLabel: 'Joker Mask', style: 'face_mask', gender: 'm', primaryColor: '#eceef2', model: { url: URLS.wrJokerMask, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'mask_tiger', category: 'masks', label: 'Bengal Tiger Mask', shortLabel: 'Tiger Mask', style: 'face_mask', gender: 'unisex', primaryColor: '#d97724', model: { url: URLS.wrTigerMask, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
];

export const MODULAR_BAGS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'bags', label: 'No Bag', shortLabel: 'No Bag', style: 'none', gender: 'unisex', primaryColor: '#252830', price: 0 },
  { id: 'bag_canvas_navy', category: 'bags', label: 'Classic School Pack', shortLabel: 'School Pack', style: 'school_bag', gender: 'unisex', primaryColor: '#25334a', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0 }, price: 0 },
  { id: 'bag_canvas_black', category: 'bags', label: 'Obsidian Street Pack', shortLabel: 'Black Pack', style: 'school_bag', gender: 'm', primaryColor: '#1f2228', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#242730', tintSecondary: '#14161b' }, price: 0 },
  { id: 'bag_canvas_wine', category: 'bags', label: 'Burgundy Daypack', shortLabel: 'Wine Pack', style: 'school_bag', gender: 'f', primaryColor: '#752432', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#7d2431', tintSecondary: '#1e181b' }, price: 0 },
  { id: 'bag_adv_olive', category: 'bags', label: 'Expedition Rucksack', shortLabel: 'Rucksack', style: 'rucksack', gender: 'm', primaryColor: '#485436', model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.0 }, price: 0 },
  { id: 'bag_adv_black', category: 'bags', label: 'Tactical Black Pack', shortLabel: 'Tactical Pack', style: 'rucksack', gender: 'm', primaryColor: '#23262e', model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#262932' }, price: 0 },
  { id: 'bag_satchel', category: 'bags', label: 'Leather Satchel', shortLabel: 'Satchel', style: 'satchel', gender: 'f', primaryColor: '#5c3822', model: { url: URLS.pfSatchel, rotYDeg: 0, fitScale: 0.96 }, price: 0 },
  { id: 'bag_duffel', category: 'bags', label: 'Track Duffel Bag', shortLabel: 'Track Duffel', style: 'duffel', gender: 'unisex', primaryColor: '#50564d', model: { url: URLS.pfKitBag, rotYDeg: 0, fitScale: 1.02 }, price: 0 },
  { id: 'bag_jetpack', category: 'bags', label: 'Aero Thruster Pack', shortLabel: 'Jetpack', style: 'jetpack', gender: 'm', primaryColor: '#3c4654', model: { url: URLS.waJetpack, rotYDeg: 180, fitScale: 1.02 }, price: 0 },
];

export const MODULAR_WATCHES: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'watches', label: 'Bare Wrist', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#252830', price: 0 },
  { id: 'watch_steel', category: 'watches', label: 'Khronos Steel Watch', shortLabel: 'Steel Watch', style: 'watch', gender: 'unisex', primaryColor: '#b6bec9', model: { url: URLS.khronosWatch, rotYDeg: 0, fitScale: 1.0 }, price: 0 },
  { id: 'watch_gold', category: 'watches', label: 'Gold Chronograph', shortLabel: 'Gold Watch', style: 'watch', gender: 'unisex', primaryColor: '#d4af37', model: { url: URLS.khronosWatch, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#d4af37' }, price: 0 },
  { id: 'watch_brass', category: 'watches', label: 'Heritage Brass Watch', shortLabel: 'Brass Watch', style: 'watch', gender: 'unisex', primaryColor: '#c79b2c', model: { url: URLS.pfPocketWatch, rotYDeg: 0, fitScale: 0.92 }, price: 0 },
];

// ---------------------------------------------------------------------------
// Real Animations + Procedural Poses (incl. real Sit Down matching IMG_6483!)
// ---------------------------------------------------------------------------
export const MODULAR_ANIMS: readonly ModularAnimOption[] = [
  // Idle
  { id: 'anim_idle', category: 'idle', label: 'Natural Stand', shortLabel: 'Stand', kind: 'cc', clipName: 'idle', thumbTint: 'red' },
  { id: 'anim_idle_breathe', category: 'idle', label: 'Relaxed Breathe', shortLabel: 'Breathe', kind: 'cc', clipName: 'idle_breathe', thumbTint: 'red' },
  { id: 'anim_idle_look', category: 'idle', label: 'Look Around', shortLabel: 'Look', kind: 'cc', clipName: 'idle_look', thumbTint: 'red' },
  { id: 'anim_idle_fidget', category: 'idle', label: 'Casual Shift', shortLabel: 'Shift', kind: 'cc', clipName: 'idle_fidget', thumbTint: 'red' },
  { id: 'anim_pose_hips', category: 'idle', label: 'Hands on Hips', shortLabel: 'Confident', kind: 'pose', clipName: 'hands_on_hips', thumbTint: 'red' },
  { id: 'anim_pose_cross', category: 'idle', label: 'Arms Crossed', shortLabel: 'Crossed', kind: 'pose', clipName: 'arms_crossed', thumbTint: 'white' },
  // Walk
  { id: 'anim_walk', category: 'walk', label: 'Street Walk', shortLabel: 'Walk', kind: 'cc', clipName: 'walk', thumbTint: 'red' },
  { id: 'anim_walk_back', category: 'walk', label: 'Step Back', shortLabel: 'Back', kind: 'cc', clipName: 'walk_back', thumbTint: 'red' },
  { id: 'anim_strafe_l', category: 'walk', label: 'Strafe Left', shortLabel: 'Strafe L', kind: 'cc', clipName: 'strafe_left', thumbTint: 'red' },
  { id: 'anim_strafe_r', category: 'walk', label: 'Strafe Right', shortLabel: 'Strafe R', kind: 'cc', clipName: 'strafe_right', thumbTint: 'red' },
  // Run / Athletic
  { id: 'anim_run', category: 'run', label: 'Sprint Run', shortLabel: 'Run', kind: 'cc', clipName: 'run', thumbTint: 'red' },
  { id: 'anim_jump', category: 'run', label: 'Jump Up', shortLabel: 'Jump', kind: 'cc', clipName: 'jump', thumbTint: 'red' },
  { id: 'anim_fall', category: 'run', label: 'Airborne Fall', shortLabel: 'Fall', kind: 'cc', clipName: 'fall', thumbTint: 'red' },
  { id: 'anim_land', category: 'run', label: 'Soft Land', shortLabel: 'Land', kind: 'cc', clipName: 'land', thumbTint: 'red' },
  // Emotes
  { id: 'anim_wave', category: 'emote', label: 'Friendly Wave', shortLabel: 'Wave', kind: 'pose', clipName: 'wave', thumbTint: 'red' },
  { id: 'anim_cheer', category: 'emote', label: 'Arms Up Cheer', shortLabel: 'Cheer', kind: 'pose', clipName: 'cheer', thumbTint: 'red' },
  { id: 'anim_think', category: 'emote', label: 'Thinking Pose', shortLabel: 'Think', kind: 'pose', clipName: 'think', thumbTint: 'red' },
  { id: 'anim_salute', category: 'emote', label: 'Respect Salute', shortLabel: 'Salute', kind: 'pose', clipName: 'salute', thumbTint: 'red' },
  // Phone
  { id: 'anim_phone_call', category: 'phone', label: 'Phone Call', shortLabel: 'Call', kind: 'pose', clipName: 'phone_call', thumbTint: 'red' },
  { id: 'anim_phone_text', category: 'phone', label: 'Check Phone', shortLabel: 'Texting', kind: 'pose', clipName: 'phone_text', thumbTint: 'red' },
  // Sit (shows character sitting cleanly on a dark studio chair/stool matching IMG_6483!)
  { id: 'anim_sit', category: 'sit', label: 'Sit Down', shortLabel: 'Sit Down', kind: 'pose', clipName: 'sit', seatVisible: true, thumbTint: 'white' },
  { id: 'anim_sit_relax', category: 'sit', label: 'Relaxed Lounge', shortLabel: 'Lounge', kind: 'pose', clipName: 'sit_relax', seatVisible: true, thumbTint: 'white' },
  { id: 'anim_sit_lean', category: 'sit', label: 'Lean Forward', shortLabel: 'Lean Fwd', kind: 'pose', clipName: 'sit_lean', seatVisible: true, thumbTint: 'red' },
];

// ---------------------------------------------------------------------------
// Complete Modular Outfit Packs (100% real 3D clothing + hair + accessories)
// ---------------------------------------------------------------------------
export const MODULAR_OUTFIT_PACKS: readonly ModularOutfitPack[] = [
  {
    id: 'pack_clean_male',
    label: 'Urban Street',
    subtitle: 'White tee, indigo jeans, sneakers',
    gender: 'm',
    config: { topId: 'top_tshirt_white', outerwearId: 'none', bottomId: 'bot_jeans_indigo', footwearId: 'shoe_cc_obsidian', hatId: 'none', glassesId: 'none', bagId: 'none', maskId: 'none', watchId: 'watch_steel' },
  },
  {
    id: 'pack_trench_male',
    label: 'Executive Noir',
    subtitle: 'Black coat, crisp shirt, dark denim',
    gender: 'm',
    config: { topId: 'top_shirt_white', outerwearId: 'out_trench_black', bottomId: 'bot_jeans_black', footwearId: 'shoe_cc_boots_black', hatId: 'hat_fedora_charcoal', glassesId: 'gls_khronos', bagId: 'none', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_racer_male',
    label: 'Superbike Racer',
    subtitle: 'AGV helmet, hoodie, black jeans',
    gender: 'm',
    config: { topId: 'top_hoodie_charcoal', outerwearId: 'none', bottomId: 'bot_jeans_black', footwearId: 'shoe_cc_crimson', hatId: 'hat_moto_agv', glassesId: 'none', bagId: 'bag_canvas_black', maskId: 'none', watchId: 'watch_steel' },
  },
  {
    id: 'pack_timber_male',
    label: 'Autumn Street',
    subtitle: 'Camel jacket, hoodie, Timberland boots',
    gender: 'm',
    config: { topId: 'top_tshirt_black', outerwearId: 'out_jacket_camel', bottomId: 'bot_jeans_sand', footwearId: 'shoe_cc_boots_timber', hatId: 'none', glassesId: 'gls_aviator_gold', bagId: 'bag_adv_olive', maskId: 'mask_panther_chain', watchId: 'watch_gold' },
  },
  {
    id: 'pack_summer_male',
    label: 'Coastline Casual',
    subtitle: 'Emerald tee, khaki shorts, low shoes',
    gender: 'm',
    config: { topId: 'top_tshirt_emerald', outerwearId: 'none', bottomId: 'bot_shorts_khaki', footwearId: 'shoe_cc_white', hatId: 'none', glassesId: 'gls_wayfarer', bagId: 'none', maskId: 'mask_studio_cans', watchId: 'watch_steel' },
  },
  {
    id: 'pack_chic_female',
    label: 'City Chic Skirt',
    subtitle: 'White tee, black skirt, ankle boots',
    gender: 'f',
    config: { topId: 'top_tshirt_white', outerwearId: 'none', bottomId: 'bot_skirt_charcoal', footwearId: 'shoe_cc_boots_black', hatId: 'none', glassesId: 'gls_oversized', bagId: 'bag_satchel', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_wine_dress',
    label: 'Evening Velvet',
    subtitle: 'Wine dress, pearl phones, heels/boots',
    gender: 'f',
    config: { topId: 'top_dress_burgundy', outerwearId: 'none', bottomId: 'none', footwearId: 'shoe_cc_boots_black', hatId: 'none', glassesId: 'gls_square', bagId: 'none', maskId: 'mask_panther_chain', watchId: 'watch_gold' },
  },
  {
    id: 'pack_beige_coat_f',
    label: 'Parisian Trench',
    subtitle: 'Beige trench coat, rose skirt, boots',
    gender: 'f',
    config: { topId: 'top_shirt_white', outerwearId: 'out_trench_beige', bottomId: 'bot_skirt_rose', footwearId: 'shoe_cc_boots_brown', hatId: 'hat_wide_brim', glassesId: 'gls_vintage_gold', bagId: 'bag_satchel', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_rose_racer_f',
    label: 'Rose Track Queen',
    subtitle: 'Rose helmet, lilac hoodie, denim',
    gender: 'f',
    config: { topId: 'top_hoodie_lilac', outerwearId: 'none', bottomId: 'bot_jeans_light', footwearId: 'shoe_cc_white', hatId: 'hat_moto_rose', glassesId: 'none', bagId: 'bag_canvas_wine', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_sun_female',
    label: 'Summer Cruise',
    subtitle: 'Blush tee, ivory skirt, straw hat',
    gender: 'f',
    config: { topId: 'top_tshirt_rose', outerwearId: 'none', bottomId: 'bot_skirt_cream', footwearId: 'shoe_cc_white', hatId: 'hat_straw_cruiser', glassesId: 'gls_aviator_gold', bagId: 'bag_satchel', maskId: 'mask_pearl_phones', watchId: 'watch_gold' },
  },
  {
    id: 'pack_minimal_bare',
    label: 'Underwear Only',
    subtitle: 'Strip outer clothes to base layer',
    gender: 'unisex',
    config: { topId: 'none', outerwearId: 'none', bottomId: 'none', footwearId: 'none', hatId: 'none', glassesId: 'none', maskId: 'none', bagId: 'none', watchId: 'none', underwearOn: true },
  },
];

// ---------------------------------------------------------------------------
// Helpers & Defaults
// ---------------------------------------------------------------------------
const MODULAR_STORAGE_KEY = 'cpm_modular_character_v1';

export function isAllowedForSex(gender: ModularGenderTag, sex: ModularSex): boolean {
  if (gender === 'unisex') return true;
  return sex === 'female' ? gender === 'f' : gender === 'm';
}

export function getModularGarment(
  cat: 'tops' | 'outerwear' | 'bottoms' | 'shoes',
  id: string,
): ModularGarmentOption {
  const pool =
    cat === 'tops' ? MODULAR_TOPS
    : cat === 'outerwear' ? MODULAR_OUTERWEAR
    : cat === 'bottoms' ? MODULAR_BOTTOMS
    : MODULAR_SHOES;
  return pool.find((x) => x.id === id) ?? pool[0];
}

export function getModularAccessory(
  cat: 'hats' | 'glasses' | 'masks' | 'bags' | 'watches',
  id: string,
): ModularAccessoryOption {
  const pool =
    cat === 'hats' ? MODULAR_HATS
    : cat === 'glasses' ? MODULAR_GLASSES
    : cat === 'masks' ? MODULAR_MASKS
    : cat === 'bags' ? MODULAR_BAGS
    : MODULAR_WATCHES;
  return pool.find((x) => x.id === id) ?? pool[0];
}

export function getFacePresetsForSex(sex: ModularSex): ModularFacePreset[] {
  return MODULAR_FACE_PRESETS.filter((f) => f.sex === sex);
}

export function getHairPresetsForSex(sex: ModularSex): ModularHairPreset[] {
  return MODULAR_HAIR_PRESETS.filter((h) => h.id === 'none' || isAllowedForSex(h.gender, sex));
}

export function getGarmentsForSex(
  cat: 'tops' | 'outerwear' | 'bottoms' | 'shoes',
  sex: ModularSex,
): ModularGarmentOption[] {
  const pool =
    cat === 'tops' ? MODULAR_TOPS
    : cat === 'outerwear' ? MODULAR_OUTERWEAR
    : cat === 'bottoms' ? MODULAR_BOTTOMS
    : MODULAR_SHOES;
  return pool.filter((x) => x.id === 'none' || isAllowedForSex(x.gender, sex));
}

export function getAccessoriesForSex(
  cat: 'hats' | 'glasses' | 'masks' | 'bags' | 'watches',
  sex: ModularSex,
): ModularAccessoryOption[] {
  const pool =
    cat === 'hats' ? MODULAR_HATS
    : cat === 'glasses' ? MODULAR_GLASSES
    : cat === 'masks' ? MODULAR_MASKS
    : cat === 'bags' ? MODULAR_BAGS
    : MODULAR_WATCHES;
  return pool.filter((x) => x.id === 'none' || isAllowedForSex(x.gender, sex));
}

export function getPacksForSex(sex: ModularSex): ModularOutfitPack[] {
  return MODULAR_OUTFIT_PACKS.filter((p) => isAllowedForSex(p.gender, sex));
}

export function createDefaultModularConfig(sex: ModularSex = 'male'): ModularCharacterConfig {
  const face = getFacePresetsForSex(sex)[0];
  return {
    sex,
    facePresetId: face.id,
    skinHex: face.skinHex,
    eyeHex: face.eyeHex,
    hairStyleId: face.hairStyleId,
    hairColor: face.hairColor,
    buildId: 'build_standard',
    topId: 'top_tshirt_white',
    outerwearId: sex === 'male' ? 'none' : 'none',
    bottomId: sex === 'male' ? 'bot_jeans_indigo' : 'bot_skirt_charcoal',
    footwearId: sex === 'male' ? 'shoe_cc_obsidian' : 'shoe_cc_boots_black',
    underwearOn: true,
    hatId: 'none',
    glassesId: 'none',
    maskId: 'none',
    bagId: 'none',
    watchId: 'none',
    animId: 'anim_idle',
  };
}

/** Keeps every equipped garment, hair, face, and accessory matched to the active sex. */
export function sanitizeModularConfigForSex(
  cfg: ModularCharacterConfig,
  sex: ModularSex,
): ModularCharacterConfig {
  const next: ModularCharacterConfig = { ...cfg, sex };
  const faceValid = MODULAR_FACE_PRESETS.some((f) => f.id === next.facePresetId && f.sex === sex);
  if (!faceValid) {
    const face = getFacePresetsForSex(sex)[0];
    next.facePresetId = face.id;
    next.skinHex = face.skinHex;
    next.eyeHex = face.eyeHex;
    next.hairStyleId = face.hairStyleId;
    next.hairColor = face.hairColor;
  }
  const hair = MODULAR_HAIR_PRESETS.find((h) => h.hairFileId === next.hairStyleId || h.id === next.hairStyleId);
  if (!hair || (hair.hairFileId !== 'none' && !isAllowedForSex(hair.gender, sex))) {
    next.hairStyleId = sex === 'female' ? 'ponytail01' : 'short04';
  }
  const top = getModularGarment('tops', next.topId);
  if (top.id !== 'none' && !isAllowedForSex(top.gender, sex)) {
    next.topId = 'top_tshirt_white';
  }
  const outer = getModularGarment('outerwear', next.outerwearId);
  if (outer.id !== 'none' && !isAllowedForSex(outer.gender, sex)) {
    next.outerwearId = 'none';
  }
  const bot = getModularGarment('bottoms', next.bottomId);
  if (bot.id !== 'none' && !isAllowedForSex(bot.gender, sex)) {
    next.bottomId = sex === 'female' ? 'bot_skirt_charcoal' : 'bot_jeans_indigo';
  }
  const shoe = getModularGarment('shoes', next.footwearId);
  if (shoe.id !== 'none' && !isAllowedForSex(shoe.gender, sex)) {
    next.footwearId = 'shoe_cc_obsidian';
  }
  const hat = getModularAccessory('hats', next.hatId);
  if (hat.id !== 'none' && !isAllowedForSex(hat.gender, sex)) next.hatId = 'none';
  const gls = getModularAccessory('glasses', next.glassesId);
  if (gls.id !== 'none' && !isAllowedForSex(gls.gender, sex)) next.glassesId = 'none';
  const mask = getModularAccessory('masks', next.maskId);
  if (mask.id !== 'none' && !isAllowedForSex(mask.gender, sex)) next.maskId = 'none';
  const bag = getModularAccessory('bags', next.bagId);
  if (bag.id !== 'none' && !isAllowedForSex(bag.gender, sex)) next.bagId = 'none';
  const watch = getModularAccessory('watches', next.watchId);
  if (watch.id !== 'none' && !isAllowedForSex(watch.gender, sex)) next.watchId = 'none';
  return next;
}

export function loadSavedModularConfig(): ModularCharacterConfig {
  const def = createDefaultModularConfig('male');
  if (typeof window === 'undefined') return def;
  try {
    const raw = window.localStorage.getItem(MODULAR_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<ModularCharacterConfig>;
    const sex: ModularSex = parsed.sex === 'female' ? 'female' : 'male';
    return sanitizeModularConfigForSex({ ...def, ...parsed, sex }, sex);
  } catch {
    return def;
  }
}

export function saveModularConfig(cfg: ModularCharacterConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MODULAR_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}
