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
  { id: 'none', category: 'tops', label: 'No Top', shortLabel: 'Remove Top', gender: 'unisex', kind: 'none', primaryColor: '#2c303a', price: 0 },
  // --- MEN'S TOPS (strictly male) ---
  { id: 'top_m_tee_white', category: 'tops', label: 'Men White Crew Tee', shortLabel: 'White Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#e8eaee', secondaryColor: '#c9ccd4', price: 0 },
  { id: 'top_m_tee_charcoal', category: 'tops', label: 'Men Charcoal Drift Tee', shortLabel: 'Black Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#363a45', secondaryColor: '#565c6b', price: 0 },
  { id: 'top_m_tee_navy', category: 'tops', label: 'Men Royal Navy Tee', shortLabel: 'Navy Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#28528d', secondaryColor: '#df942e', price: 0 },
  { id: 'top_m_tee_red', category: 'tops', label: 'Men Superbike Red Tee', shortLabel: 'Moto Red', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#b0242f', secondaryColor: '#f0f1f4', price: 0 },
  { id: 'top_m_tee_green', category: 'tops', label: 'Men Emerald Drift Tee', shortLabel: 'Drift Green', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#1e7a4b', secondaryColor: '#e8eaee', price: 0 },
  { id: 'top_m_tee_gold', category: 'tops', label: 'Men Amber Street Tee', shortLabel: 'Amber Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#c9882a', secondaryColor: '#2e323c', price: 0 },
  { id: 'top_m_tee_slate', category: 'tops', label: 'Men Steel Blue Tee', shortLabel: 'Steel Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#4d6580', secondaryColor: '#d0d7e0', price: 0 },
  { id: 'top_m_tee_sand', category: 'tops', label: 'Men Desert Sand Tee', shortLabel: 'Sand Tee', gender: 'm', kind: 'cc', ccId: 'tshirt', primaryColor: '#bfa482', secondaryColor: '#363a45', price: 0 },
  { id: 'top_m_hoodie_dark', category: 'tops', label: 'Men Carbon Moto Hoodie', shortLabel: 'Moto Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#343944', secondaryColor: '#c62828', price: 0 },
  { id: 'top_m_hoodie_grey', category: 'tops', label: 'Men Heather Grey Hoodie', shortLabel: 'Grey Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#8d949e', secondaryColor: '#4b525c', price: 0 },
  { id: 'top_m_hoodie_olive', category: 'tops', label: 'Men Olive Cargo Hoodie', shortLabel: 'Olive Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#4f5d3f', secondaryColor: '#2f3825', price: 0 },
  { id: 'top_m_hoodie_navy', category: 'tops', label: 'Men Racing Blue Hoodie', shortLabel: 'Blue Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#274d84', secondaryColor: '#e8eaee', price: 0 },
  { id: 'top_m_hoodie_wine', category: 'tops', label: 'Men Burgundy Hoodie', shortLabel: 'Wine Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#7a2839', secondaryColor: '#3d161f', price: 0 },
  { id: 'top_m_hoodie_cream', category: 'tops', label: 'Men Stone Cream Hoodie', shortLabel: 'Cream Hoodie', gender: 'm', kind: 'cc', ccId: 'hoodie', primaryColor: '#dcd6cb', secondaryColor: '#8f8679', price: 0 },
  { id: 'top_m_shirt_white', category: 'tops', label: 'Men Tailored White Shirt', shortLabel: 'White Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#eceeef', secondaryColor: '#c9cdd4', price: 0 },
  { id: 'top_m_shirt_sky', category: 'tops', label: 'Men Sky Oxford Shirt', shortLabel: 'Sky Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#8aa9cc', secondaryColor: '#f0f2f5', price: 0 },
  { id: 'top_m_shirt_dark', category: 'tops', label: 'Men Charcoal Dress Shirt', shortLabel: 'Dark Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#323742', secondaryColor: '#5c6373', price: 0 },
  { id: 'top_m_shirt_sand', category: 'tops', label: 'Men Warm Sand Shirt', shortLabel: 'Sand Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#b99f7d', secondaryColor: '#f2ece2', price: 0 },
  { id: 'top_m_shirt_forest', category: 'tops', label: 'Men Forest Linen Shirt', shortLabel: 'Green Shirt', gender: 'm', kind: 'cc', ccId: 'shirt', primaryColor: '#2d5742', secondaryColor: '#dce3de', price: 0 },

  // --- WOMEN'S TOPS, BLOUSES & DRESSES (strictly female) ---
  { id: 'top_f_tee_white', category: 'tops', label: 'Women Fitted White Tee', shortLabel: 'White Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#f0f1f4', secondaryColor: '#e0c6cf', price: 0 },
  { id: 'top_f_tee_rose', category: 'tops', label: 'Women Blush Rose Tee', shortLabel: 'Rose Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#cc6e8b', secondaryColor: '#f7dde6', price: 0 },
  { id: 'top_f_tee_lilac', category: 'tops', label: 'Women Soft Lilac Tee', shortLabel: 'Lilac Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#9c7eb8', secondaryColor: '#ede4f5', price: 0 },
  { id: 'top_f_tee_coral', category: 'tops', label: 'Women Sunset Coral Tee', shortLabel: 'Coral Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#d96c5a', secondaryColor: '#f9e2dc', price: 0 },
  { id: 'top_f_tee_mint', category: 'tops', label: 'Women Fresh Mint Tee', shortLabel: 'Mint Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#69b09a', secondaryColor: '#e5f5ef', price: 0 },
  { id: 'top_f_tee_charcoal', category: 'tops', label: 'Women Noir Fitted Tee', shortLabel: 'Black Tee', gender: 'f', kind: 'cc', ccId: 'tshirt', primaryColor: '#363a45', secondaryColor: '#b56e85', price: 0 },
  { id: 'top_f_hoodie_lilac', category: 'tops', label: 'Women Pastel Lilac Hoodie', shortLabel: 'Lilac Hoodie', gender: 'f', kind: 'cc', ccId: 'hoodie', primaryColor: '#947ab0', secondaryColor: '#614d75', price: 0 },
  { id: 'top_f_hoodie_rose', category: 'tops', label: 'Women Rose Track Hoodie', shortLabel: 'Rose Hoodie', gender: 'f', kind: 'cc', ccId: 'hoodie', primaryColor: '#c76885', secondaryColor: '#7a3449', price: 0 },
  { id: 'top_f_hoodie_cream', category: 'tops', label: 'Women Ivory Cozy Hoodie', shortLabel: 'Ivory Hoodie', gender: 'f', kind: 'cc', ccId: 'hoodie', primaryColor: '#e6dfd5', secondaryColor: '#b0a597', price: 0 },
  { id: 'top_f_hoodie_sage', category: 'tops', label: 'Women Sage Street Hoodie', shortLabel: 'Sage Hoodie', gender: 'f', kind: 'cc', ccId: 'hoodie', primaryColor: '#7c9484', secondaryColor: '#485c4f', price: 0 },
  { id: 'top_f_shirt_ivory', category: 'tops', label: 'Women Silk Ivory Blouse', shortLabel: 'Ivory Blouse', gender: 'f', kind: 'cc', ccId: 'shirt', primaryColor: '#f2ece4', secondaryColor: '#d9d0c5', price: 0 },
  { id: 'top_f_shirt_blush', category: 'tops', label: 'Women Satin Blush Blouse', shortLabel: 'Blush Blouse', gender: 'f', kind: 'cc', ccId: 'shirt', primaryColor: '#d898a8', secondaryColor: '#f7e6ea', price: 0 },
  { id: 'top_f_shirt_sky', category: 'tops', label: 'Women Sky Chic Shirt', shortLabel: 'Sky Shirt', gender: 'f', kind: 'cc', ccId: 'shirt', primaryColor: '#8eb2d4', secondaryColor: '#f2f6fa', price: 0 },
  { id: 'top_f_shirt_plum', category: 'tops', label: 'Women Berry Wine Blouse', shortLabel: 'Berry Blouse', gender: 'f', kind: 'cc', ccId: 'shirt', primaryColor: '#7d3451', secondaryColor: '#e6cfd8', price: 0 },
  // Real 3D Dresses (Female ONLY — occupies top+bottom cleanly!)
  { id: 'top_dress_burgundy', category: 'tops', label: 'Velvet Wine Dress', shortLabel: 'Wine Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#842639', secondaryColor: '#361b21', price: 0 },
  { id: 'top_dress_noir', category: 'tops', label: 'Little Black Dress', shortLabel: 'Black Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#333640', secondaryColor: '#525663', price: 0 },
  { id: 'top_dress_emerald', category: 'tops', label: 'Emerald Evening Dress', shortLabel: 'Green Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#21694e', secondaryColor: '#164030', price: 0 },
  { id: 'top_dress_rose', category: 'tops', label: 'Blush Satin Dress', shortLabel: 'Rose Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#c76984', secondaryColor: '#783447', price: 0 },
  { id: 'top_dress_cobalt', category: 'tops', label: 'Royal Blue Dress', shortLabel: 'Blue Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#295396', secondaryColor: '#18325c', price: 0 },
  { id: 'top_dress_gold', category: 'tops', label: 'Champagne Gold Dress', shortLabel: 'Gold Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#c9a66b', secondaryColor: '#735a33', price: 0 },
  { id: 'top_dress_crimson', category: 'tops', label: 'Scarlet Runway Dress', shortLabel: 'Red Dress', gender: 'f', kind: 'cc', ccId: 'dress', primaryColor: '#ab2632', secondaryColor: '#4f1218', price: 0 },
];

export const MODULAR_OUTERWEAR: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'outerwear', label: 'No Jacket / Coat', shortLabel: 'Remove Coat', gender: 'unisex', kind: 'none', primaryColor: '#2c303a', price: 0 },
  // --- MEN'S OUTERWEAR (Biker / Moto / Street / Trench) ---
  { id: 'out_m_moto_red', category: 'outerwear', label: 'Superbike Red Moto Jacket', shortLabel: 'Red Moto', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#a62630', secondaryColor: '#30343d', price: 0 },
  { id: 'out_m_moto_stealth', category: 'outerwear', label: 'Carbon Rider Jacket', shortLabel: 'Rider Black', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#343842', secondaryColor: '#565c6b', price: 0 },
  { id: 'out_m_moto_blue', category: 'outerwear', label: 'GP Racing Blue Jacket', shortLabel: 'GP Blue', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#234a87', secondaryColor: '#eceef2', price: 0 },
  { id: 'out_m_moto_lime', category: 'outerwear', label: 'Kawasaki Lime Moto', shortLabel: 'Lime Moto', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#4c993b', secondaryColor: '#2d3138', price: 0 },
  { id: 'out_m_jacket_camel', category: 'outerwear', label: 'Camel Street Jacket', shortLabel: 'Camel Jacket', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#9c7f58', secondaryColor: '#543c29', price: 0 },
  { id: 'out_m_jacket_navy', category: 'outerwear', label: 'Tailored Navy Blazer', shortLabel: 'Navy Blazer', gender: 'm', kind: 'cc', ccId: 'jacket', primaryColor: '#283d5e', secondaryColor: '#19263c', price: 0 },
  { id: 'out_m_trench_charcoal', category: 'outerwear', label: 'Charcoal Trench Coat', shortLabel: 'Dark Coat', gender: 'm', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#383c47', secondaryColor: '#252830', price: 0 },
  { id: 'out_m_trench_olive', category: 'outerwear', label: 'Olive Long Coat', shortLabel: 'Olive Coat', gender: 'm', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#4f5a42', secondaryColor: '#2a3023', price: 0 },
  { id: 'out_m_trench_beige', category: 'outerwear', label: 'Classic Camel Trench', shortLabel: 'Beige Coat', gender: 'm', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#b89f7d', secondaryColor: '#66503a', price: 0 },
  // --- WOMEN'S OUTERWEAR (Moto / Blazers / Parisian Trench) ---
  { id: 'out_f_moto_rose', category: 'outerwear', label: 'Rose Track Moto Jacket', shortLabel: 'Rose Moto', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#c46c88', secondaryColor: '#3b242c', price: 0 },
  { id: 'out_f_moto_wine', category: 'outerwear', label: 'Crimson Moto Blazer', shortLabel: 'Wine Jacket', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#822839', secondaryColor: '#3d161e', price: 0 },
  { id: 'out_f_jacket_ivory', category: 'outerwear', label: 'Ivory Chic Blazer', shortLabel: 'Ivory Blazer', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#e6dfd5', secondaryColor: '#9e9589', price: 0 },
  { id: 'out_f_jacket_noir', category: 'outerwear', label: 'Noir Leather Biker', shortLabel: 'Biker Black', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#353842', secondaryColor: '#7a3345', price: 0 },
  { id: 'out_f_jacket_camel', category: 'outerwear', label: 'Warm Tan Blazer', shortLabel: 'Tan Blazer', gender: 'f', kind: 'cc', ccId: 'jacket', primaryColor: '#a6875e', secondaryColor: '#5c452d', price: 0 },
  { id: 'out_f_trench_beige', category: 'outerwear', label: 'Parisian Beige Trench', shortLabel: 'Beige Coat', gender: 'f', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#bf9f7b', secondaryColor: '#6b5139', price: 0 },
  { id: 'out_f_trench_plum', category: 'outerwear', label: 'Plum Runway Trench', shortLabel: 'Plum Coat', gender: 'f', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#693852', secondaryColor: '#361c2a', price: 0 },
  { id: 'out_f_trench_charcoal', category: 'outerwear', label: 'Midnight Chic Trench', shortLabel: 'Dark Coat', gender: 'f', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#3a3d47', secondaryColor: '#262830', price: 0 },
  { id: 'out_f_trench_cream', category: 'outerwear', label: 'Pearl Long Coat', shortLabel: 'Pearl Coat', gender: 'f', kind: 'cc', ccId: 'trenchcoat', primaryColor: '#e3dcd3', secondaryColor: '#a69c8f', price: 0 },
];

export const MODULAR_BOTTOMS: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'bottoms', label: 'No Bottoms', shortLabel: 'Remove', gender: 'unisex', kind: 'none', primaryColor: '#2c303a', price: 0 },
  // --- MEN'S PANTS & SHORTS (ZERO skirts!) ---
  { id: 'bot_m_jeans_indigo', category: 'bottoms', label: 'Men Classic Indigo Jeans', shortLabel: 'Indigo Jeans', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#3a6094', price: 0 },
  { id: 'bot_m_jeans_charcoal', category: 'bottoms', label: 'Men Moto Rider Jeans', shortLabel: 'Rider Jeans', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#323640', price: 0 },
  { id: 'bot_m_jeans_slate', category: 'bottoms', label: 'Men Charcoal Cargo Denim', shortLabel: 'Grey Jeans', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#525864', price: 0 },
  { id: 'bot_m_jeans_light', category: 'bottoms', label: 'Men Ice Wash Denim', shortLabel: 'Light Denim', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#7b9bc0', price: 0 },
  { id: 'bot_m_jeans_sand', category: 'bottoms', label: 'Men Sand Chino Trousers', shortLabel: 'Sand Chinos', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#b09976', price: 0 },
  { id: 'bot_m_jeans_olive', category: 'bottoms', label: 'Men Olive Tactical Pants', shortLabel: 'Olive Pants', gender: 'm', kind: 'cc', ccId: 'jeans', primaryColor: '#4c573f', price: 0 },
  { id: 'bot_m_shorts_khaki', category: 'bottoms', label: 'Men Khaki Street Shorts', shortLabel: 'Khaki Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#a6916d', price: 0 },
  { id: 'bot_m_shorts_dark', category: 'bottoms', label: 'Men Charcoal Sport Shorts', shortLabel: 'Dark Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#353944', price: 0 },
  { id: 'bot_m_shorts_denim', category: 'bottoms', label: 'Men Blue Denim Shorts', shortLabel: 'Denim Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#416596', price: 0 },
  { id: 'bot_m_shorts_olive', category: 'bottoms', label: 'Men Olive Cargo Knickers', shortLabel: 'Olive Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#525e3f', price: 0 },
  { id: 'bot_m_shorts_red', category: 'bottoms', label: 'Men Track Red Shorts', shortLabel: 'Red Shorts', gender: 'm', kind: 'cc', ccId: 'shorts', primaryColor: '#992832', price: 0 },

  // --- WOMEN'S SKIRTS, JEANS & SHORTS ---
  { id: 'bot_skirt_charcoal', category: 'bottoms', label: 'Charcoal Pleated Skirt', shortLabel: 'Black Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#383b45', price: 0 },
  { id: 'bot_skirt_rose', category: 'bottoms', label: 'Rose Street Skirt', shortLabel: 'Rose Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#bf607d', price: 0 },
  { id: 'bot_skirt_cream', category: 'bottoms', label: 'Ivory Chic Skirt', shortLabel: 'Ivory Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#e3dcd1', price: 0 },
  { id: 'bot_skirt_burgundy', category: 'bottoms', label: 'Burgundy A-Line Skirt', shortLabel: 'Wine Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#80273a', price: 0 },
  { id: 'bot_skirt_navy', category: 'bottoms', label: 'Royal Navy Skirt', shortLabel: 'Navy Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#2a4575', price: 0 },
  { id: 'bot_skirt_camel', category: 'bottoms', label: 'Warm Camel Skirt', shortLabel: 'Camel Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#a88259', price: 0 },
  { id: 'bot_skirt_emerald', category: 'bottoms', label: 'Emerald Pleated Skirt', shortLabel: 'Green Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#23664c', price: 0 },
  { id: 'bot_skirt_lilac', category: 'bottoms', label: 'Lilac Summer Skirt', shortLabel: 'Lilac Skirt', gender: 'f', kind: 'cc', ccId: 'skirt', primaryColor: '#967ab3', price: 0 },
  { id: 'bot_f_jeans_light', category: 'bottoms', label: 'Women Ice Wash Jeans', shortLabel: 'Light Jeans', gender: 'f', kind: 'cc', ccId: 'jeans', primaryColor: '#86a6cc', price: 0 },
  { id: 'bot_f_jeans_indigo', category: 'bottoms', label: 'Women Slim Indigo Jeans', shortLabel: 'Indigo Jeans', gender: 'f', kind: 'cc', ccId: 'jeans', primaryColor: '#3d6396', price: 0 },
  { id: 'bot_f_jeans_charcoal', category: 'bottoms', label: 'Women Noir Slim Jeans', shortLabel: 'Dark Jeans', gender: 'f', kind: 'cc', ccId: 'jeans', primaryColor: '#363a45', price: 0 },
  { id: 'bot_f_jeans_cream', category: 'bottoms', label: 'Women Ivory High Jeans', shortLabel: 'Ivory Jeans', gender: 'f', kind: 'cc', ccId: 'jeans', primaryColor: '#e3dcd2', price: 0 },
  { id: 'bot_f_shorts_denim', category: 'bottoms', label: 'Women Denim Shorts', shortLabel: 'Denim Shorts', gender: 'f', kind: 'cc', ccId: 'shorts', primaryColor: '#5c82b0', price: 0 },
  { id: 'bot_f_shorts_cream', category: 'bottoms', label: 'Women Cream Chic Shorts', shortLabel: 'Cream Shorts', gender: 'f', kind: 'cc', ccId: 'shorts', primaryColor: '#e3dbd0', price: 0 },
  { id: 'bot_f_shorts_rose', category: 'bottoms', label: 'Women Rose Lounge Shorts', shortLabel: 'Rose Shorts', gender: 'f', kind: 'cc', ccId: 'shorts', primaryColor: '#c26d87', price: 0 },
];

export const MODULAR_SHOES: readonly ModularGarmentOption[] = [
  { id: 'none', category: 'shoes', label: 'Barefoot', shortLabel: 'Barefoot', gender: 'unisex', kind: 'none', primaryColor: '#2c303a', price: 0 },
  // Real 3D Modular Skinned Shoes & Boots (fit morphs & sit/walk seamlessly!)
  { id: 'shoe_cc_leather_brown', category: 'shoes', label: 'Chestnut Classic Shoes', shortLabel: 'Brown Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#754629', secondaryColor: '#e5e7eb', price: 0 },
  { id: 'shoe_cc_obsidian', category: 'shoes', label: 'Charcoal Classic Shoes', shortLabel: 'Dark Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#343842', secondaryColor: '#d4d6dc', price: 0 },
  { id: 'shoe_cc_white', category: 'shoes', label: 'Crisp White Low Shoes', shortLabel: 'White Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#eceef2', secondaryColor: '#b8bcc4', price: 0 },
  { id: 'shoe_cc_crimson', category: 'shoes', label: 'Crimson Moto Shoes', shortLabel: 'Red Shoes', gender: 'unisex', kind: 'cc', ccId: 'shoes', primaryColor: '#a82732', secondaryColor: '#eceef2', price: 0 },
  { id: 'shoe_cc_boots_timber', category: 'shoes', label: 'Timberland Wheat Boots', shortLabel: 'Timber Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#c28a40', secondaryColor: '#54381d', price: 0 },
  { id: 'shoe_cc_boots_black', category: 'shoes', label: 'Rider Leather Boots', shortLabel: 'Rider Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#343740', secondaryColor: '#1f2128', price: 0 },
  { id: 'shoe_cc_boots_brown', category: 'shoes', label: 'Espresso Ankle Boots', shortLabel: 'Brown Boots', gender: 'unisex', kind: 'cc', ccId: 'boots', primaryColor: '#593b28', secondaryColor: '#2e1f16', price: 0 },
  { id: 'shoe_cc_boots_burgundy', category: 'shoes', label: 'Wine Combat Boots', shortLabel: 'Wine Boots', gender: 'f', kind: 'cc', ccId: 'boots', primaryColor: '#75273a', secondaryColor: '#2b191e', price: 0 },
  { id: 'shoe_cc_boots_cream', category: 'shoes', label: 'Ivory Fashion Boots', shortLabel: 'Ivory Boots', gender: 'f', kind: 'cc', ccId: 'boots', primaryColor: '#e3dcd2', secondaryColor: '#7a6f62', price: 0 },
  // Real 3D Fitted Sneaker GLBs (ankles extend seamlessly into collars!)
  { id: 'shoe_glb_nike', category: 'shoes', label: 'Nike Air Street', shortLabel: 'Nike Air', gender: 'unisex', kind: 'glb', primaryColor: '#e5e7eb', model: { url: URLS.svNike, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_adidas', category: 'shoes', label: 'Adidas Court Pro', shortLabel: 'Adidas', gender: 'unisex', kind: 'glb', primaryColor: '#eef0f4', model: { url: URLS.svAdidas, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_puma', category: 'shoes', label: 'Puma RS Runner', shortLabel: 'Puma RS', gender: 'unisex', kind: 'glb', primaryColor: '#cfd4dc', model: { url: URLS.svPuma, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_nb', category: 'shoes', label: 'New Balance 574', shortLabel: 'NB 574', gender: 'unisex', kind: 'glb', primaryColor: '#6f7782', model: { url: URLS.svNb, rotYDeg: 180, fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_converse', category: 'shoes', label: 'Converse Chuck Hi', shortLabel: 'Converse', gender: 'unisex', kind: 'glb', primaryColor: '#363a45', model: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.06 }, shoeLeftModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'lConv', fitScale: 1.06 }, shoeRightModel: { url: URLS.svSneakers, rotYDeg: 135, meshIncludePattern: 'rConv', fitScale: 1.06 }, price: 0 },
  { id: 'shoe_glb_trainer', category: 'shoes', label: 'Street Trainer Pro', shortLabel: 'Trainer Pro', gender: 'unisex', kind: 'glb', primaryColor: '#8d949e', model: { url: URLS.khronosShoe, rotYDeg: 90, fitScale: 1.06 }, price: 0 },
];

// ---------------------------------------------------------------------------
// Real 3D High-Detail Accessories (Zero low-poly junk!)
// ---------------------------------------------------------------------------
export const MODULAR_HATS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'hats', label: 'No Hat', shortLabel: 'No Hat', style: 'none', gender: 'unisex', primaryColor: '#2c303a', price: 0 },
  { id: 'hat_moto_agv', category: 'hats', label: 'AGV Racing Helmet', shortLabel: 'AGV Helmet', style: 'full_helmet', gender: 'unisex', primaryColor: '#b82028', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012 }, price: 0 },
  { id: 'hat_moto_stealth', category: 'hats', label: 'Carbon Moto Helmet', shortLabel: 'Carbon Helm', style: 'full_helmet', gender: 'm', primaryColor: '#323640', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#363b47' }, price: 0 },
  { id: 'hat_moto_gp_blue', category: 'hats', label: 'GP Blue Helmet', shortLabel: 'GP Blue', style: 'full_helmet', gender: 'm', primaryColor: '#255299', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#255299' }, price: 0 },
  { id: 'hat_moto_pearl', category: 'hats', label: 'Pearl White Helmet', shortLabel: 'Pearl Helmet', style: 'full_helmet', gender: 'unisex', primaryColor: '#eceef2', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#eef1f6' }, price: 0 },
  { id: 'hat_moto_rose', category: 'hats', label: 'Rose Gold Helmet', shortLabel: 'Rose Helmet', style: 'full_helmet', gender: 'f', primaryColor: '#cf748a', model: { url: URLS.wrMotoHelm, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.56, seatBiasZ: -0.012, tintPrimary: '#cc6e84' }, price: 0 },
  { id: 'hat_flight_aviator', category: 'hats', label: 'Leather Aviator Helmet', shortLabel: 'Aviator Helm', style: 'flight_helmet', gender: 'unisex', primaryColor: '#69452a', model: { url: URLS.khrFlightHelm, rotYDeg: 180, meshIncludePattern: 'LeatherParts_low|GlassPlastic_low|Lenses_low', fitScale: 1.0, seatBiasY: 0.58, seatBiasZ: -0.01 }, price: 0 },
  { id: 'hat_fedora_charcoal', category: 'hats', label: 'Charcoal Fedora', shortLabel: 'Fedora', style: 'fedora', gender: 'm', primaryColor: '#353842', model: { url: URLS.sbFedora, rotYDeg: 0, fitScale: 1.0, seatBiasY: 0.24 }, price: 0 },
  { id: 'hat_wide_brim', category: 'hats', label: 'Wide-Brim Sun Hat', shortLabel: 'Wide Brim', style: 'fedora', gender: 'f', primaryColor: '#45382e', model: { url: URLS.wrHatGltf, rotYDeg: 180, fitScale: 1.02, seatBiasY: 0.22 }, price: 0 },
  { id: 'hat_straw_cruiser', category: 'hats', label: 'Woven Straw Hat', shortLabel: 'Straw Hat', style: 'straw', gender: 'f', primaryColor: '#d8b467', model: { url: URLS.emLuffyHat, rotYDeg: 0, fitScale: 1.0, seatBiasY: 0.22 }, price: 0 },
  { id: 'hat_crown_gold', category: 'hats', label: 'Royal Gold Crown', shortLabel: 'Gold Crown', style: 'crown', gender: 'f', primaryColor: '#d4af37', model: { url: URLS.pfCrown, rotYDeg: 0, fitScale: 0.96, seatBiasY: 0.14 }, price: 0 },
];

export const MODULAR_GLASSES: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'glasses', label: 'No Glasses', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#2c303a', price: 0 },
  { id: 'gls_khronos', category: 'glasses', label: 'Studio Black Shades', shortLabel: 'Studio Black', style: 'wayfarer', gender: 'unisex', primaryColor: '#323640', model: { url: URLS.khronosShades, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_aviator_gold', category: 'glasses', label: 'Gold Aviators', shortLabel: 'Gold Aviator', style: 'aviator', gender: 'unisex', primaryColor: '#c9a227', model: { url: URLS.br05, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'gls_wayfarer', category: 'glasses', label: 'Midnight Wayfarer', shortLabel: 'Wayfarer', style: 'wayfarer', gender: 'unisex', primaryColor: '#30343d', model: { url: URLS.wrGlasses1, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_noir_gold', category: 'glasses', label: 'Gold-Bridge Noir', shortLabel: 'Noir Gold', style: 'wayfarer', gender: 'unisex', primaryColor: '#343842', model: { url: URLS.wrGlasses2, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_oval_black', category: 'glasses', label: 'Retro Oval Blacks', shortLabel: 'Oval Black', style: 'oval', gender: 'unisex', primaryColor: '#2e313b', model: { url: URLS.mClassicBlack, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_amber', category: 'glasses', label: 'Solar Amber Street', shortLabel: 'Amber Shade', style: 'square', gender: 'unisex', primaryColor: '#e3b819', model: { url: URLS.mYellow, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_round', category: 'glasses', label: 'Wire Round Shades', shortLabel: 'Wire Round', style: 'round', gender: 'unisex', primaryColor: '#566370', model: { url: URLS.mAviator, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_square', category: 'glasses', label: 'Chic Square Frames', shortLabel: 'Square Frame', style: 'square', gender: 'f', primaryColor: '#cc3b66', model: { url: URLS.mSquare, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_shield', category: 'glasses', label: 'Sport Track Wrap', shortLabel: 'Track Wrap', style: 'biker', gender: 'm', primaryColor: '#2e323d', model: { url: URLS.emSunGlasses, rotYDeg: 0, fitScale: 0.98 }, price: 0 },
  { id: 'gls_clubmaster', category: 'glasses', label: 'Clubmaster Dark', shortLabel: 'Clubmaster', style: 'wayfarer', gender: 'unisex', primaryColor: '#323640', model: { url: URLS.br01, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_navigator', category: 'glasses', label: 'Navigator Tint', shortLabel: 'Navigator', style: 'square', gender: 'unisex', primaryColor: '#393e48', model: { url: URLS.br02, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_optical', category: 'glasses', label: 'Tortoise Optical', shortLabel: 'Optical Pro', style: 'optical', gender: 'unisex', primaryColor: '#69452a', model: { url: URLS.br04, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_vintage_gold', category: 'glasses', label: 'Vintage Gold Round', shortLabel: 'Vintage Gold', style: 'round', gender: 'unisex', primaryColor: '#c2993a', model: { url: URLS.br06, rotYDeg: 180, fitScale: 0.98 }, price: 0 },
  { id: 'gls_oversized', category: 'glasses', label: 'Oversized Cruise', shortLabel: 'Oversized', style: 'square', gender: 'f', primaryColor: '#3d3740', model: { url: URLS.br07, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
];

export const MODULAR_MASKS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'masks', label: 'None', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#2c303a', price: 0 },
  { id: 'mask_panther_chain', category: 'masks', label: 'Silver Claw Necklace', shortLabel: 'Claw Chain', style: 'necklace', gender: 'unisex', primaryColor: '#cbd5e1', model: { url: URLS.wrPantherChain, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'mask_studio_cans', category: 'masks', label: 'Pro Studio Headphones', shortLabel: 'Studio Cans', style: 'headphones', gender: 'unisex', primaryColor: '#363a45', model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.48 }, price: 0 },
  { id: 'mask_crimson_dj', category: 'masks', label: 'Crimson DJ Headphones', shortLabel: 'Crimson DJ', style: 'headphones', gender: 'm', primaryColor: '#b82028', model: { url: URLS.wrHeadphones, rotYDeg: 180, fitScale: 1.0, seatBiasY: 0.48, tintPrimary: '#b82028' }, price: 0 },
  { id: 'mask_street_phones', category: 'masks', label: 'Wireless Street Phones', shortLabel: 'Street Phones', style: 'headphones', gender: 'unisex', primaryColor: '#3a404d', model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.5 }, price: 0 },
  { id: 'mask_pearl_phones', category: 'masks', label: 'Pearl Headphones', shortLabel: 'Pearl Phones', style: 'headphones', gender: 'f', primaryColor: '#eceef2', model: { url: URLS.pfHeadphones, rotYDeg: 0, fitScale: 1.02, seatBiasY: 0.5, tintPrimary: '#eef1f6' }, price: 0 },
  { id: 'mask_joker', category: 'masks', label: 'Street Joker Mask', shortLabel: 'Joker Mask', style: 'face_mask', gender: 'm', primaryColor: '#eceef2', model: { url: URLS.wrJokerMask, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
  { id: 'mask_tiger', category: 'masks', label: 'Bengal Tiger Mask', shortLabel: 'Tiger Mask', style: 'face_mask', gender: 'unisex', primaryColor: '#d97724', model: { url: URLS.wrTigerMask, rotYDeg: 180, fitScale: 1.0 }, price: 0 },
];

export const MODULAR_BAGS: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'bags', label: 'No Bag', shortLabel: 'No Bag', style: 'none', gender: 'unisex', primaryColor: '#2c303a', price: 0 },
  { id: 'bag_canvas_navy', category: 'bags', label: 'Classic School Pack', shortLabel: 'School Pack', style: 'school_bag', gender: 'unisex', primaryColor: '#2b4061', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0 }, price: 0 },
  { id: 'bag_canvas_black', category: 'bags', label: 'Charcoal Street Pack', shortLabel: 'Black Pack', style: 'school_bag', gender: 'm', primaryColor: '#363b45', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#363b45', tintSecondary: '#1f2229' }, price: 0 },
  { id: 'bag_canvas_wine', category: 'bags', label: 'Burgundy Daypack', shortLabel: 'Wine Pack', style: 'school_bag', gender: 'f', primaryColor: '#822939', model: { url: URLS.pfPupilBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#822939', tintSecondary: '#291f22' }, price: 0 },
  { id: 'bag_adv_olive', category: 'bags', label: 'Expedition Rucksack', shortLabel: 'Rucksack', style: 'rucksack', gender: 'm', primaryColor: '#52613e', model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.0 }, price: 0 },
  { id: 'bag_adv_black', category: 'bags', label: 'Tactical Rider Pack', shortLabel: 'Rider Pack', style: 'rucksack', gender: 'm', primaryColor: '#343842', model: { url: URLS.pfAdvBag, rotYDeg: 0, fitScale: 1.0, tintPrimary: '#363b47' }, price: 0 },
  { id: 'bag_satchel', category: 'bags', label: 'Leather Satchel', shortLabel: 'Satchel', style: 'satchel', gender: 'f', primaryColor: '#6b4228', model: { url: URLS.pfSatchel, rotYDeg: 0, fitScale: 0.96 }, price: 0 },
  { id: 'bag_duffel', category: 'bags', label: 'Track Duffel Bag', shortLabel: 'Track Duffel', style: 'duffel', gender: 'unisex', primaryColor: '#5c6358', model: { url: URLS.pfKitBag, rotYDeg: 0, fitScale: 1.02 }, price: 0 },
  { id: 'bag_jetpack', category: 'bags', label: 'Aero Thruster Pack', shortLabel: 'Jetpack', style: 'jetpack', gender: 'm', primaryColor: '#434f61', model: { url: URLS.waJetpack, rotYDeg: 180, fitScale: 1.02 }, price: 0 },
];

export const MODULAR_WATCHES: readonly ModularAccessoryOption[] = [
  { id: 'none', category: 'watches', label: 'Bare Wrist', shortLabel: 'None', style: 'none', gender: 'unisex', primaryColor: '#2c303a', price: 0 },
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
  // Sit
  { id: 'anim_sit', category: 'sit', label: 'Sit Down', shortLabel: 'Sit Down', kind: 'pose', clipName: 'sit', seatVisible: true, thumbTint: 'white' },
  { id: 'anim_sit_relax', category: 'sit', label: 'Relaxed Lounge', shortLabel: 'Lounge', kind: 'pose', clipName: 'sit_relax', seatVisible: true, thumbTint: 'white' },
  { id: 'anim_sit_lean', category: 'sit', label: 'Lean Forward', shortLabel: 'Lean Fwd', kind: 'pose', clipName: 'sit_lean', seatVisible: true, thumbTint: 'red' },
];

// ---------------------------------------------------------------------------
// Complete Modular Outfit Packs (Power-Bike Riders, Street, Evening, Trench)
// ---------------------------------------------------------------------------
export const MODULAR_OUTFIT_PACKS: readonly ModularOutfitPack[] = [
  {
    id: 'pack_superbike_m',
    label: 'Superbike Racer',
    subtitle: 'AGV helmet, red moto jacket, rider boots',
    gender: 'm',
    config: { topId: 'top_m_tee_charcoal', outerwearId: 'out_m_moto_red', bottomId: 'bot_m_jeans_charcoal', footwearId: 'shoe_cc_boots_black', hatId: 'hat_moto_agv', glassesId: 'none', bagId: 'bag_adv_black', maskId: 'none', watchId: 'watch_steel' },
  },
  {
    id: 'pack_gp_blue_m',
    label: 'GP Track Rider',
    subtitle: 'GP blue helmet, racing jacket, dark denim',
    gender: 'm',
    config: { topId: 'top_m_tee_white', outerwearId: 'out_m_moto_blue', bottomId: 'bot_m_jeans_indigo', footwearId: 'shoe_cc_boots_black', hatId: 'hat_moto_gp_blue', glassesId: 'none', bagId: 'bag_canvas_black', maskId: 'none', watchId: 'watch_steel' },
  },
  {
    id: 'pack_stealth_biker_m',
    label: 'Midnight Biker',
    subtitle: 'Carbon helmet, rider jacket, black pack',
    gender: 'm',
    config: { topId: 'top_m_hoodie_dark', outerwearId: 'out_m_moto_stealth', bottomId: 'bot_m_jeans_charcoal', footwearId: 'shoe_cc_boots_black', hatId: 'hat_moto_stealth', glassesId: 'none', bagId: 'bag_adv_black', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_clean_male',
    label: 'Urban Street',
    subtitle: 'White tee, indigo jeans, sneakers',
    gender: 'm',
    config: { topId: 'top_m_tee_white', outerwearId: 'none', bottomId: 'bot_m_jeans_indigo', footwearId: 'shoe_cc_obsidian', hatId: 'none', glassesId: 'gls_khronos', bagId: 'none', maskId: 'none', watchId: 'watch_steel' },
  },
  {
    id: 'pack_trench_male',
    label: 'Executive Noir',
    subtitle: 'Charcoal coat, crisp shirt, fedora',
    gender: 'm',
    config: { topId: 'top_m_shirt_white', outerwearId: 'out_m_trench_charcoal', bottomId: 'bot_m_jeans_charcoal', footwearId: 'shoe_cc_boots_black', hatId: 'hat_fedora_charcoal', glassesId: 'gls_khronos', bagId: 'none', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_timber_male',
    label: 'Autumn Street',
    subtitle: 'Camel jacket, sand chinos, Timberlands',
    gender: 'm',
    config: { topId: 'top_m_tee_charcoal', outerwearId: 'out_m_jacket_camel', bottomId: 'bot_m_jeans_sand', footwearId: 'shoe_cc_boots_timber', hatId: 'none', glassesId: 'gls_aviator_gold', bagId: 'bag_adv_olive', maskId: 'mask_panther_chain', watchId: 'watch_gold' },
  },
  {
    id: 'pack_summer_male',
    label: 'Coastline Casual',
    subtitle: 'Emerald tee, khaki shorts, low shoes',
    gender: 'm',
    config: { topId: 'top_m_tee_green', outerwearId: 'none', bottomId: 'bot_m_shorts_khaki', footwearId: 'shoe_cc_white', hatId: 'none', glassesId: 'gls_wayfarer', bagId: 'none', maskId: 'mask_studio_cans', watchId: 'watch_steel' },
  },
  {
    id: 'pack_rose_racer_f',
    label: 'Rose Track Queen',
    subtitle: 'Rose helmet, moto jacket, light denim',
    gender: 'f',
    config: { topId: 'top_f_tee_white', outerwearId: 'out_f_moto_rose', bottomId: 'bot_f_jeans_light', footwearId: 'shoe_cc_boots_black', hatId: 'hat_moto_rose', glassesId: 'none', bagId: 'bag_canvas_wine', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_chic_female',
    label: 'City Chic Skirt',
    subtitle: 'White tee, black skirt, ankle boots',
    gender: 'f',
    config: { topId: 'top_f_tee_white', outerwearId: 'none', bottomId: 'bot_skirt_charcoal', footwearId: 'shoe_cc_boots_black', hatId: 'none', glassesId: 'gls_oversized', bagId: 'bag_satchel', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_wine_dress',
    label: 'Evening Velvet',
    subtitle: 'Wine dress, claw chain, dark boots',
    gender: 'f',
    config: { topId: 'top_dress_burgundy', outerwearId: 'none', bottomId: 'none', footwearId: 'shoe_cc_boots_black', hatId: 'none', glassesId: 'gls_square', bagId: 'none', maskId: 'mask_panther_chain', watchId: 'watch_gold' },
  },
  {
    id: 'pack_beige_coat_f',
    label: 'Parisian Trench',
    subtitle: 'Beige trench, rose skirt, sun hat',
    gender: 'f',
    config: { topId: 'top_f_shirt_ivory', outerwearId: 'out_f_trench_beige', bottomId: 'bot_skirt_rose', footwearId: 'shoe_cc_boots_brown', hatId: 'hat_wide_brim', glassesId: 'gls_vintage_gold', bagId: 'bag_satchel', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_pearl_moto_f',
    label: 'Pearl Superbike',
    subtitle: 'Pearl helmet, wine moto blazer, boots',
    gender: 'f',
    config: { topId: 'top_f_tee_white', outerwearId: 'out_f_moto_wine', bottomId: 'bot_f_jeans_charcoal', footwearId: 'shoe_cc_boots_burgundy', hatId: 'hat_moto_pearl', glassesId: 'none', bagId: 'bag_canvas_wine', maskId: 'none', watchId: 'watch_gold' },
  },
  {
    id: 'pack_sun_female',
    label: 'Summer Cruise',
    subtitle: 'Blush tee, ivory skirt, straw hat',
    gender: 'f',
    config: { topId: 'top_f_tee_rose', outerwearId: 'none', bottomId: 'bot_skirt_cream', footwearId: 'shoe_cc_white', hatId: 'hat_straw_cruiser', glassesId: 'gls_aviator_gold', bagId: 'bag_satchel', maskId: 'mask_pearl_phones', watchId: 'watch_gold' },
  },
  {
    id: 'pack_minimal_bare',
    label: 'Base Layer',
    subtitle: 'Remove outer clothing',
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
    topId: sex === 'female' ? 'top_f_tee_white' : 'top_m_tee_white',
    outerwearId: 'none',
    bottomId: sex === 'female' ? 'bot_skirt_charcoal' : 'bot_m_jeans_indigo',
    footwearId: sex === 'female' ? 'shoe_cc_boots_black' : 'shoe_cc_obsidian',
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
    next.topId = sex === 'female' ? 'top_f_tee_white' : 'top_m_tee_white';
  }
  // Ensure stale legacy IDs swap cleanly
  if (next.topId !== 'none' && !MODULAR_TOPS.some((t) => t.id === next.topId)) {
    next.topId = sex === 'female' ? 'top_f_tee_white' : 'top_m_tee_white';
  }
  const outerValid = MODULAR_OUTERWEAR.some((o) => o.id === next.outerwearId && isAllowedForSex(o.gender, sex));
  if (next.outerwearId !== 'none' && !outerValid) {
    next.outerwearId = 'none';
  }
  const botValid = MODULAR_BOTTOMS.some((b) => b.id === next.bottomId && isAllowedForSex(b.gender, sex));
  if (next.bottomId !== 'none' && !botValid) {
    next.bottomId = sex === 'female' ? 'bot_skirt_charcoal' : 'bot_m_jeans_indigo';
  }
  const shoeValid = MODULAR_SHOES.some((s) => s.id === next.footwearId && isAllowedForSex(s.gender, sex));
  if (next.footwearId !== 'none' && !shoeValid) {
    next.footwearId = sex === 'female' ? 'shoe_cc_boots_black' : 'shoe_cc_obsidian';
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

type ModularConfigListener = (cfg: ModularCharacterConfig) => void;
const modularConfigListeners = new Set<ModularConfigListener>();

export function subscribeModularConfig(listener: ModularConfigListener): () => void {
  modularConfigListeners.add(listener);
  return () => {
    modularConfigListeners.delete(listener);
  };
}

export function saveModularConfig(cfg: ModularCharacterConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MODULAR_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
  modularConfigListeners.forEach((fn) => {
    try {
      fn(cfg);
    } catch {
      // keep other subscribers healthy
    }
  });
}
