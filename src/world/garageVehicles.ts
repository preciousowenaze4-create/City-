import type {
  EngineSoundProfile,
  VehicleAudioClips,
  VehicleCapabilities,
  VehiclePhysicsProfile,
} from './vehicleCapabilities';

export type VehicleOrigin = 'EUROPE' | 'JAPAN' | 'USA';
export type VehicleBodyType = 'SEDAN' | 'SPORT' | 'OFFROAD';
export type TyreCompound = 'OFFROAD' | 'TOURING' | 'SPORT' | 'SEMI-SLICK';

export type EngineSwapId =
  | 'stock'
  | 'i4_20_turbo'
  | 'i6_25_twincam'
  | 'v6_30_twinturbo'
  | 'v6_38_supercharged'
  | 'v8_50_hemi'
  | 'v8_40_biturbo'
  | 'v10_50_racing'
  | 'v10_52_exotic'
  | 'v12_60_twinturbo';

export type OtherTuningItemId =
  | 'turbo_1'
  | 'turbo_2'
  | 'turbo_3'
  | 'tyre_offroad'
  | 'tyre_touring'
  | 'tyre_sport'
  | 'tyre_semislick'
  | 'exhaust_1'
  | 'exhaust_2'
  | 'exhaust_burble'
  | 'exhaust_shot'
  | 'ecu_1'
  | 'brake_1'
  | 'brake_2'
  | 'intercooler_1'
  | 'gearbox_1';

export type EngineLayoutShape =
  | 'I4'
  | 'I6'
  | 'V6'
  | 'V8'
  | 'V10'
  | 'V12'
  | 'EV_DUAL'
  | 'EV_TRI'
  | 'EV_QUAD';

export interface EngineSwapItem {
  id: Exclude<EngineSwapId, 'stock'>;
  titleTop: string;
  titleBottom: string;
  artKey: string;
  priceNaira: 0;
  baseHp: number;
  baseNm: number;
  redlineRpm: number;
  aspiration: string;
  soundProfile: EngineSoundProfile;
  exhaustDesc: string;
  flameTier: 1 | 2 | 3;
  layout: EngineLayoutShape;
  coverHex: string;
  accentHex: string;
}

export interface OtherTuningItem {
  id: OtherTuningItemId;
  category: 'turbo' | 'tyre' | 'exhaust' | 'ecu' | 'brake' | 'intercooler' | 'gearbox';
  titleTop: string;
  titleBottom: string;
  artKey: string;
  priceNaira: 0;
  patch: Partial<VehicleUpgradeConfig>;
  summaryLine: string;
}

export const ENGINE_SWAP_CATALOG: readonly EngineSwapItem[] = [
  {
    id: 'i4_20_turbo',
    titleTop: 'I4 2.0L',
    titleBottom: 'TURBO',
    artKey: 'i4_20_turbo',
    priceNaira: 0,
    baseHp: 350,
    baseNm: 450,
    redlineRpm: 7600,
    aspiration: 'TURBO I4',
    soundProfile: 'turbo_i4_sport',
    exhaustDesc: 'CRISP TURBO BARK / SHARP SHIFT POPS',
    flameTier: 1,
    layout: 'I4',
    coverHex: '#b91c1c',
    accentHex: '#f8fafc',
  },
  {
    id: 'i6_25_twincam',
    titleTop: 'I6 2.5L',
    titleBottom: 'TWIN-CAM',
    artKey: 'i6_25_twincam',
    priceNaira: 0,
    baseHp: 460,
    baseNm: 560,
    redlineRpm: 7500,
    aspiration: 'TWIN-CAM I6',
    soundProfile: 'bmw_m2_cs_s58_i6',
    exhaustDesc: 'METALLIC I6 HOWL / CRISP OVERRUN CRACKLE',
    flameTier: 1,
    layout: 'I6',
    coverHex: '#1d4ed8',
    accentHex: '#38bdf8',
  },
  {
    id: 'v6_30_twinturbo',
    titleTop: 'V6 3.0L',
    titleBottom: 'TWIN-TURBO',
    artKey: 'v6_30_twinturbo',
    priceNaira: 0,
    baseHp: 580,
    baseNm: 710,
    redlineRpm: 7400,
    aspiration: 'TWIN-TURBO V6',
    soundProfile: 'modern_gt_v6',
    exhaustDesc: 'VALVED V6 GROWL / TWIN FLAME POP',
    flameTier: 2,
    layout: 'V6',
    coverHex: '#991b1b',
    accentHex: '#ef4444',
  },
  {
    id: 'v6_38_supercharged',
    titleTop: 'V6 3.8L',
    titleBottom: 'SUPERCHARGED',
    artKey: 'v6_38_supercharged',
    priceNaira: 0,
    baseHp: 645,
    baseNm: 790,
    redlineRpm: 7300,
    aspiration: 'SUPERCHARGED V6',
    soundProfile: 'modern_gt_v6',
    exhaustDesc: 'BLOWER WHINE & THROATY EXHAUST BARK',
    flameTier: 2,
    layout: 'V6',
    coverHex: '#64748b',
    accentHex: '#cbd5e1',
  },
  {
    id: 'v8_50_hemi',
    titleTop: 'V8 5.0L',
    titleBottom: 'HEMI',
    artKey: 'v8_50_hemi',
    priceNaira: 0,
    baseHp: 715,
    baseNm: 890,
    redlineRpm: 6900,
    aspiration: 'NA / HEMI V8',
    soundProfile: 'american_v8_muscle',
    exhaustDesc: 'THUNDEROUS MUSCLE RUMBLE / SHOTGUN POPS',
    flameTier: 2,
    layout: 'V8',
    coverHex: '#c2410c',
    accentHex: '#fb923c',
  },
  {
    id: 'v8_40_biturbo',
    titleTop: 'V8 4.0L',
    titleBottom: 'BITURBO',
    artKey: 'v8_40_biturbo',
    priceNaira: 0,
    baseHp: 850,
    baseNm: 1050,
    redlineRpm: 7400,
    aspiration: 'TWIN-TURBO V8',
    soundProfile: 'american_v8_muscle',
    exhaustDesc: 'DEEP V8 ROAR / LARGE FLAME BURST',
    flameTier: 3,
    layout: 'V8',
    coverHex: '#334155',
    accentHex: '#f97316',
  },
  {
    id: 'v10_50_racing',
    titleTop: 'V10 5.0L',
    titleBottom: 'RACING',
    artKey: 'v10_50_racing',
    priceNaira: 0,
    baseHp: 930,
    baseNm: 980,
    redlineRpm: 8800,
    aspiration: 'RACING V10',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'F1 V10 SCREAM / TITANIUM FLAME TORCH',
    flameTier: 3,
    layout: 'V10',
    coverHex: '#475569',
    accentHex: '#38bdf8',
  },
  {
    id: 'v10_52_exotic',
    titleTop: 'V10 5.2L',
    titleBottom: 'EXOTIC',
    artKey: 'v10_52_exotic',
    priceNaira: 0,
    baseHp: 1040,
    baseNm: 1120,
    redlineRpm: 8900,
    aspiration: 'EXOTIC V10',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'HIGH-PITCH EXOTIC ROAR / MULTI-CRACK FLAME',
    flameTier: 3,
    layout: 'V10',
    coverHex: '#a16207',
    accentHex: '#facc15',
  },
  {
    id: 'v12_60_twinturbo',
    titleTop: 'V12 6.0L',
    titleBottom: 'TWIN-TURBO',
    artKey: 'v12_60_twinturbo',
    priceNaira: 0,
    baseHp: 1220,
    baseNm: 1380,
    redlineRpm: 8600,
    aspiration: 'TWIN-TURBO V12',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'HYPER V12 SYMPHONY / AFTERBURNER FLAMES',
    flameTier: 3,
    layout: 'V12',
    coverHex: '#b45309',
    accentHex: '#fde047',
  },
] as const;

type EngineOverridePatch = Partial<Omit<EngineSwapItem, 'id' | 'priceNaira'>>;

const BMW_M_ENGINE_OVERRIDES: Record<EngineSwapItem['id'], EngineOverridePatch> = {
  i4_20_turbo: {
    titleTop: 'B48 2.0L',
    titleBottom: 'TWIN-SCROLL',
    aspiration: 'TURBO I4',
    soundProfile: 'turbo_i4_sport',
    exhaustDesc: 'CRISP BMW B48 BARK / SHARP SHIFT POPS',
    layout: 'I4',
    coverHex: '#1e293b',
    accentHex: '#38bdf8',
  },
  i6_25_twincam: {
    titleTop: 'S58 3.0L',
    titleBottom: 'M TWIN-POWER',
    aspiration: 'BI-TURBO I6',
    soundProfile: 'bmw_m2_cs_s58_i6',
    exhaustDesc: 'AUTHENTIC S58 I6 HOWL / M OVERRUN CRACKLE',
    layout: 'I6',
    coverHex: '#0f172a',
    accentHex: '#0ea5e9',
  },
  v6_30_twinturbo: {
    titleTop: 'S58 3.0L',
    titleBottom: 'FORGED STG-2',
    aspiration: 'FORGED TT I6',
    soundProfile: 'bmw_m2_cs_s58_i6',
    exhaustDesc: 'HIGH-BOOST S58 I6 / AGGRESSIVE M BURBLE',
    layout: 'I6',
    coverHex: '#1e3a8a',
    accentHex: '#ef4444',
  },
  v6_38_supercharged: {
    titleTop: 'S54 3.2L',
    titleBottom: 'CSL CARBON I6',
    aspiration: 'NA ITB I6',
    soundProfile: 'bmw_m2_cs_s58_i6',
    exhaustDesc: 'RAW CSL METALLIC RASP / CARBON AIRBOX',
    layout: 'I6',
    coverHex: '#334155',
    accentHex: '#60a5fa',
  },
  v8_50_hemi: {
    titleTop: 'S65 4.0L',
    titleBottom: 'E92 M3 V8',
    aspiration: 'NA 8-ITB V8',
    soundProfile: 'american_v8_muscle',
    exhaustDesc: 'HIGH-REV M3 V8 ROAR / TITANIUM BARK',
    layout: 'V8',
    coverHex: '#1e293b',
    accentHex: '#ef4444',
  },
  v8_40_biturbo: {
    titleTop: 'S63 4.4L',
    titleBottom: 'M5 BITURBO V8',
    aspiration: 'HOT-V TT V8',
    soundProfile: 'american_v8_muscle',
    exhaustDesc: 'THUNDEROUS S63 V8 / BIG FLAME BURSTS',
    layout: 'V8',
    coverHex: '#1e293b',
    accentHex: '#3b82f6',
  },
  v10_50_racing: {
    titleTop: 'S85 5.0L',
    titleBottom: 'M5 F1 V10',
    aspiration: 'NA 10-ITB V10',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'ICONIC BMW F1 V10 SCREAM / 8800 RPM',
    layout: 'V10',
    coverHex: '#334155',
    accentHex: '#38bdf8',
  },
  v10_52_exotic: {
    titleTop: 'S68 4.4L',
    titleBottom: 'HYBRID V8 TT',
    aspiration: 'HYBRID TT V8',
    soundProfile: 'american_v8_muscle',
    exhaustDesc: 'BRUTAL S68 V8 TORQUE / MULTI-CRACK FLAMES',
    layout: 'V8',
    coverHex: '#0f172a',
    accentHex: '#f59e0b',
  },
  v12_60_twinturbo: {
    titleTop: 'S70/2 6.1L',
    titleBottom: 'MCLAREN V12',
    aspiration: 'RACE V12',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'GOLD-LINED V12 SYMPHONY / AFTERBURNER',
    layout: 'V12',
    coverHex: '#a16207',
    accentHex: '#fde047',
  },
};

const HONDA_ENGINE_OVERRIDES: Record<EngineSwapItem['id'], EngineOverridePatch> = {
  i4_20_turbo: {
    titleTop: 'K20A 2.0L',
    titleBottom: 'MUGEN i-VTEC',
    aspiration: 'NA i-VTEC I4',
    soundProfile: 'honda_k20a_i4',
    exhaustDesc: 'PURE 8800 RPM VTEC CROSSOVER SCREAM',
    layout: 'I4',
    coverHex: '#dc2626',
    accentHex: '#f8fafc',
  },
  i6_25_twincam: {
    titleTop: 'K20C1 2.0L',
    titleBottom: 'FL5 TURBO I4',
    aspiration: 'TURBO I4',
    soundProfile: 'turbo_i4_sport',
    exhaustDesc: 'TYPE R FL5 TURBO SPOOL & POP BARK',
    layout: 'I4',
    coverHex: '#b91c1c',
    accentHex: '#e2e8f0',
  },
  v6_30_twinturbo: {
    titleTop: 'K24A 2.4L',
    titleBottom: 'SPOON STROKER',
    aspiration: 'BUILT NA I4',
    soundProfile: 'honda_k20a_i4',
    exhaustDesc: 'HIGH-COMP K24 VTEC RASP / SHARP CRACKLE',
    layout: 'I4',
    coverHex: '#eab308',
    accentHex: '#2563eb',
  },
  v6_38_supercharged: {
    titleTop: 'J35Z 3.5L',
    titleBottom: 'VTEC V6 SC',
    aspiration: 'BLOWN V6',
    soundProfile: 'modern_gt_v6',
    exhaustDesc: 'SUPERCHARGED HONDA V6 WHINE & GROWL',
    layout: 'V6',
    coverHex: '#7f1d1d',
    accentHex: '#cbd5e1',
  },
  v8_50_hemi: {
    titleTop: 'J35Y 3.5L',
    titleBottom: 'TWIN-TURBO V6',
    aspiration: 'TT VTEC V6',
    soundProfile: 'modern_gt_v6',
    exhaustDesc: 'TWIN-TURBO J-SERIES ROAR / SHOTGUN POPS',
    layout: 'V6',
    coverHex: '#991b1b',
    accentHex: '#f97316',
  },
  v8_40_biturbo: {
    titleTop: 'JNC1 3.5L',
    titleBottom: 'NSX HYBRID V6',
    aspiration: 'HYBRID TT V6',
    soundProfile: 'modern_gt_v6',
    exhaustDesc: 'NSX TWIN-TURBO V6 HOWL / FLAME BURST',
    layout: 'V6',
    coverHex: '#dc2626',
    accentHex: '#facc15',
  },
  v10_50_racing: {
    titleTop: 'C32B 3.2L',
    titleBottom: 'NSX-R ITB V6',
    aspiration: 'NA 6-ITB V6',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'HIGH-REV NSX-R SYMPHONY / TITANIUM TORCH',
    layout: 'V6',
    coverHex: '#dc2626',
    accentHex: '#fef08a',
  },
  v10_52_exotic: {
    titleTop: 'K20 2.0L',
    titleBottom: 'BILLET DRAG I4',
    aspiration: 'BIG-TURBO I4',
    soundProfile: 'turbo_i4_sport',
    exhaustDesc: '1000HP BILLET K-SERIES SCREAMER PIPE',
    layout: 'I4',
    coverHex: '#334155',
    accentHex: '#ef4444',
  },
  v12_60_twinturbo: {
    titleTop: 'RA100 3.0L',
    titleBottom: 'HONDA F1 V10',
    aspiration: 'F1 RACE V10',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'LEGENDARY HONDA F1 V10 SCREAM',
    layout: 'V10',
    coverHex: '#f8fafc',
    accentHex: '#dc2626',
  },
};

const POLESTAR_EV_ENGINE_OVERRIDES: Record<EngineSwapItem['id'], EngineOverridePatch> = {
  i4_20_turbo: {
    titleTop: 'PM-SYNC',
    titleBottom: 'SINGLE 300kW',
    aspiration: 'ELECTRIC RWD',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'SILENT TORQUE / CRISP INVERTER WHINE',
    layout: 'EV_DUAL',
    coverHex: '#1e293b',
    accentHex: '#38bdf8',
    flameTier: 1,
  },
  i6_25_twincam: {
    titleTop: 'DUAL-MOTOR',
    titleBottom: 'PERF AWD',
    aspiration: 'DUAL-MOTOR EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'INSTANT AWD TORQUE / 400kW EV HUM',
    layout: 'EV_DUAL',
    coverHex: '#0f172a',
    accentHex: '#eab308',
    flameTier: 1,
  },
  v6_30_twinturbo: {
    titleTop: '800V SiC',
    titleBottom: 'INVERTER DUO',
    aspiration: '800V DUAL EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'HIGH-VOLTAGE SiC PULSE / ZERO LAG',
    layout: 'EV_DUAL',
    coverHex: '#1e293b',
    accentHex: '#f97316',
    flameTier: 1,
  },
  v6_38_supercharged: {
    titleTop: 'CARBON-ROTOR',
    titleBottom: 'TRACK DUAL',
    aspiration: 'TRACK EV AWD',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'SLEEVE-ROTOR HIGH-RPM EV WHINE',
    layout: 'EV_DUAL',
    coverHex: '#334155',
    accentHex: '#facc15',
    flameTier: 1,
  },
  v8_50_hemi: {
    titleTop: 'TRI-MOTOR',
    titleBottom: 'TORQUE VECTOR',
    aspiration: 'TRI-MOTOR EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: '3-MOTOR HARMONIC WHINE / HARD LAUNCH',
    layout: 'EV_TRI',
    coverHex: '#0f172a',
    accentHex: '#f59e0b',
    flameTier: 1,
  },
  v8_40_biturbo: {
    titleTop: 'TRI-MOTOR',
    titleBottom: '800V HYPER',
    aspiration: 'HYPER TRI EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'DUAL-REAR VECTORING / RELENTLESS PULL',
    layout: 'EV_TRI',
    coverHex: '#18181b',
    accentHex: '#fb923c',
    flameTier: 1,
  },
  v10_50_racing: {
    titleTop: 'QUAD-MOTOR',
    titleBottom: 'APEX EV',
    aspiration: 'QUAD-MOTOR EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: '4-WHEEL INDEPENDENT TORQUE WHINE',
    layout: 'EV_QUAD',
    coverHex: '#0f172a',
    accentHex: '#facc15',
    flameTier: 1,
  },
  v10_52_exotic: {
    titleTop: 'QUAD-MOTOR',
    titleBottom: 'TIME ATTACK',
    aspiration: '1000kW EV AWD',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'TIME-ATTACK ELECTRIC DRIVE WHINE',
    layout: 'EV_QUAD',
    coverHex: '#1e293b',
    accentHex: '#38bdf8',
    flameTier: 1,
  },
  v12_60_twinturbo: {
    titleTop: 'POLESTAR R',
    titleBottom: '1.3MW QUAD',
    aspiration: 'HYPER QUAD EV',
    soundProfile: 'polestar_4_ev',
    exhaustDesc: 'FLAGSHIP 1.3MW QUAD-MOTOR ELECTRIC ROAR',
    layout: 'EV_QUAD',
    coverHex: '#090d16',
    accentHex: '#fde047',
    flameTier: 1,
  },
};

const DODGE_DEMON_ENGINE_OVERRIDES: Record<EngineSwapItem['id'], EngineOverridePatch> = {
  i4_20_turbo: {
    titleTop: '5.7L HEMI',
    titleBottom: 'R/T CLASSIC V8',
    aspiration: 'NA 5.7L V8',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'DEEP 5.7L HEMI RUMBLE / CRISP POPS',
    layout: 'V8',
    coverHex: '#7f1d1d',
    accentHex: '#ef4444',
  },
  i6_25_twincam: {
    titleTop: '6.4L 392',
    titleBottom: 'SCAT PACK V8',
    aspiration: 'NA 6.4L HEMI',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'RAW 392 APACHE V8 ROAR / OVERRUN BARK',
    layout: 'V8',
    coverHex: '#991b1b',
    accentHex: '#fb923c',
  },
  v6_30_twinturbo: {
    titleTop: '6.2L HELLCAT',
    titleBottom: '2.4L BLOWER',
    aspiration: 'SUPERCHARGED V8',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'HELLCAT V8 ROAR / SUPERCHARGER WHINE',
    layout: 'V8',
    coverHex: '#b91c1c',
    accentHex: '#f8fafc',
  },
  v6_38_supercharged: {
    titleTop: '6.2L REDEYE',
    titleBottom: '2.7L BLOWER',
    aspiration: 'HIGH-OUTPUT SC V8',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: '797HP REDEYE THUNDER / DEEP POPS',
    layout: 'V8',
    coverHex: '#dc2626',
    accentHex: '#fde047',
  },
  v8_50_hemi: {
    titleTop: '6.2L DEMON',
    titleBottom: '840HP CRATE',
    aspiration: 'SUPERCHARGED 6.2L',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'AUTHENTIC DEMON 840 BARK / SHOTGUN POPS',
    layout: 'V8',
    coverHex: '#7f1d1d',
    accentHex: '#f97316',
  },
  v8_40_biturbo: {
    titleTop: '6.2L DEMON',
    titleBottom: '170 E85 1025HP',
    aspiration: '3.0L BLOWER V8',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'BRUTAL 1025HP E85 HEMI / FLAME BURST',
    layout: 'V8',
    coverHex: '#1e1b4b',
    accentHex: '#ef4444',
  },
  v10_50_racing: {
    titleTop: '7.0L 426',
    titleBottom: 'HELLEPHANT',
    aspiration: 'SC 426 HEMI V8',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: '1000HP MOPAR CRATE HEMI / TORCH FLAMES',
    layout: 'V8',
    coverHex: '#18181b',
    accentHex: '#f59e0b',
  },
  v10_52_exotic: {
    titleTop: '8.4L VIPER',
    titleBottom: 'SRT-10 V10',
    aspiration: 'NA 8.4L V10',
    soundProfile: 'exotic_v10_supercar',
    exhaustDesc: 'VIPER V10 HOWL / MULTI-CRACK FLAMES',
    layout: 'V10',
    coverHex: '#7c2d12',
    accentHex: '#facc15',
  },
  v12_60_twinturbo: {
    titleTop: '6.2L DRAG',
    titleBottom: 'TWIN-TURBO V8',
    aspiration: 'BILLET TT HEMI',
    soundProfile: 'dodge_demon_hemi_v8',
    exhaustDesc: 'PRO-MOD TWIN-TURBO HEMI / AFTERBURNER',
    layout: 'V8',
    coverHex: '#991b1b',
    accentHex: '#fde047',
  },
};

export function getEngineUpgradeCatalogForVehicle(
  car: GarageVehicleSpec,
): EngineSwapItem[] {
  const key = `${car.brand ?? ''} ${car.name ?? ''} ${car.modelUrl ?? ''}`.toLowerCase();
  const isEv = Boolean(
    car.physics?.isElectric ||
      car.physics?.engineProfile === 'polestar_4_ev' ||
      /polestar|tesla|taycan|rimac|lucid|rivian|ev6|ioniq|etron|e-tron/.test(key),
  );
  if (isEv) {
    return ENGINE_SWAP_CATALOG.map((item) => ({
      ...item,
      ...POLESTAR_EV_ENGINE_OVERRIDES[item.id],
    }));
  }
  if (/dodge|challenger|charger|hellcat|demon|redeye|scat|hemi/.test(key)) {
    return ENGINE_SWAP_CATALOG.map((item) => ({
      ...item,
      ...DODGE_DEMON_ENGINE_OVERRIDES[item.id],
    }));
  }
  if (/bmw|m2|m3|m4|m5|m8/.test(key)) {
    return ENGINE_SWAP_CATALOG.map((item) => ({
      ...item,
      ...BMW_M_ENGINE_OVERRIDES[item.id],
    }));
  }
  if (/honda|acura|civic|type\s*r|s2000|nsx|integra/.test(key)) {
    return ENGINE_SWAP_CATALOG.map((item) => ({
      ...item,
      ...HONDA_ENGINE_OVERRIDES[item.id],
    }));
  }
  return ENGINE_SWAP_CATALOG.map((item) => ({ ...item }));
}

export function getEngineUpgradeItemForVehicle(
  car: GarageVehicleSpec,
  engineId: EngineSwapId | undefined | null,
): EngineSwapItem | null {
  if (!engineId || engineId === 'stock') return null;
  const catalog = getEngineUpgradeCatalogForVehicle(car);
  return catalog.find((e) => e.id === engineId) ?? null;
}

const ENGINE_AGGRESSION_MAP: Record<EngineSwapId, number> = {
  stock: 0,
  i4_20_turbo: 1,
  i6_25_twincam: 2,
  v6_30_twinturbo: 3,
  v6_38_supercharged: 4,
  v8_50_hemi: 5,
  v8_40_biturbo: 6,
  v10_50_racing: 7,
  v10_52_exotic: 8,
  v12_60_twinturbo: 9,
};

export function getEngineAggressionTier(engineId: EngineSwapId | undefined | null): number {
  if (!engineId) return 0;
  return ENGINE_AGGRESSION_MAP[engineId] ?? 0;
}

export const OTHER_UPGRADE_CATALOG: readonly OtherTuningItem[] = [
  {
    id: 'turbo_1',
    category: 'turbo',
    titleTop: 'TURBO',
    titleBottom: '',
    artKey: 'turbo_1',
    priceNaira: 0,
    patch: { turboTier: 1 },
    summaryLine: '+110 HP · SINGLE TURBO SPOOL & BOV',
  },
  {
    id: 'turbo_2',
    category: 'turbo',
    titleTop: 'TWIN TURBO',
    titleBottom: '',
    artKey: 'turbo_2',
    priceNaira: 0,
    patch: { turboTier: 2 },
    summaryLine: '+215 HP · TWIN TURBO & DUAL BOV FLUTTER',
  },
  {
    id: 'turbo_3',
    category: 'turbo',
    titleTop: 'TRIPLE',
    titleBottom: 'TURBO',
    artKey: 'turbo_3',
    priceNaira: 0,
    patch: { turboTier: 3 },
    summaryLine: '+360 HP · TRIPLE TURBO & EXTREME BOOST',
  },
  {
    id: 'tyre_offroad',
    category: 'tyre',
    titleTop: 'OFFROAD',
    titleBottom: 'TYRE',
    artKey: 'tyre_offroad',
    priceNaira: 0,
    patch: { tyreCompound: 'OFFROAD' },
    summaryLine: 'ALL-TERRAIN TREAD (+28% GRASS/GRAVEL GRIP)',
  },
  {
    id: 'tyre_touring',
    category: 'tyre',
    titleTop: 'TOURING',
    titleBottom: 'TYRE',
    artKey: 'tyre_touring',
    priceNaira: 0,
    patch: { tyreCompound: 'TOURING' },
    summaryLine: 'STREET TOURING COMPOUND (BALANCED)',
  },
  {
    id: 'tyre_sport',
    category: 'tyre',
    titleTop: 'SPORT',
    titleBottom: 'TYRE',
    artKey: 'tyre_sport',
    priceNaira: 0,
    patch: { tyreCompound: 'SPORT' },
    summaryLine: 'HIGH-GRIP SPORT (DRAG COMPOUND)',
  },
  {
    id: 'exhaust_1',
    category: 'exhaust',
    titleTop: 'NEW',
    titleBottom: 'EXHAUST',
    artKey: 'exhaust_1',
    priceNaira: 0,
    patch: { exhaustTier: 1 },
    summaryLine: '+42 HP · DEEP VALVED EXHAUST & FLAME POPS',
  },
  {
    id: 'ecu_1',
    category: 'ecu',
    titleTop: 'ECU',
    titleBottom: 'TUNING',
    artKey: 'ecu_1',
    priceNaira: 0,
    patch: { ecuStage: 2, engineStage: 3 },
    summaryLine: '+165 HP · +400 RPM & STAGE 3 FLAME MAP',
  },
  {
    id: 'brake_1',
    category: 'brake',
    titleTop: 'BRAKE',
    titleBottom: '',
    artKey: 'brake_1',
    priceNaira: 0,
    patch: { brakeTier: 1, brakeForce: 2050 },
    summaryLine: 'VENTED SPORT ROTORS (2050 FORCE)',
  },
  {
    id: 'gearbox_1',
    category: 'gearbox',
    titleTop: 'FAST',
    titleBottom: 'GEARBOX',
    artKey: 'gearbox_1',
    priceNaira: 0,
    patch: { gearboxTier: 1, shiftTimeSec: 0.095 },
    summaryLine: '0.095S SEQUENTIAL RACING SHIFTS',
  },
  {
    id: 'intercooler_1',
    category: 'intercooler',
    titleTop: 'INTERCOOLER',
    titleBottom: '',
    artKey: 'intercooler_1',
    priceNaira: 0,
    patch: { intercoolerTier: 1 },
    summaryLine: '+68 HP · FRONT-MOUNT CHARGE COOLER',
  },
  {
    id: 'exhaust_burble',
    category: 'exhaust',
    titleTop: 'EXHAUST',
    titleBottom: 'BURBLE',
    artKey: 'exhaust_burble',
    priceNaira: 0,
    patch: { exhaustBurble: true, exhaustTier: 1 },
    summaryLine: '+18 HP · AGGRESSIVE OVERRUN BURBLE & CRACKLE',
  },
  {
    id: 'exhaust_shot',
    category: 'exhaust',
    titleTop: 'EXHAUST',
    titleBottom: 'SHOT',
    artKey: 'exhaust_shot',
    priceNaira: 0,
    patch: { exhaustShot: true, exhaustTier: 2 },
    summaryLine: '+30 HP · SHOTGUN BACKFIRE & LARGE FLAME BURST',
  },
  {
    id: 'tyre_semislick',
    category: 'tyre',
    titleTop: 'SEMI-SLICK',
    titleBottom: 'TYRE',
    artKey: 'tyre_semislick',
    priceNaira: 0,
    patch: { tyreCompound: 'SEMI-SLICK' },
    summaryLine: 'R-COMPOUND TRACK SLICK (+12% LAUNCH GRIP)',
  },
  {
    id: 'exhaust_2',
    category: 'exhaust',
    titleTop: 'RACE',
    titleBottom: 'EXHAUST',
    artKey: 'exhaust_2',
    priceNaira: 0,
    patch: { exhaustTier: 2 },
    summaryLine: '+85 HP · TITANIUM STRAIGHT-PIPE & BIG FLAMES',
  },
  {
    id: 'brake_2',
    category: 'brake',
    titleTop: 'BREMBO',
    titleBottom: '6-POT',
    artKey: 'brake_2',
    priceNaira: 0,
    patch: { brakeTier: 2, brakeForce: 2450 },
    summaryLine: 'BREMBO CARBON-CERAMIC 6-POT (2450 FORCE)',
  },
] as const;

export function getVehicleExhaustTipCount(
  car: GarageVehicleSpec,
  scannedExhaustCount?: number | null,
): number {
  if (car.physics.isElectric || car.physics.engineProfile === 'polestar_4_ev') {
    return 0;
  }
  if (typeof car.capabilities?.exhaustTipCount === 'number' && Number.isFinite(car.capabilities.exhaustTipCount)) {
    return Math.max(0, Math.round(car.capabilities.exhaustTipCount));
  }
  if (typeof scannedExhaustCount === 'number' && Number.isFinite(scannedExhaustCount) && scannedExhaustCount >= 0) {
    return Math.round(scannedExhaustCount);
  }
  return 2;
}

export function getExhaustLayoutLabel(tipCount: number): 'NONE' | 'SINGLE' | 'TWIN' | 'QUAD' {
  if (tipCount <= 0) return 'NONE';
  if (tipCount === 1) return 'SINGLE';
  if (tipCount === 2) return 'TWIN';
  return 'QUAD';
}

export function getOtherUpgradeCatalogForVehicle(
  car: GarageVehicleSpec,
  scannedExhaustCount?: number | null,
): OtherTuningItem[] {
  const tipCount = getVehicleExhaustTipCount(car, scannedExhaustCount);
  const key = `${car.brand ?? ''} ${car.name ?? ''} ${car.modelUrl ?? ''}`.toLowerCase();
  const isSuperchargedMuscle =
    car.physics.engineProfile === 'dodge_demon_hemi_v8' ||
    (/dodge|challenger|charger|hellcat|demon|redeye|trackhawk/.test(key) && !/viper/.test(key));

  const mapTurboItem = (item: OtherTuningItem): OtherTuningItem => {
    if (!isSuperchargedMuscle || item.category !== 'turbo') return item;
    if (item.id === 'turbo_1') {
      return {
        ...item,
        summaryLine: '+110 HP · 2.85" OVERDRIVE BLOWER PULLEY & STRONGER SC WHINE',
      };
    }
    if (item.id === 'turbo_2') {
      return {
        ...item,
        summaryLine: '+215 HP · HIGH-FLOW PORTED SNOUT & AGGRESSIVE SC SCREAM',
      };
    }
    if (item.id === 'turbo_3') {
      return {
        ...item,
        summaryLine: '+360 HP · BILLET RACE BLOWER & EXTREME SUPERCHARGER WHINE',
      };
    }
    return item;
  };

  if (tipCount <= 0) {
    return OTHER_UPGRADE_CATALOG.filter((item) => item.category !== 'exhaust').map(mapTurboItem);
  }
  const layout = getExhaustLayoutLabel(tipCount);
  return OTHER_UPGRADE_CATALOG.map((rawItem) => {
    const item = mapTurboItem(rawItem);
    if (item.category !== 'exhaust') return item;
    if (item.id === 'exhaust_1') {
      return {
        ...item,
        titleTop: `${layout} SPORT`,
        titleBottom: 'EXHAUST',
        summaryLine: `+42 HP · ${layout}-PIPE VALVED UPGRADE & POPS`,
      };
    }
    if (item.id === 'exhaust_2') {
      return {
        ...item,
        titleTop: `${layout} RACE`,
        titleBottom: 'EXHAUST',
        summaryLine: `+85 HP · ${layout}-PIPE TITANIUM & BIG FLAMES`,
      };
    }
    if (item.id === 'exhaust_burble') {
      return {
        ...item,
        titleTop: `${layout} PIPE`,
        titleBottom: 'BURBLE',
        summaryLine: `+18 HP · ${layout}-PIPE OVERRUN BURBLE & CRACKLE`,
      };
    }
    if (item.id === 'exhaust_shot') {
      return {
        ...item,
        titleTop: `${layout} PIPE`,
        titleBottom: 'SHOT',
        summaryLine: `+30 HP · ${layout}-PIPE BACKFIRE & FLAME BURST`,
      };
    }
    return item;
  });
}

export type VinylPlacementSide = 'side_both' | 'top' | 'front' | 'rear';
export type DecalFontFamily = 'Arial' | 'Impact' | 'Oswald' | 'Racing' | 'Monospace';

export interface VehicleVinylLayer {
  id: string;
  shapeId: string;
  side: VinylPlacementSide;
  x: number;
  y: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  rotationDeg: number;
  colorHex: string;
  opacity: number;
  locked?: boolean;
  text?: string;
  fontFamily?: DecalFontFamily;
  bold?: boolean;
  italic?: boolean;
  flipX?: boolean;
  flipY?: boolean;
}

export interface VehicleUpgradeConfig {
  engineId: EngineSwapId;
  turboTier: 0 | 1 | 2 | 3;
  exhaustTier: 0 | 1 | 2;
  exhaustBurble: boolean;
  exhaustShot: boolean;
  ecuStage: 0 | 1 | 2;
  brakeTier: 0 | 1 | 2;
  intercoolerTier: 0 | 1;
  gearboxTier: 0 | 1;
  engineStage: 0 | 1 | 2 | 3;
  engineHeightMm: number;
  gearCount: number;
  shiftTimeSec: number;
  finalDrive: number;
  gearRatios: number[];
  brakeForce: number;
  suspensionTravelFront: number;
  suspensionTravelRear: number;
  suspensionStiffnessFront: number;
  suspensionStiffnessRear: number;
  camberFront: number;
  camberRear: number;
  offsetFront: number;
  offsetRear: number;
  steeringMaxAngle: number;
  showSuspensionStruts: boolean;
  cogLongitudinal: number;
  cogHeight: number;
  tyreCompound: TyreCompound;
  exteriorFinish: string;
  exteriorPaintHex: string;
  windowPaintHex: string;
  wheelStyleId: string;
  wheelSizeFront: number;
  wheelSizeRear: number;
  rimSizeFront: number;
  rimSizeRear: number;
  wheelWidthFront: number;
  wheelWidthRear: number;
  wheelPaintHex: string;
  caliperPaintHex: string;
  tireText: string;
  tireTextFont: DecalFontFamily;
  tireTextBold: boolean;
  tireTextItalic: boolean;
  tireTextColorHex: string;
  tireTextSize: number;
  vinyls: VehicleVinylLayer[];
}

// 2026 BMW M2 CS (G87) ZF 8HP 8-speed M Steptronic factory gear ratios & final drive
export const DEFAULT_GEAR_RATIOS: readonly number[] = [5.00, 3.20, 2.14, 1.72, 1.31, 1.00, 0.82, 0.64];
export const DEFAULT_FINAL_DRIVE = 3.15;
const LEGACY_DEFAULT_GEAR_RATIOS: readonly number[] = [5.35, 3.24, 2.25, 1.64, 1.21, 1.00, 0.87, 0.72];
const LEGACY_DEFAULT_FINAL_DRIVE = 3.27;
const REMOVED_GARAGE_CAR_IDS = new Set([
  'corsa_vela_1992',
  'ocean_drive_convertible_1957',
  'polestar_4_2026',
]);
export const DEFAULT_TRAVEL_M = 0.22;
export const DEFAULT_STIFFNESS = 40000;
export const DEFAULT_STEER_DEG = 33;

export interface GarageVehicleSpec {
  id: string;
  name: string;
  brand: string;
  modelUrl: string;
  priceCash: number;
  priceCoins: number;
  horsepower: number;
  weightKg: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  origin?: VehicleOrigin;
  bodyType?: VehicleBodyType;
  vehicleClass?: string;
  isNew?: boolean;
  isPremium?: boolean;
  torqueNm?: number;
  dragCoeff?: number;
  aspiration?: string;
  brakeForce?: number;
  shiftTimeSec?: number;
  tyreType?: TyreCompound;
  mileageKm?: number;
  physics: VehiclePhysicsProfile;
  capabilities: Partial<VehicleCapabilities>;
  thumbnailUrl?: string;
  isCustomLink?: boolean;
}

export interface EngineSoundPackMeta {
  id: EngineSoundProfile;
  label: string;
  shortDesc: string;
  idleRpm: number;
  redlineRpm: number;
  clips: VehicleAudioClips;
}

/**
 * Recorded vehicle audio provenance (Dodge V8, BMW M2 CS, Honda Civic Type R, etc.)
 * is documented in /public/audio/vehicles/CREDITS.md and /public/audio/vehicles/manifest.json.
 * The Dodge Challenger SRT Demon pack uses the user-provided real 2015 Dodge recording
 * (u_logan-2015-dodgemp3-452473-cut.mp3) exclusively — start, idle, RPM sweep, limiter, and pop —
 * with no extra supercharger overlay clip layered on top.
 */
export const DODGE_SUPERCHARGER_CLIP_URL = '/audio/vehicles/dodge_challenger_srt_demon/supercharger.wav';

function makeClipSet(
  folder: string,
  onLoopRpms: readonly number[],
  offLoopRpms: readonly number[],
  stemRpms: VehicleAudioClips['stemRpms'],
  superchargerUrl?: string,
): VehicleAudioClips {
  const base = `/audio/vehicles/${folder}`;
  return {
    start: `${base}/start.wav`,
    idle: `${base}/idle.wav`,
    onLow: `${base}/on_low.wav`,
    onHigh: `${base}/on_high.wav`,
    offLow: `${base}/off_low.wav`,
    offHigh: `${base}/off_high.wav`,
    limiter: `${base}/limiter.wav`,
    pop: `${base}/pop.wav`,
    ...(superchargerUrl ? { supercharger: superchargerUrl } : {}),
    onLoops: onLoopRpms.map((rpm) => ({
      rpm,
      url: `${base}/on_${rpm}.wav`,
    })),
    offLoops: offLoopRpms.map((rpm) => ({
      rpm,
      url: `${base}/off_${rpm}.wav`,
    })),
    stemRpms,
  };
}

export const ENGINE_SOUND_PACKS: Record<EngineSoundProfile, EngineSoundPackMeta> = {
  bmw_m2_cs_s58_i6: {
    id: 'bmw_m2_cs_s58_i6',
    label: 'BMW M2 CS (S58 Twin-Turbo I6)',
    shortDesc: 'Authentic 3.0L S58 Inline-6 Exhaust & Valvetronic',
    idleRpm: 780,
    redlineRpm: 7200,
    clips: makeClipSet(
      'bmw_m2_cs',
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6200],
      {
        idle: 780,
        onLow: 1600,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
    ),
  },
  honda_k20a_i4: {
    id: 'honda_k20a_i4',
    label: 'Honda Civic Type R (K20A i-VTEC I4)',
    shortDesc: 'High-Revving 2.0L K20A DOHC i-VTEC & Titanium Exhaust',
    idleRpm: 880,
    redlineRpm: 8600,
    clips: makeClipSet(
      'honda_civic_type_r',
      [1600, 2400, 3400, 4600, 5800, 7000, 8200],
      [1800, 2800, 4000, 5400, 6800],
      {
        idle: 880,
        onLow: 1600,
        onHigh: 5800,
        offLow: 1800,
        offHigh: 5400,
      },
    ),
  },
  polestar_4_ev: {
    id: 'polestar_4_ev',
    label: 'Polestar 4 (Dual Motor AWD EV)',
    shortDesc: 'Placeholder EV Motor Hum (Pending Real Audio)',
    idleRpm: 780,
    redlineRpm: 7200,
    clips: makeClipSet(
      'polestar_4',
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6200],
      {
        idle: 780,
        onLow: 1600,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
    ),
  },
  turbo_i4_sport: {
    id: 'turbo_i4_sport',
    label: '2.0T Sport I4 (Real Recorded)',
    shortDesc: 'High-Revving Real Recorded 4-Cylinder & Crisp Turbo Bark',
    idleRpm: 880,
    redlineRpm: 8200,
    clips: makeClipSet(
      'honda_civic_type_r',
      [1600, 2400, 3400, 4600, 5800, 7000, 8200],
      [1800, 2800, 4000, 5400, 6800],
      {
        idle: 880,
        onLow: 1600,
        onHigh: 5800,
        offLow: 1800,
        offHigh: 5400,
      },
    ),
  },
  dodge_demon_hemi_v8: {
    id: 'dodge_demon_hemi_v8',
    label: 'Dodge Challenger SRT Demon (Real 2015 Dodge Recording)',
    shortDesc: 'Pure Real 2015 Dodge V8 Cold-Start, Idle & Full RPM Sweep',
    idleRpm: 680,
    redlineRpm: 6500,
    clips: makeClipSet(
      'dodge_challenger_srt_demon',
      [1500, 2100, 2900, 3800, 4800, 5800, 6600],
      [1600, 2400, 3400, 4600, 5800],
      {
        idle: 680,
        onLow: 1500,
        onHigh: 5800,
        offLow: 1600,
        offHigh: 4600,
      },
    ),
  },
  american_v8_muscle: {
    id: 'american_v8_muscle',
    label: 'Performance V8 (Muscle Cross-Plane)',
    shortDesc: 'Balanced Aggressive Cross-Plane V8 Growl & Crisp Exhaust Bark',
    idleRpm: 680,
    redlineRpm: 6800,
    clips: makeClipSet(
      'dodge_challenger_srt_demon',
      [1500, 2100, 2900, 3800, 4800, 5800, 6600],
      [1600, 2400, 3400, 4600, 5800],
      {
        idle: 680,
        onLow: 1500,
        onHigh: 5800,
        offLow: 1600,
        offHigh: 4600,
      },
    ),
  },
  exotic_v10_supercar: {
    id: 'exotic_v10_supercar',
    label: 'Exotic V10 / V12 (Real Recorded)',
    shortDesc: 'High-Output Real Recorded Exotic Voice & Exhaust Scream',
    idleRpm: 780,
    redlineRpm: 8600,
    clips: makeClipSet(
      'bmw_m2_cs',
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6200],
      {
        idle: 780,
        onLow: 1600,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
    ),
  },
  modern_gt_v6: {
    id: 'modern_gt_v6',
    label: 'Twin-Turbo GT (Real Recorded)',
    shortDesc: 'Real Recorded Twin-Turbo Coupe & Valved Sports Exhaust',
    idleRpm: 780,
    redlineRpm: 7400,
    clips: makeClipSet(
      'bmw_m2_cs',
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6200],
      {
        idle: 780,
        onLow: 1600,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
    ),
  },
};

export function resolveEngineProfileForVehicle(input?: {
  name?: string;
  brand?: string;
  modelUrl?: string;
  horsepower?: number;
  engineProfile?: EngineSoundProfile;
}): EngineSoundProfile {
  const haystack = `${input?.brand ?? ''} ${input?.name ?? ''} ${input?.modelUrl ?? ''}`.toLowerCase();

  // Respect explicit non-default profile override when already specialized
  if (
    input?.engineProfile &&
    ENGINE_SOUND_PACKS[input.engineProfile] &&
    input.engineProfile !== 'bmw_m2_cs_s58_i6'
  ) {
    return input.engineProfile;
  }

  // Polestar & modern electric performance vehicles use the EV sound pack
  if (/polestar|\bev\b|taycan|\bmodel[\s_-]+(?:s|3|x|y)\b|\bioniq[\s_-]*(?:5|6)\b|\blucid\b|\brivian\b|\be-?tron\b/.test(haystack)) {
    return 'polestar_4_ev';
  }

  // Only genuine BMW models use the BMW M2 CS S58 inline-6 sound
  if (/\bbmw\b|m2[_\s-]*cs|\bm3\b|\bm4\b|\bm5\b|\bm8\b|s58|s55|g87|g80|g82|f80|f82/.test(haystack)) {
    return 'bmw_m2_cs_s58_i6';
  }

  // Exotic V10 / V12 / flat-plane V8 supercars (McLaren, Ferrari, Lamborghini, Porsche GT, NSX, R8, Pagani, Bugatti)
  if (/nsx|ferrari|lambo|lamborghini|huracan|aventador|gallardo|mclaren|720s|765lt|750s|600lt|570s|artura|\bp1\b|senna|porsche|gt3|gt2|carrera|audi[\s_-]*r8|\br8\b|\blfa\b|pagani|bugatti|koenigsegg|aston|laferrari|458|488|f8|sf90|v10|v12/.test(haystack)) {
    return 'exotic_v10_supercar';
  }

  // Dodge Challenger / Charger / SRT Demon / Hellcat / Redeye / HEMI use dedicated Dodge SRT Demon V8 recording
  if (/challenger|charger|hellcat|demon|redeye|scat[\s_-]*pack|trackhawk|hemi|\bdodge\b/.test(haystack) && !/viper/.test(haystack)) {
    return 'dodge_demon_hemi_v8';
  }

  // American V8 muscle cars, trucks & Mercedes-AMG V8s (including Corsa Vela & Ocean Drive Convertible)
  if (/mustang|camaro|corvette|zl1|gt350|gt500|shelby|chevy|chevrolet|ram[\s_-]|ford[\s_-]*f|pickup|ls3|viper|cts-?v|amg|mercedes|benz|c63|e63|g63|gt63|black[\s_-]*series|corsa[\s_-]*vela|car-concept|coastal[\s_-]*convertible|ocean[\s_-]*drive|\bv8\b/.test(haystack)) {
    return 'american_v8_muscle';
  }

  // Honda cars: authentic high-revving Honda Civic / Type R / VTEC I4 sound (including 2020-2023+ models)
  if (/honda|civic|type[_\s-]*r|fd2|ek9|ep3|eg6|dc2|dc5|fk8|fl5|k20|vtec|integra|s2000|accord|crx|prelude/.test(haystack)) {
    return 'honda_k20a_i4';
  }

  // Sport 4-cyl turbo hot hatches & JDM 4-bangers (including A45 AMG)
  if (/golf|gti|a45|cla45|focus[\s_-]*rs|veloster|wrx|sti|subaru|evo|lancer|brz|gt86|toyota[\s_-]*86|fr-?s|miata|mx-?5|\bi4\b|2\.0t/.test(haystack)) {
    return 'turbo_i4_sport';
  }

  // High-power 2020+ custom/uploaded cars without explicit brand match
  if ((input?.horsepower ?? 0) >= 620) {
    return 'exotic_v10_supercar';
  }

  // Default for all 2020+ / uploaded / non-BMW cars: modern Twin-Turbo V6 GT (never BMW)
  return 'modern_gt_v6';
}

export interface RealWorldCarSpecEstimate {
  brand: string;
  horsepower: number;
  torqueNm: number;
  redlineRpm: number;
  topSpeedKmh: number;
  zeroToHundredSec: number;
  weightKg: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  aspiration: string;
  vehicleClass: string;
  gears: number;
  engineProfile: EngineSoundProfile;
}

/**
 * Resolves authentic factory specifications for real-world car brands and trims
 * (Dodge, Mercedes-Benz/AMG, McLaren, BMW, Honda, Lamborghini, Ferrari, Porsche, Nissan, Ford, Chevrolet).
 */
export function resolveRealWorldCarSpecs(input: {
  name?: string;
  brand?: string;
  modelUrl?: string;
  horsepower?: number;
  weightKg?: number;
  drivetrain?: 'RWD' | 'FWD' | 'AWD';
  engineProfile?: EngineSoundProfile;
}): RealWorldCarSpecEstimate {
  const haystack = `${input.brand ?? ''} ${input.name ?? ''} ${input.modelUrl ?? ''}`.toLowerCase();

  let brand = input.brand?.trim() || '';
  let horsepower = input.horsepower && input.horsepower > 60 ? input.horsepower : 0;
  let torqueNm = 0;
  let redlineRpm = 0;
  let topSpeedKmh = 0;
  let zeroToHundredSec = 0;
  let weightKg = input.weightKg && input.weightKg > 600 ? input.weightKg : 0;
  let drivetrain: 'RWD' | 'FWD' | 'AWD' | undefined = input.drivetrain;
  let aspiration = '';
  let vehicleClass = '';
  let gears = 8;

  // 1. DODGE
  if (/dodge|charger|challenger|hellcat|demon|redeye|viper|trackhawk|durango/.test(haystack)) {
    brand = brand || 'Dodge';
    if (/demon[\s_-]*170/.test(haystack)) {
      horsepower ||= 1025;
      torqueNm = 1281;
      redlineRpm = 6500;
      topSpeedKmh = 346;
      zeroToHundredSec = 1.7;
      weightKg ||= 1939;
      drivetrain ||= 'RWD';
      aspiration = 'SUPERCHARGED 6.2L V8';
      vehicleClass = 'S+';
    } else if (/redeye|jailbreak|super[\s_-]*stock/.test(haystack)) {
      horsepower ||= 797;
      torqueNm = 959;
      redlineRpm = 6500;
      topSpeedKmh = 327;
      zeroToHundredSec = 3.4;
      weightKg ||= 2020;
      drivetrain ||= 'RWD';
      aspiration = 'SUPERCHARGED HEMI V8';
      vehicleClass = 'S+';
    } else if (/hellcat|srt/.test(haystack)) {
      horsepower ||= 717;
      torqueNm = 889;
      redlineRpm = 6400;
      topSpeedKmh = 320;
      zeroToHundredSec = 3.6;
      weightKg ||= 2010;
      drivetrain ||= 'RWD';
      aspiration = 'SUPERCHARGED 6.2L HEMI';
      vehicleClass = 'S+';
    } else if (/viper/.test(haystack)) {
      horsepower ||= 645;
      torqueNm = 813;
      redlineRpm = 6400;
      topSpeedKmh = 332;
      zeroToHundredSec = 3.3;
      weightKg ||= 1521;
      drivetrain ||= 'RWD';
      aspiration = 'NA 8.4L V10';
      vehicleClass = 'S';
      gears = 6;
    } else {
      horsepower ||= 485;
      torqueNm = 644;
      redlineRpm = 6400;
      topSpeedKmh = 282;
      zeroToHundredSec = 4.2;
      weightKg ||= 1940;
      drivetrain ||= 'RWD';
      aspiration = 'NA 6.4L HEMI V8';
      vehicleClass = 'S';
    }
  }
  // 2. MERCEDES-BENZ / AMG
  else if (/mercedes|benz|\bamg\b|gt[\s_-]*black|gt[\s_-]*63|c63|e63|g63|s63|sls|a45/.test(haystack)) {
    brand = brand || 'Mercedes-AMG';
    if (/black[\s_-]*series|gt[\s_-]*r/.test(haystack)) {
      horsepower ||= 720;
      torqueNm = 800;
      redlineRpm = 7200;
      topSpeedKmh = 325;
      zeroToHundredSec = 3.1;
      weightKg ||= 1540;
      drivetrain ||= 'RWD';
      aspiration = 'BI-TURBO 4.0L V8';
      vehicleClass = 'S+';
      gears = 7;
    } else if (/gt[\s_-]*63|e63|s63/.test(haystack)) {
      horsepower ||= 630;
      torqueNm = 900;
      redlineRpm = 7000;
      topSpeedKmh = 315;
      zeroToHundredSec = 3.1;
      weightKg ||= 2040;
      drivetrain ||= 'AWD';
      aspiration = 'BI-TURBO 4.0L V8';
      vehicleClass = 'S';
      gears = 9;
    } else if (/a45|cla45/.test(haystack)) {
      horsepower ||= 416;
      torqueNm = 500;
      redlineRpm = 7200;
      topSpeedKmh = 270;
      zeroToHundredSec = 3.9;
      weightKg ||= 1635;
      drivetrain ||= 'AWD';
      aspiration = 'TWIN-SCROLL TURBO I4';
      vehicleClass = 'T3';
      gears = 8;
    } else {
      horsepower ||= 577;
      torqueNm = 850;
      redlineRpm = 7000;
      topSpeedKmh = 304;
      zeroToHundredSec = 3.6;
      weightKg ||= 1780;
      drivetrain ||= 'RWD';
      aspiration = 'BI-TURBO V8';
      vehicleClass = 'S';
    }
  }
  // 3. McLAREN
  else if (/mclaren|765lt|750s|720s|600lt|570s|artura|\bp1\b|senna/.test(haystack)) {
    brand = brand || 'McLaren';
    if (/\bp1\b|speedtail/.test(haystack)) {
      horsepower ||= 903;
      torqueNm = 900;
      redlineRpm = 8500;
      topSpeedKmh = 350;
      zeroToHundredSec = 2.8;
      weightKg ||= 1395;
      drivetrain ||= 'RWD';
      aspiration = 'HYBRID TWIN-TURBO V8';
      vehicleClass = 'S+';
      gears = 7;
    } else if (/765lt|senna/.test(haystack)) {
      horsepower ||= 789;
      torqueNm = 800;
      redlineRpm = 8500;
      topSpeedKmh = 335;
      zeroToHundredSec = 2.7;
      weightKg ||= 1339;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO 4.0L V8';
      vehicleClass = 'S+';
      gears = 7;
    } else if (/750s/.test(haystack)) {
      horsepower ||= 740;
      torqueNm = 800;
      redlineRpm = 8500;
      topSpeedKmh = 332;
      zeroToHundredSec = 2.8;
      weightKg ||= 1389;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO 4.0L V8';
      vehicleClass = 'S+';
      gears = 7;
    } else if (/720s/.test(haystack)) {
      horsepower ||= 710;
      torqueNm = 770;
      redlineRpm = 8500;
      topSpeedKmh = 341;
      zeroToHundredSec = 2.9;
      weightKg ||= 1419;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO 4.0L V8';
      vehicleClass = 'S+';
      gears = 7;
    } else {
      horsepower ||= 592;
      torqueNm = 620;
      redlineRpm = 8500;
      topSpeedKmh = 328;
      zeroToHundredSec = 2.9;
      weightKg ||= 1356;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO 3.8L V8';
      vehicleClass = 'S';
      gears = 7;
    }
  }
  // 4. LAMBORGHINI
  else if (/lamborghini|lambo|huracan|aventador|revuelto|svj|urus/.test(haystack)) {
    brand = brand || 'Lamborghini';
    if (/revuelto|aventador|svj/.test(haystack)) {
      horsepower ||= /revuelto/.test(haystack) ? 1001 : 770;
      torqueNm = 720;
      redlineRpm = 8700;
      topSpeedKmh = 350;
      zeroToHundredSec = 2.7;
      weightKg ||= 1550;
      drivetrain ||= 'AWD';
      aspiration = 'NA 6.5L V12';
      vehicleClass = 'S+';
      gears = 7;
    } else {
      horsepower ||= 631;
      torqueNm = 600;
      redlineRpm = 8500;
      topSpeedKmh = 325;
      zeroToHundredSec = 2.9;
      weightKg ||= 1422;
      drivetrain ||= 'AWD';
      aspiration = 'NA 5.2L V10';
      vehicleClass = 'S';
      gears = 7;
    }
  }
  // 5. FERRARI
  else if (/ferrari|sf90|laferrari|488|f8|458|812|296/.test(haystack)) {
    brand = brand || 'Ferrari';
    if (/sf90|laferrari/.test(haystack)) {
      horsepower ||= 986;
      torqueNm = 800;
      redlineRpm = 8500;
      topSpeedKmh = 340;
      zeroToHundredSec = 2.5;
      weightKg ||= 1570;
      drivetrain ||= 'AWD';
      aspiration = 'HYBRID TWIN-TURBO V8';
      vehicleClass = 'S+';
    } else if (/812/.test(haystack)) {
      horsepower ||= 789;
      torqueNm = 718;
      redlineRpm = 8900;
      topSpeedKmh = 340;
      zeroToHundredSec = 2.9;
      weightKg ||= 1630;
      drivetrain ||= 'RWD';
      aspiration = 'NA 6.5L V12';
      vehicleClass = 'S+';
      gears = 7;
    } else {
      horsepower ||= 710;
      torqueNm = 770;
      redlineRpm = 8000;
      topSpeedKmh = 340;
      zeroToHundredSec = 2.9;
      weightKg ||= 1435;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO 3.9L V8';
      vehicleClass = 'S+';
      gears = 7;
    }
  }
  // 6. PORSCHE
  else if (/porsche|gt3|gt2|911|carrera|taycan/.test(haystack)) {
    brand = brand || 'Porsche';
    if (/gt2/.test(haystack)) {
      horsepower ||= 700;
      torqueNm = 750;
      redlineRpm = 7200;
      topSpeedKmh = 340;
      zeroToHundredSec = 2.8;
      weightKg ||= 1470;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN-TURBO FLAT-6';
      vehicleClass = 'S+';
      gears = 7;
    } else {
      horsepower ||= 518;
      torqueNm = 465;
      redlineRpm = 9000;
      topSpeedKmh = 318;
      zeroToHundredSec = 3.2;
      weightKg ||= 1450;
      drivetrain ||= 'RWD';
      aspiration = 'NA 4.0L FLAT-6';
      vehicleClass = 'S';
      gears = 7;
    }
  }
  // 7. BMW
  else if (/\bbmw\b|m2|m3|m4|m5|m8/.test(haystack)) {
    brand = brand || 'BMW';
    if (/m5|m8/.test(haystack)) {
      horsepower ||= 627;
      torqueNm = 750;
      redlineRpm = 7200;
      topSpeedKmh = 305;
      zeroToHundredSec = 3.0;
      weightKg ||= 1825;
      drivetrain ||= 'AWD';
      aspiration = 'TWIN-TURBO 4.4L V8';
      vehicleClass = 'S';
    } else {
      horsepower ||= 523;
      torqueNm = 650;
      redlineRpm = 7200;
      topSpeedKmh = 302;
      zeroToHundredSec = 3.8;
      weightKg ||= 1700;
      drivetrain ||= 'RWD';
      aspiration = 'TWIN TURBO';
      vehicleClass = 'S';
    }
  }
  // 8. HONDA
  else if (/honda|civic|type[_\s-]*r|fd2|fk8|fl5|nsx|s2000/.test(haystack)) {
    brand = brand || 'Honda';
    if (/nsx/.test(haystack)) {
      horsepower ||= 600;
      torqueNm = 667;
      redlineRpm = 7500;
      topSpeedKmh = 308;
      zeroToHundredSec = 2.9;
      weightKg ||= 1725;
      drivetrain ||= 'AWD';
      aspiration = 'HYBRID TWIN-TURBO V6';
      vehicleClass = 'S';
    } else if (/fk8|fl5|202[0-9]/.test(haystack)) {
      horsepower ||= 315;
      torqueNm = 420;
      redlineRpm = 7000;
      topSpeedKmh = 275;
      zeroToHundredSec = 4.9;
      weightKg ||= 1430;
      drivetrain ||= 'FWD';
      aspiration = 'VTEC TURBO I4';
      vehicleClass = 'T3';
      gears = 6;
    } else {
      horsepower ||= 222;
      torqueNm = 215;
      redlineRpm = 8600;
      topSpeedKmh = 240;
      zeroToHundredSec = 6.3;
      weightKg ||= 1270;
      drivetrain ||= 'FWD';
      aspiration = 'NA i-VTEC';
      vehicleClass = 'T2';
      gears = 6;
    }
  }
  // 9. NISSAN / FORD / CHEVROLET / AUDI / BUGATTI
  else if (/gtr|gt-r|nissan|skyline|370z|400z/.test(haystack)) {
    brand = brand || 'Nissan';
    horsepower ||= /nismo/.test(haystack) ? 600 : 565;
    torqueNm = 633;
    redlineRpm = 7100;
    topSpeedKmh = 315;
    zeroToHundredSec = 2.9;
    weightKg ||= 1752;
    drivetrain ||= 'AWD';
    aspiration = 'TWIN-TURBO 3.8L V6';
    vehicleClass = 'S';
    gears = 6;
  } else if (/mustang|gt500|ford[\s_-]*gt/.test(haystack)) {
    brand = brand || 'Ford';
    horsepower ||= /gt500/.test(haystack) ? 760 : /ford[\s_-]*gt/.test(haystack) ? 660 : 480;
    torqueNm = horsepower >= 700 ? 847 : 562;
    redlineRpm = 7500;
    topSpeedKmh = horsepower >= 660 ? 330 : 280;
    zeroToHundredSec = horsepower >= 660 ? 3.2 : 4.2;
    weightKg ||= 1710;
    drivetrain ||= 'RWD';
    aspiration = horsepower >= 700 ? 'SUPERCHARGED V8' : 'NA 5.0L COYOTE V8';
    vehicleClass = horsepower >= 650 ? 'S+' : 'S';
  } else if (/corvette|camaro|zl1|z06|chevy|chevrolet/.test(haystack)) {
    brand = brand || 'Chevrolet';
    horsepower ||= /z06|zr1/.test(haystack) ? 670 : /zl1/.test(haystack) ? 650 : 495;
    torqueNm = /zl1/.test(haystack) ? 881 : 637;
    redlineRpm = /z06/.test(haystack) ? 8600 : 6600;
    topSpeedKmh = 315;
    zeroToHundredSec = 3.0;
    weightKg ||= 1650;
    drivetrain ||= 'RWD';
    aspiration = /zl1/.test(haystack) ? 'SUPERCHARGED LT4 V8' : 'NA V8';
    vehicleClass = horsepower >= 650 ? 'S+' : 'S';
  } else if (/bugatti|chiron|veyron|koenigsegg|jesko|agera|pagani/.test(haystack)) {
    brand = brand || (/pagani/.test(haystack) ? 'Pagani' : /koenigsegg/.test(haystack) ? 'Koenigsegg' : 'Bugatti');
    horsepower ||= 1479;
    torqueNm = 1600;
    redlineRpm = 8500;
    topSpeedKmh = 420;
    zeroToHundredSec = 2.4;
    weightKg ||= 1995;
    drivetrain ||= 'AWD';
    aspiration = 'QUAD-TURBO W16';
    vehicleClass = 'S+';
    gears = 7;
  } else if (/corsa[\s_-]*vela|car-concept/.test(haystack)) {
    brand = brand || 'Corsa Motors';
    horsepower ||= 340;
    torqueNm = 450;
    redlineRpm = 7200;
    topSpeedKmh = 268;
    zeroToHundredSec = 4.9;
    weightKg ||= 1380;
    drivetrain ||= 'RWD';
    aspiration = 'NA 5.0L V8';
    vehicleClass = 'S';
    gears = 6;
  } else if (/polestar[\s_-]*4|polestar/.test(haystack)) {
    brand = brand || 'Polestar';
    horsepower ||= 544;
    torqueNm = 686;
    redlineRpm = 7200;
    topSpeedKmh = 200;
    zeroToHundredSec = 3.8;
    weightKg ||= 2355;
    drivetrain ||= 'AWD';
    aspiration = 'DUAL MOTOR AWD EV';
    vehicleClass = 'S';
    gears = 1;
  } else if (/coastal[\s_-]*convertible|ocean[\s_-]*drive[\s_-]*convertible|\/convertible\.glb/.test(haystack)) {
    brand = brand || 'Ocean Drive';
    horsepower ||= 245;
    torqueNm = 445;
    redlineRpm = 5800;
    topSpeedKmh = 205;
    zeroToHundredSec = 7.4;
    weightKg ||= 1620;
    drivetrain ||= 'RWD';
    aspiration = 'NA CRUISER V8';
    vehicleClass = 'T2';
    gears = 4;
  }

  const engineProfile = resolveEngineProfileForVehicle({
    name: input.name,
    brand,
    modelUrl: input.modelUrl,
    horsepower: horsepower || undefined,
    engineProfile: input.engineProfile,
  });
  const pack = ENGINE_SOUND_PACKS[engineProfile];

  if (!horsepower) {
    horsepower =
      engineProfile === 'exotic_v10_supercar'
        ? 680
        : engineProfile === 'american_v8_muscle'
          ? 560
          : engineProfile === 'honda_k20a_i4'
            ? 255
            : engineProfile === 'turbo_i4_sport'
              ? 320
              : 480;
  }
  torqueNm ||= Math.round(horsepower * 1.18);
  redlineRpm ||= pack.redlineRpm;
  weightKg ||= engineProfile === 'honda_k20a_i4' ? 1290 : engineProfile === 'american_v8_muscle' ? 1760 : 1580;
  drivetrain ||= engineProfile === 'honda_k20a_i4' ? 'FWD' : engineProfile === 'exotic_v10_supercar' ? 'AWD' : 'RWD';
  topSpeedKmh ||= horsepower >= 750 ? 342 : horsepower >= 620 ? 326 : horsepower >= 500 ? 302 : horsepower >= 360 ? 284 : 262;
  zeroToHundredSec ||= horsepower >= 750 ? 2.8 : horsepower >= 600 ? 3.1 : horsepower >= 500 ? 3.7 : 4.8;
  aspiration ||=
    engineProfile === 'exotic_v10_supercar'
      ? 'NA V10'
      : engineProfile === 'american_v8_muscle'
        ? 'MUSCLE V8'
        : engineProfile === 'honda_k20a_i4'
          ? 'NA i-VTEC'
          : 'TWIN TURBO';
  vehicleClass ||= horsepower >= 650 ? 'S+' : horsepower >= 500 ? 'S' : horsepower >= 320 ? 'T3' : 'T2';
  brand ||= engineProfile === 'honda_k20a_i4' ? 'Honda' : engineProfile === 'american_v8_muscle' ? 'Muscle' : engineProfile === 'exotic_v10_supercar' ? 'Supercar' : 'GT';

  return {
    brand,
    horsepower,
    torqueNm,
    redlineRpm,
    topSpeedKmh,
    zeroToHundredSec,
    weightKg,
    drivetrain,
    aspiration,
    vehicleClass,
    gears,
    engineProfile,
  };
}

export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const BMW_M2_CS_MODEL_URL = BMW_M2_CS_LOCAL_URL;

export const HONDA_CIVIC_TYPE_R_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/honda_civic_type_r_animated.glb';
export const HONDA_CIVIC_TYPE_R_LOCAL_URL = '/models/vehicles/honda_civic_type_r.glb';
export const HONDA_CIVIC_TYPE_R_MODEL_URL = HONDA_CIVIC_TYPE_R_LOCAL_URL;

export const DODGE_CHALLENGER_SRT_DEMON_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2018_dodge_challenger_srt_demon_animated.glb';
export const DODGE_CHALLENGER_SRT_DEMON_LOCAL_URL =
  '/models/vehicles/dodge_challenger_srt_demon.glb';
export const DODGE_CHALLENGER_SRT_DEMON_MODEL_URL = DODGE_CHALLENGER_SRT_DEMON_LOCAL_URL;

/**
 * Built-in uploaded user vehicles catalog.
 * Each vehicle has its own authentic specs, capabilities, and dedicated real recorded engine audio pack.
 */
export const UPLOADED_GARAGE_CARS: readonly GarageVehicleSpec[] = [
  {
    id: 'honda_civic_type_r_fd2',
    name: 'Civic Type R (FD2)',
    brand: 'Honda',
    modelUrl: HONDA_CIVIC_TYPE_R_MODEL_URL,
    thumbnailUrl: '/models/vehicles/thumb_civic_fd2.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 222,
    weightKg: 1270,
    drivetrain: 'FWD',
    origin: 'JAPAN',
    bodyType: 'SPORT',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 215,
    dragCoeff: 0.31,
    aspiration: 'NA 2.0L i-VTEC',
    brakeForce: 1350,
    shiftTimeSec: 0.16,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'honda_k20a_i4',
      audioClips: ENGINE_SOUND_PACKS.honda_k20a_i4.clips,
      horsepower: 222,
      weightKg: 1270,
      topSpeedKmh: 240,
      zeroToHundredSec: 6.3,
      redlineRpm: 8600,
      idleRpm: 880,
      drivetrain: 'FWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 6,
      gearRatios: [3.266, 2.130, 1.517, 1.147, 0.921, 0.738, 0.738, 0.738],
      finalDrive: 5.062,
      weightDistributionFront: 0.59,
      tireRadiusM: 0.319,
      peakTorqueRpm: 6100,
      peakPowerRpm: 8000,
      frontalAreaM2: 2.18,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: true,
      hasHazardLights: true,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: true,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 1,
    },
  },
  {
    id: 'bmw_m2_cs_2026',
    name: 'M2 CS (2026)',
    brand: 'BMW',
    modelUrl: BMW_M2_CS_MODEL_URL,
    thumbnailUrl: '/models/vehicles/thumb_bmw_m2_cs.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 523,
    weightKg: 1700,
    drivetrain: 'RWD',
    origin: 'EUROPE',
    bodyType: 'SPORT',
    vehicleClass: 'S',
    isNew: true,
    isPremium: false,
    torqueNm: 650,
    dragCoeff: 0.34,
    aspiration: 'TWIN TURBO 3.0L I6',
    brakeForce: 1400,
    shiftTimeSec: 0.14,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'bmw_m2_cs_s58_i6',
      audioClips: ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips,
      horsepower: 523,
      weightKg: 1700,
      topSpeedKmh: 302,
      zeroToHundredSec: 3.8,
      redlineRpm: 7200,
      idleRpm: 780,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 8,
      gearRatios: [5.00, 3.20, 2.14, 1.72, 1.31, 1.00, 0.82, 0.64],
      finalDrive: 3.15,
      weightDistributionFront: 0.529,
      tireRadiusM: 0.339,
      peakTorqueRpm: 4250,
      peakPowerRpm: 6250,
      frontalAreaM2: 2.24,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: true,
      hasOpeningHood: true,
      hasOpeningTrunk: true,
      exhaustTipCount: 4,
    },
  },
  {
    id: 'dodge_challenger_srt_demon_2018',
    name: 'Challenger SRT Demon (2018)',
    brand: 'Dodge',
    modelUrl: DODGE_CHALLENGER_SRT_DEMON_MODEL_URL,
    thumbnailUrl: '/models/vehicles/thumb_dodge_demon.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 840,
    weightKg: 1939,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SPORT',
    vehicleClass: 'S+',
    isNew: true,
    isPremium: false,
    torqueNm: 1044,
    dragCoeff: 0.38,
    aspiration: 'SUPERCHARGED 6.2L HEMI',
    brakeForce: 1550,
    shiftTimeSec: 0.12,
    tyreType: 'SEMI-SLICK',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'dodge_demon_hemi_v8',
      audioClips: ENGINE_SOUND_PACKS.dodge_demon_hemi_v8.clips,
      horsepower: 840,
      weightKg: 1939,
      topSpeedKmh: 340,
      zeroToHundredSec: 2.3,
      redlineRpm: 6500,
      idleRpm: 680,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 8,
      gearRatios: [4.71, 3.14, 2.10, 1.67, 1.29, 1.00, 0.84, 0.67],
      finalDrive: 3.09,
      weightDistributionFront: 0.54,
      tireRadiusM: 0.356,
      peakTorqueRpm: 4500,
      peakPowerRpm: 6300,
      frontalAreaM2: 2.38,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: true,
      hasHazardLights: true,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasDriftMode: true,
      hasOpeningDoors: true,
      hasOpeningHood: true,
      hasOpeningTrunk: true,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'porsche_911_carrera_4s',
    name: '911 Carrera 4S',
    brand: 'Porsche',
    modelUrl: '/models/vehicles/porsche_911_carrera_4s.glb',
    thumbnailUrl: '/models/vehicles/thumb_sports-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 443,
    weightKg: 1565,
    drivetrain: 'AWD',
    origin: 'EUROPE',
    bodyType: 'SPORT',
    vehicleClass: 'S',
    isNew: true,
    isPremium: false,
    torqueNm: 530,
    dragCoeff: 0.29,
    aspiration: 'TWIN TURBO 3.0L FLAT-6',
    brakeForce: 1550,
    shiftTimeSec: 0.11,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'exotic_v10_supercar',
      audioClips: ENGINE_SOUND_PACKS.exotic_v10_supercar.clips,
      horsepower: 443,
      weightKg: 1565,
      topSpeedKmh: 306,
      zeroToHundredSec: 3.4,
      redlineRpm: 7500,
      idleRpm: 780,
      drivetrain: 'AWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 8,
      gearRatios: [4.89, 3.17, 2.15, 1.56, 1.18, 0.94, 0.76, 0.62],
      finalDrive: 3.36,
      weightDistributionFront: 0.39,
      tireRadiusM: 0.343,
      peakTorqueRpm: 4500,
      peakPowerRpm: 6500,
      frontalAreaM2: 2.04,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: true,
      hasHazardLights: true,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'chevrolet_camaro_z28_1970',
    name: 'Camaro Z28 (1970)',
    brand: 'Chevrolet',
    modelUrl: '/models/vehicles/chevrolet_camaro_z28_1970.glb',
    thumbnailUrl: '/models/vehicles/thumb_muscle-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 360,
    weightKg: 1530,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SPORT',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 515,
    dragCoeff: 0.42,
    aspiration: 'NA 5.7L LT-1 V8',
    brakeForce: 1280,
    shiftTimeSec: 0.2,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'american_v8_muscle',
      audioClips: ENGINE_SOUND_PACKS.american_v8_muscle.clips,
      horsepower: 360,
      weightKg: 1530,
      topSpeedKmh: 235,
      zeroToHundredSec: 5.8,
      redlineRpm: 6500,
      idleRpm: 720,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 4,
      gearRatios: [2.20, 1.64, 1.28, 1.00],
      finalDrive: 3.73,
      weightDistributionFront: 0.55,
      tireRadiusM: 0.335,
      peakTorqueRpm: 4000,
      peakPowerRpm: 6000,
      frontalAreaM2: 2.15,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: false,
      hasDriftMode: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'chevrolet_chevelle_ss_454_1970',
    name: 'Chevelle SS 454 (1970)',
    brand: 'Chevrolet',
    modelUrl: '/models/vehicles/chevrolet_chevelle_ss_454_1970.glb',
    thumbnailUrl: '/models/vehicles/thumb_muscle-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 450,
    weightKg: 1715,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SPORT',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 678,
    dragCoeff: 0.44,
    aspiration: 'NA 7.4L LS6 V8',
    brakeForce: 1320,
    shiftTimeSec: 0.21,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'american_v8_muscle',
      audioClips: ENGINE_SOUND_PACKS.american_v8_muscle.clips,
      horsepower: 450,
      weightKg: 1715,
      topSpeedKmh: 245,
      zeroToHundredSec: 5.4,
      redlineRpm: 6200,
      idleRpm: 700,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 4,
      gearRatios: [2.20, 1.64, 1.28, 1.00],
      finalDrive: 3.31,
      weightDistributionFront: 0.56,
      tireRadiusM: 0.34,
      peakTorqueRpm: 3600,
      peakPowerRpm: 5600,
      frontalAreaM2: 2.24,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: false,
      hasDriftMode: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'dodge_challenger_rt_1970',
    name: 'Challenger R/T (1970)',
    brand: 'Dodge',
    modelUrl: '/models/vehicles/dodge_challenger_rt_1970.glb',
    thumbnailUrl: '/models/vehicles/thumb_muscle-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 425,
    weightKg: 1680,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SPORT',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 664,
    dragCoeff: 0.43,
    aspiration: 'NA 7.0L 426 HEMI V8',
    brakeForce: 1300,
    shiftTimeSec: 0.2,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'dodge_demon_hemi_v8',
      audioClips: ENGINE_SOUND_PACKS.dodge_demon_hemi_v8.clips,
      horsepower: 425,
      weightKg: 1680,
      topSpeedKmh: 242,
      zeroToHundredSec: 5.5,
      redlineRpm: 6000,
      idleRpm: 690,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 4,
      gearRatios: [2.44, 1.77, 1.34, 1.00],
      finalDrive: 3.54,
      weightDistributionFront: 0.55,
      tireRadiusM: 0.34,
      peakTorqueRpm: 4000,
      peakPowerRpm: 5000,
      frontalAreaM2: 2.21,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: false,
      hasDriftMode: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'chevelle_recoil_1966',
    name: 'Chevelle Recoil (1966)',
    brand: 'Chevrolet',
    modelUrl: '/models/vehicles/chevelle_recoil_1966.glb',
    thumbnailUrl: '/models/vehicles/thumb_muscle-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 980,
    weightKg: 1580,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SPORT',
    vehicleClass: 'S+',
    isNew: true,
    isPremium: false,
    torqueNm: 1085,
    dragCoeff: 0.4,
    aspiration: 'SUPERCHARGED 7.0L LS7 V8',
    brakeForce: 1620,
    shiftTimeSec: 0.14,
    tyreType: 'SEMI-SLICK',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'american_v8_muscle',
      audioClips: ENGINE_SOUND_PACKS.american_v8_muscle.clips,
      horsepower: 980,
      weightKg: 1580,
      topSpeedKmh: 332,
      zeroToHundredSec: 2.8,
      redlineRpm: 7000,
      idleRpm: 740,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 6,
      gearRatios: [2.66, 1.78, 1.30, 1.00, 0.74, 0.50],
      finalDrive: 3.73,
      weightDistributionFront: 0.53,
      tireRadiusM: 0.348,
      peakTorqueRpm: 4800,
      peakPowerRpm: 6500,
      frontalAreaM2: 2.18,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: true,
      hasDriftMode: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'honda_nsx_r_1992',
    name: 'NSX-R (1992)',
    brand: 'Honda',
    modelUrl: '/models/vehicles/honda_nsx_r_1992.glb',
    thumbnailUrl: '/models/vehicles/thumb_sports-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 274,
    weightKg: 1230,
    drivetrain: 'RWD',
    origin: 'JAPAN',
    bodyType: 'SPORT',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 284,
    dragCoeff: 0.32,
    aspiration: 'NA 3.0L C30A V6',
    brakeForce: 1420,
    shiftTimeSec: 0.16,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'exotic_v10_supercar',
      audioClips: ENGINE_SOUND_PACKS.exotic_v10_supercar.clips,
      horsepower: 274,
      weightKg: 1230,
      topSpeedKmh: 270,
      zeroToHundredSec: 5.0,
      redlineRpm: 8000,
      idleRpm: 820,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 5,
      gearRatios: [3.071, 1.727, 1.230, 0.967, 0.771],
      finalDrive: 4.235,
      weightDistributionFront: 0.42,
      tireRadiusM: 0.315,
      peakTorqueRpm: 5400,
      peakPowerRpm: 7300,
      frontalAreaM2: 1.92,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'honda_civic_coupe_1993',
    name: 'Civic Coupe VIS (1993)',
    brand: 'Honda',
    modelUrl: '/models/vehicles/honda_civic_coupe_1993.glb',
    thumbnailUrl: '/models/vehicles/thumb_tuner-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 240,
    weightKg: 1090,
    drivetrain: 'FWD',
    origin: 'JAPAN',
    bodyType: 'SPORT',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 265,
    dragCoeff: 0.31,
    aspiration: 'TURBO 1.8L B18 VTEC',
    brakeForce: 1280,
    shiftTimeSec: 0.16,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'honda_k20a_i4',
      audioClips: ENGINE_SOUND_PACKS.honda_k20a_i4.clips,
      horsepower: 240,
      weightKg: 1090,
      topSpeedKmh: 242,
      zeroToHundredSec: 5.9,
      redlineRpm: 8400,
      idleRpm: 880,
      drivetrain: 'FWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 5,
      gearRatios: [3.23, 2.105, 1.458, 1.107, 0.848],
      finalDrive: 4.4,
      weightDistributionFront: 0.61,
      tireRadiusM: 0.305,
      peakTorqueRpm: 5800,
      peakPowerRpm: 7800,
      frontalAreaM2: 2.02,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: false,
      hasTractionControl: false,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 1,
    },
  },
  {
    id: 'dodge_charger_rt_2012',
    name: 'Charger R/T (2012)',
    brand: 'Dodge',
    modelUrl: '/models/vehicles/dodge_charger_rt_2012.glb',
    thumbnailUrl: '/models/vehicles/thumb_muscle-coupe.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 370,
    weightKg: 1930,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SEDAN',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 535,
    dragCoeff: 0.33,
    aspiration: 'NA 5.7L HEMI V8',
    brakeForce: 1450,
    shiftTimeSec: 0.16,
    tyreType: 'TOURING',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'dodge_demon_hemi_v8',
      audioClips: ENGINE_SOUND_PACKS.dodge_demon_hemi_v8.clips,
      horsepower: 370,
      weightKg: 1930,
      topSpeedKmh: 255,
      zeroToHundredSec: 5.2,
      redlineRpm: 6000,
      idleRpm: 680,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 5,
      gearRatios: [3.59, 2.19, 1.41, 1.00, 0.83],
      finalDrive: 2.65,
      weightDistributionFront: 0.53,
      tireRadiusM: 0.352,
      peakTorqueRpm: 4200,
      peakPowerRpm: 5250,
      frontalAreaM2: 2.42,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'dodge_charger_srt8_patrol_2013',
    name: 'Charger SRT8 Patrol (2013)',
    brand: 'Dodge',
    modelUrl: '/models/vehicles/dodge_charger_srt8_patrol_2013.glb',
    thumbnailUrl: '/models/vehicles/thumb_police-sedan.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 470,
    weightKg: 1980,
    drivetrain: 'RWD',
    origin: 'USA',
    bodyType: 'SEDAN',
    vehicleClass: 'S',
    isNew: true,
    isPremium: false,
    torqueNm: 637,
    dragCoeff: 0.35,
    aspiration: 'NA 6.4L 392 HEMI V8',
    brakeForce: 1580,
    shiftTimeSec: 0.14,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'dodge_demon_hemi_v8',
      audioClips: ENGINE_SOUND_PACKS.dodge_demon_hemi_v8.clips,
      horsepower: 470,
      weightKg: 1980,
      topSpeedKmh: 282,
      zeroToHundredSec: 4.3,
      redlineRpm: 6400,
      idleRpm: 680,
      drivetrain: 'RWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 5,
      gearRatios: [3.59, 2.19, 1.41, 1.00, 0.83],
      finalDrive: 3.06,
      weightDistributionFront: 0.53,
      tireRadiusM: 0.356,
      peakTorqueRpm: 4300,
      peakPowerRpm: 6000,
      frontalAreaM2: 2.48,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'jeep_grand_cherokee_srt8_2013',
    name: 'Grand Cherokee SRT8 (2013)',
    brand: 'Jeep',
    modelUrl: '/models/vehicles/jeep_grand_cherokee_srt8_2013.glb',
    thumbnailUrl: '/models/vehicles/thumb_suv.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 470,
    weightKg: 2350,
    drivetrain: 'AWD',
    origin: 'USA',
    bodyType: 'OFFROAD',
    vehicleClass: 'T3',
    isNew: true,
    isPremium: false,
    torqueNm: 630,
    dragCoeff: 0.37,
    aspiration: 'NA 6.4L HEMI V8',
    brakeForce: 1620,
    shiftTimeSec: 0.16,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'american_v8_muscle',
      audioClips: ENGINE_SOUND_PACKS.american_v8_muscle.clips,
      horsepower: 470,
      weightKg: 2350,
      topSpeedKmh: 257,
      zeroToHundredSec: 4.8,
      redlineRpm: 6400,
      idleRpm: 690,
      drivetrain: 'AWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 5,
      gearRatios: [3.59, 2.19, 1.41, 1.00, 0.83],
      finalDrive: 3.7,
      weightDistributionFront: 0.54,
      tireRadiusM: 0.388,
      peakTorqueRpm: 4300,
      peakPowerRpm: 6000,
      frontalAreaM2: 3.05,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'jeep_cherokee_2019',
    name: 'Cherokee (2019)',
    brand: 'Jeep',
    modelUrl: '/models/vehicles/jeep_cherokee_2019.glb',
    thumbnailUrl: '/models/vehicles/thumb_suv.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 271,
    weightKg: 1850,
    drivetrain: 'AWD',
    origin: 'USA',
    bodyType: 'OFFROAD',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 324,
    dragCoeff: 0.36,
    aspiration: 'NA 3.2L PENTASTAR V6',
    brakeForce: 1380,
    shiftTimeSec: 0.19,
    tyreType: 'TOURING',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'modern_gt_v6',
      audioClips: ENGINE_SOUND_PACKS.modern_gt_v6.clips,
      horsepower: 271,
      weightKg: 1850,
      topSpeedKmh: 205,
      zeroToHundredSec: 7.4,
      redlineRpm: 6500,
      idleRpm: 720,
      drivetrain: 'AWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 9,
      gearRatios: [4.70, 2.84, 1.91, 1.38, 1.00, 0.81, 0.70, 0.58],
      finalDrive: 3.52,
      weightDistributionFront: 0.57,
      tireRadiusM: 0.368,
      peakTorqueRpm: 4400,
      peakPowerRpm: 6500,
      frontalAreaM2: 2.85,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: false,
      hasNitrous: true,
      hasDrivetrainSwitch: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'jeep_grand_commander_k8_2021',
    name: 'Grand Commander K8 (2021)',
    brand: 'Jeep',
    modelUrl: '/models/vehicles/jeep_grand_commander_k8_2021.glb',
    thumbnailUrl: '/models/vehicles/thumb_suv.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 265,
    weightKg: 1995,
    drivetrain: 'AWD',
    origin: 'USA',
    bodyType: 'OFFROAD',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 400,
    dragCoeff: 0.37,
    aspiration: 'TURBO 2.0L GME-T4',
    brakeForce: 1420,
    shiftTimeSec: 0.19,
    tyreType: 'TOURING',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'turbo_i4_sport',
      audioClips: ENGINE_SOUND_PACKS.turbo_i4_sport.clips,
      horsepower: 265,
      weightKg: 1995,
      topSpeedKmh: 202,
      zeroToHundredSec: 7.9,
      redlineRpm: 6200,
      idleRpm: 760,
      drivetrain: 'AWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 9,
      gearRatios: [4.70, 2.84, 1.91, 1.38, 1.00, 0.81, 0.70, 0.58],
      finalDrive: 3.73,
      weightDistributionFront: 0.55,
      tireRadiusM: 0.374,
      peakTorqueRpm: 3500,
      peakPowerRpm: 5200,
      frontalAreaM2: 3.0,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: false,
      hasNitrous: true,
      hasDrivetrainSwitch: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 2,
    },
  },
  {
    id: 'jeep_wrangler_rubicon',
    name: 'Wrangler Rubicon',
    brand: 'Jeep',
    modelUrl: '/models/vehicles/jeep_wrangler_rubicon.glb',
    thumbnailUrl: '/models/vehicles/thumb_offroad-jeep.jpg',
    priceCash: 0,
    priceCoins: 0,
    horsepower: 285,
    weightKg: 2015,
    drivetrain: 'AWD',
    origin: 'USA',
    bodyType: 'OFFROAD',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 353,
    dragCoeff: 0.45,
    aspiration: 'NA 3.6L PENTASTAR V6',
    brakeForce: 1400,
    shiftTimeSec: 0.2,
    tyreType: 'OFFROAD',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'modern_gt_v6',
      audioClips: ENGINE_SOUND_PACKS.modern_gt_v6.clips,
      horsepower: 285,
      weightKg: 2015,
      topSpeedKmh: 185,
      zeroToHundredSec: 7.5,
      redlineRpm: 6400,
      idleRpm: 720,
      drivetrain: 'AWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 8,
      gearRatios: [4.71, 3.14, 2.10, 1.67, 1.29, 1.00, 0.84, 0.67],
      finalDrive: 4.1,
      weightDistributionFront: 0.52,
      tireRadiusM: 0.415,
      peakTorqueRpm: 4800,
      peakPowerRpm: 6400,
      frontalAreaM2: 3.15,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: false,
      hasNitrous: true,
      hasDrivetrainSwitch: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: false,
      hasOpeningHood: false,
      hasOpeningTrunk: false,
      exhaustTipCount: 1,
    },
  },
];

export const STARTER_VEHICLE_ID = 'honda_civic_type_r_fd2';

export interface PersistedGarageCarsState {
  ownedIds: string[];
  seededBuiltInIds?: string[];
  /** True for signed-in accounts initialized with the single starter car (do not force-add all built-ins). */
  accountStarterSeeded?: boolean;
  favoriteIds: string[];
  favoriteVinylIds: string[];
  selectedOwnedId: string | null;
  customCars: GarageVehicleSpec[];
  upgradeOverrides: Record<string, Partial<VehicleUpgradeConfig>>;
}

const STORAGE_KEY = 'city_online_garage_vehicles_v3';

let state: PersistedGarageCarsState = {
  ownedIds: [STARTER_VEHICLE_ID],
  seededBuiltInIds: UPLOADED_GARAGE_CARS.map((c) => c.id),
  accountStarterSeeded: true,
  favoriteIds: [],
  favoriteVinylIds: [],
  selectedOwnedId: STARTER_VEHICLE_ID,
  customCars: [],
  upgradeOverrides: {},
};
let hydrated = false;
const listeners = new Set<() => void>();

export function createNewAccountStarterGarageSnapshot(): PersistedGarageCarsState {
  return {
    ownedIds: [STARTER_VEHICLE_ID],
    seededBuiltInIds: UPLOADED_GARAGE_CARS.map((c) => c.id),
    accountStarterSeeded: true,
    favoriteIds: [],
    favoriteVinylIds: [],
    selectedOwnedId: STARTER_VEHICLE_ID,
    customCars: [],
    upgradeOverrides: {},
  };
}

function applySoundProfileToSpec(car: GarageVehicleSpec): GarageVehicleSpec {
  const profile = resolveEngineProfileForVehicle({
    name: car.name,
    brand: car.brand,
    modelUrl: car.modelUrl,
    horsepower: car.horsepower,
    engineProfile: car.physics?.engineProfile,
  });
  const pack = ENGINE_SOUND_PACKS[profile];
  return {
    ...car,
    physics: {
      ...car.physics,
      engineProfile: profile,
      audioClips: pack.clips,
      idleRpm: car.physics?.idleRpm || pack.idleRpm,
      redlineRpm: car.physics?.redlineRpm || pack.redlineRpm,
    },
  };
}

function getAllCatalogRaw(): GarageVehicleSpec[] {
  const builtIn = UPLOADED_GARAGE_CARS.map((c) => applySoundProfileToSpec(c));
  const custom = (state.customCars || []).map((c) => applySoundProfileToSpec(c));
  return [...builtIn, ...custom];
}

function sanitizePersistedGarageState(
  parsed: Partial<PersistedGarageCarsState>,
): { next: PersistedGarageCarsState; changed: boolean } {
  const customCars = Array.isArray(parsed.customCars)
    ? parsed.customCars
        .filter(
          (c): c is GarageVehicleSpec =>
            Boolean(
              c &&
                typeof c.id === 'string' &&
                typeof c.modelUrl === 'string' &&
                !REMOVED_GARAGE_CAR_IDS.has(c.id),
            ),
        )
        .map((c) => applySoundProfileToSpec(c))
    : [];
  const upgradeOverrides =
    parsed.upgradeOverrides &&
    typeof parsed.upgradeOverrides === 'object' &&
    !Array.isArray(parsed.upgradeOverrides)
      ? parsed.upgradeOverrides
      : {};
  const validIds = new Set([
    ...UPLOADED_GARAGE_CARS.map((c) => c.id),
    ...customCars.map((c) => c.id),
  ]);
  const rawOwnedCount = Array.isArray(parsed.ownedIds) ? parsed.ownedIds.length : 0;
  const ownedIds = Array.isArray(parsed.ownedIds)
    ? Array.from(
        new Set(
          parsed.ownedIds.filter((id): id is string => typeof id === 'string' && validIds.has(id)),
        ),
      )
    : [];
  const builtInIdSet = new Set(UPLOADED_GARAGE_CARS.map((c) => c.id));
  const prevSeeded = new Set(
    Array.isArray(parsed.seededBuiltInIds)
      ? parsed.seededBuiltInIds.filter(
          (id): id is string => typeof id === 'string' && builtInIdSet.has(id),
        )
      : UPLOADED_GARAGE_CARS.map((c) => c.id),
  );
  const wasAlreadyStarterMode = parsed.accountStarterSeeded === true;
  const seededUpdated = !wasAlreadyStarterMode || ownedIds.length !== rawOwnedCount;
  // Always preserve every valid owned car (built-in and custom) across redeploys, reloads,
  // and account switches. Only default to the starter Civic when no valid owned cars exist.
  const safeOwned = ownedIds.length > 0 ? ownedIds : [STARTER_VEHICLE_ID];
  for (const builtIn of UPLOADED_GARAGE_CARS) {
    prevSeeded.add(builtIn.id);
  }
  const favoriteIds = Array.isArray(parsed.favoriteIds)
    ? parsed.favoriteIds.filter((id): id is string => typeof id === 'string' && safeOwned.includes(id))
    : [];
  const favoriteVinylIds = Array.isArray(parsed.favoriteVinylIds)
    ? parsed.favoriteVinylIds.filter((id): id is string => typeof id === 'string')
    : [];
  const selectedOwnedId =
    typeof parsed.selectedOwnedId === 'string' && safeOwned.includes(parsed.selectedOwnedId)
      ? parsed.selectedOwnedId
      : (safeOwned[0] ?? STARTER_VEHICLE_ID);
  const next: PersistedGarageCarsState = {
    ownedIds: safeOwned,
    seededBuiltInIds: Array.from(prevSeeded),
    accountStarterSeeded: true,
    favoriteIds,
    favoriteVinylIds,
    selectedOwnedId,
    customCars,
    upgradeOverrides,
  };
  return { next, changed: seededUpdated || selectedOwnedId !== parsed.selectedOwnedId };
}

function hydrateState(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    window.localStorage.removeItem('city_online_garage_vehicles_v2');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedGarageCarsState>;
    const { next, changed } = sanitizePersistedGarageState(parsed);
    state = next;
    if (changed) {
      persistState(true);
    }
  } catch {
    // Ignore storage access failures cleanly
  }
}

let persistTimer: number | null = null;

function flushPersistState(): void {
  if (typeof window === 'undefined') return;
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPersistState);
  window.addEventListener('beforeunload', flushPersistState);
}

function persistState(immediate = false): void {
  if (typeof window === 'undefined') return;
  if (immediate) {
    flushPersistState();
    return;
  }
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
  }
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    flushPersistState();
  }, 220);
}

function emit(): void {
  listeners.forEach((cb) => cb());
}

export function getCatalogVehicles(): readonly GarageVehicleSpec[] {
  hydrateState();
  return getAllCatalogRaw();
}

export function getGarageInventoryState(): PersistedGarageCarsState {
  hydrateState();
  return state;
}

export function getOwnedVehicles(): GarageVehicleSpec[] {
  hydrateState();
  const all = getAllCatalogRaw();
  const byId = new Map(all.map((c) => [c.id, c]));
  return state.ownedIds
    .map((id) => byId.get(id))
    .filter((c): c is GarageVehicleSpec => Boolean(c));
}

export function getSelectedVehicleSpec(): GarageVehicleSpec {
  hydrateState();
  const owned = getOwnedVehicles();
  return (
    owned.find((c) => c.id === state.selectedOwnedId) ??
    owned[0] ??
    getAllCatalogRaw()[0]
  );
}

export function isVehicleOwned(id: string): boolean {
  hydrateState();
  return state.ownedIds.includes(id);
}

export function isVehicleFavorite(id: string): boolean {
  hydrateState();
  return state.favoriteIds.includes(id);
}

export function acquireGarageVehicle(id: string): boolean {
  hydrateState();
  const exists = getAllCatalogRaw().some((c) => c.id === id);
  if (!exists) return false;
  if (!state.ownedIds.includes(id)) {
    state = {
      ...state,
      accountStarterSeeded: true,
      ownedIds: [...state.ownedIds, id],
      selectedOwnedId: id,
    };
  } else {
    state = { ...state, accountStarterSeeded: true, selectedOwnedId: id };
  }
  persistState(true);
  emit();
  return true;
}

export function addCustomVehicleByUrl(input: {
  modelUrl: string;
  name?: string;
  brand?: string;
  drivetrain?: 'RWD' | 'FWD' | 'AWD';
  horsepower?: number;
  weightKg?: number;
  engineProfile?: EngineSoundProfile;
}): GarageVehicleSpec {
  hydrateState();
  const trimmedUrl = input.modelUrl.trim();
  const rawSlug =
    trimmedUrl
      .split('/')
      .pop()
      ?.split('?')[0]
      ?.replace(/\.(glb|gltf)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Custom Car';
  const name = input.name?.trim() || rawSlug;
  const realSpecs = resolveRealWorldCarSpecs({
    name,
    brand: input.brand,
    modelUrl: trimmedUrl,
    horsepower: input.horsepower,
    weightKg: input.weightKg,
    drivetrain: input.drivetrain,
    engineProfile: input.engineProfile,
  });
  const isHonda = realSpecs.engineProfile === 'honda_k20a_i4';
  const pack = ENGINE_SOUND_PACKS[realSpecs.engineProfile];

  const id = `custom_${Date.now().toString(36)}`;
  const spec: GarageVehicleSpec = {
    id,
    name,
    brand: realSpecs.brand,
    modelUrl: trimmedUrl,
    priceCash: 0,
    priceCoins: 0,
    horsepower: realSpecs.horsepower,
    weightKg: realSpecs.weightKg,
    drivetrain: realSpecs.drivetrain,
    vehicleClass: realSpecs.vehicleClass,
    torqueNm: realSpecs.torqueNm,
    aspiration: realSpecs.aspiration,
    brakeForce: 1400,
    shiftTimeSec: 0.18,
    tyreType: 'SPORT',
    isCustomLink: true,
    physics: {
      engineProfile: realSpecs.engineProfile,
      audioClips: pack.clips,
      horsepower: realSpecs.horsepower,
      weightKg: realSpecs.weightKg,
      topSpeedKmh: realSpecs.topSpeedKmh,
      zeroToHundredSec: realSpecs.zeroToHundredSec,
      redlineRpm: realSpecs.redlineRpm,
      idleRpm: pack.idleRpm,
      drivetrain: realSpecs.drivetrain,
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: realSpecs.gears,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: isHonda,
      hasHazardLights: isHonda,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
    },
  };

  state = {
    ...state,
    customCars: [...state.customCars, spec],
    ownedIds: [...state.ownedIds, id],
    selectedOwnedId: id,
  };
  persistState(true);
  emit();
  return spec;
}

export function setVehicleEngineProfile(
  vehicleId: string,
  profile: EngineSoundProfile = 'modern_gt_v6',
): GarageVehicleSpec | null {
  hydrateState();
  const pack = ENGINE_SOUND_PACKS[profile];
  const idx = state.customCars.findIndex((c) => c.id === vehicleId);
  if (idx >= 0) {
    const updated = {
      ...state.customCars[idx],
      physics: {
        ...state.customCars[idx].physics,
        engineProfile: profile,
        audioClips: pack.clips,
        idleRpm: pack.idleRpm,
        redlineRpm: pack.redlineRpm,
      },
    };
    const nextCustom = [...state.customCars];
    nextCustom[idx] = updated;
    state = { ...state, customCars: nextCustom };
    persistState();
    emit();
    return updated;
  }
  return getAllCatalogRaw().find((c) => c.id === vehicleId) ?? null;
}

export function selectOwnedVehicle(id: string): void {
  hydrateState();
  if (!state.ownedIds.includes(id)) return;
  state = { ...state, selectedOwnedId: id };
  persistState();
  emit();
}

export function toggleFavoriteVehicle(id: string): void {
  hydrateState();
  if (!state.ownedIds.includes(id)) return;
  const has = state.favoriteIds.includes(id);
  state = {
    ...state,
    favoriteIds: has
      ? state.favoriteIds.filter((f) => f !== id)
      : [...state.favoriteIds, id],
  };
  persistState();
  emit();
}

export function removeOwnedVehicle(id: string): void {
  hydrateState();
  if (UPLOADED_GARAGE_CARS.some((c) => c.id === id)) return;
  if (!state.ownedIds.includes(id)) return;
  const nextOwned = state.ownedIds.filter((o) => o !== id);
  const nextFav = state.favoriteIds.filter((f) => f !== id);
  const nextCustom = state.customCars.filter((c) => c.id !== id);
  const nextSel =
    state.selectedOwnedId === id
      ? (nextOwned[0] ?? UPLOADED_GARAGE_CARS[0].id)
      : state.selectedOwnedId;
  state = {
    ...state,
    ownedIds: nextOwned.length > 0 ? nextOwned : [UPLOADED_GARAGE_CARS[0].id],
    favoriteIds: nextFav,
    customCars: nextCustom,
    selectedOwnedId: nextSel,
  };
  persistState(true);
  emit();
}

export interface FactorySuspensionSpec {
  travelFront: number;
  travelRear: number;
  stiffnessFront: number;
  stiffnessRear: number;
  specLabel: string;
}

/**
 * Real-life factory suspension setups per vehicle (replaces generic 0.22m / 40,000 N/m defaults).
 * Travel is kept on 0.01m steps and stiffness on 1000 N/m steps to align cleanly with workshop sliders.
 */
export function getFactorySuspensionDefaults(
  car: Pick<GarageVehicleSpec, 'id' | 'brand' | 'name' | 'modelUrl' | 'bodyType' | 'physics' | 'aspiration'>,
): FactorySuspensionSpec {
  const key = `${car.id ?? ''} ${car.brand ?? ''} ${car.name ?? ''} ${car.modelUrl ?? ''}`.toLowerCase();

  // 2018 Dodge Challenger SRT Demon / Hellcat / Redeye — Bilstein Drag Adaptive Damping
  // Factory-tuned with softer front springs for weight transfer on launch & firmer rear drag springs.
  if (/challenger|charger|demon|hellcat|redeye|trackhawk/.test(key) && !/viper/.test(key)) {
    return {
      travelFront: 0.17,
      travelRear: 0.15,
      stiffnessFront: 30000,
      stiffnessRear: 35000,
      specLabel: 'BILSTEIN DRAG ADAPTIVE',
    };
  }

  // BMW M2 CS / M Cars — Adaptive M Track Suspension
  if (/\bbmw\b|m2|m3|m4|m5|m8/.test(key)) {
    return {
      travelFront: 0.13,
      travelRear: 0.12,
      stiffnessFront: 54000,
      stiffnessRear: 49000,
      specLabel: 'ADAPTIVE M TRACK',
    };
  }

  // Honda Civic Type R (FD2 / FK8 / FL5) — Firm Factory Track Suspension
  if (/honda|civic|type[_\s-]*r|fd2|fk8|fl5|s2000|integra/.test(key)) {
    return {
      travelFront: 0.12,
      travelRear: 0.12,
      stiffnessFront: 48000,
      stiffnessRear: 44000,
      specLabel: 'TYPE R FACTORY COILOVER',
    };
  }

  // Offroad / Trucks / SUVs
  if (car.bodyType === 'OFFROAD' || /offroad|truck|pickup|ford[\s_-]*f|ram[\s_-]|g63|urus/.test(key)) {
    return {
      travelFront: 0.23,
      travelRear: 0.24,
      stiffnessFront: 32000,
      stiffnessRear: 36000,
      specLabel: 'HEAVY-DUTY OFFROAD',
    };
  }

  // Exotic Supercars & Track GT
  if (
    car.physics?.engineProfile === 'exotic_v10_supercar' ||
    /ferrari|lamborghini|mclaren|porsche|gt3|gt2|viper|bugatti|koenigsegg|pagani/.test(key)
  ) {
    return {
      travelFront: 0.11,
      travelRear: 0.12,
      stiffnessFront: 62000,
      stiffnessRear: 66000,
      specLabel: 'TRACK PUSHROD / AERO',
    };
  }

  return {
    travelFront: 0.14,
    travelRear: 0.14,
    stiffnessFront: 40000,
    stiffnessRear: 40000,
    specLabel: 'FACTORY SPORT',
  };
}

export function computeSuperchargerAggression(opts: {
  profile: EngineSoundProfile;
  engineId?: EngineSwapId;
  turboTier?: number;
  ecuStage?: number;
  aspiration?: string;
}): number {
  const engineId = opts.engineId ?? 'stock';
  const turboTier = opts.turboTier ?? 0;
  const ecuStage = opts.ecuStage ?? 0;

  if (opts.profile === 'polestar_4_ev') return 0;

  const isDemonProfile = opts.profile === 'dodge_demon_hemi_v8';
  let base = 0;

  if (isDemonProfile) {
    if (
      engineId === 'i4_20_turbo' ||
      engineId === 'i6_25_twincam' ||
      engineId === 'v10_52_exotic' ||
      engineId === 'v12_60_twinturbo'
    ) {
      // Naturally aspirated 5.7/6.4 HEMI, NA Viper V10, or Billet Twin-Turbo drag swap
      base = 0;
    } else if (engineId === 'v6_30_twinturbo') {
      // 6.2L Hellcat 2.4L Blower
      base = 0.88;
    } else if (engineId === 'v6_38_supercharged') {
      // 6.2L Redeye 2.7L Blower
      base = 1.06;
    } else if (engineId === 'v8_50_hemi') {
      // 6.2L Demon 840HP Crate
      base = 1.22;
    } else if (engineId === 'v8_40_biturbo') {
      // 6.2L Demon 170 E85 1025HP 3.0L Blower
      base = 1.42;
    } else if (engineId === 'v10_50_racing') {
      // 7.0L 426 Hellephant Supercharged Crate
      base = 1.56;
    } else {
      // Stock 2018 Dodge Challenger SRT Demon 2.7L Supercharger
      base = 1.0;
    }
  } else if (engineId === 'v6_38_supercharged' && opts.profile !== 'bmw_m2_cs_s58_i6') {
    base = 0.90;
  } else if (opts.aspiration && /supercharg|blower|blown/i.test(opts.aspiration)) {
    base = 0.95;
  }

  if (base <= 0) return 0;

  const pulleyBoost = turboTier * 0.18;
  const ecuBoost = ecuStage >= 2 ? 0.14 : ecuStage === 1 ? 0.07 : 0;
  return Math.min(2.15, Number((base + pulleyBoost + ecuBoost).toFixed(3)));
}

export function createDefaultVehicleUpgradeConfig(car: GarageVehicleSpec): VehicleUpgradeConfig {
  const susp = getFactorySuspensionDefaults(car);
  return {
    engineId: 'stock',
    turboTier: 0,
    exhaustTier: 0,
    exhaustBurble: false,
    exhaustShot: false,
    ecuStage: 0,
    brakeTier: 0,
    intercoolerTier: 0,
    gearboxTier: 0,
    engineStage: 0,
    engineHeightMm: 0,
    gearCount: car.physics.gears ?? 8,
    shiftTimeSec: car.shiftTimeSec ?? 0.18,
    finalDrive: car.physics.finalDrive ?? DEFAULT_FINAL_DRIVE,
    gearRatios: Array.from({ length: 8 }, (_, i) => {
      const src = car.physics.gearRatios;
      if (src && src.length > 0) {
        return src[i] ?? src[src.length - 1];
      }
      return DEFAULT_GEAR_RATIOS[i];
    }),
    brakeForce: car.brakeForce ?? 1400,
    suspensionTravelFront: susp.travelFront,
    suspensionTravelRear: susp.travelRear,
    suspensionStiffnessFront: susp.stiffnessFront,
    suspensionStiffnessRear: susp.stiffnessRear,
    camberFront: 0,
    camberRear: 0,
    offsetFront: 0,
    offsetRear: 0,
    steeringMaxAngle: car.physics.maxSteerDeg ?? DEFAULT_STEER_DEG,
    showSuspensionStruts: false,
    cogLongitudinal: car.physics.weightDistributionFront ?? 0.52,
    cogHeight: 0.42,
    tyreCompound: car.tyreType ?? 'SPORT',
    exteriorFinish: 'Original',
    exteriorPaintHex: '',
    windowPaintHex: '',
    wheelStyleId: 'stock',
    wheelSizeFront: 1,
    wheelSizeRear: 1,
    rimSizeFront: 1,
    rimSizeRear: 1,
    wheelWidthFront: 1,
    wheelWidthRear: 1,
    wheelPaintHex: '',
    caliperPaintHex: '',
    tireText: '',
    tireTextFont: 'Arial',
    tireTextBold: true,
    tireTextItalic: false,
    tireTextColorHex: '#FFFFFF',
    tireTextSize: 1.0,
    vinyls: [],
  };
}

function isLegacyDefaultGearRatios(ratios: readonly number[]): boolean {
  if (ratios.length !== 8) return false;
  for (let i = 0; i < 8; i++) {
    if (Math.abs(ratios[i] - LEGACY_DEFAULT_GEAR_RATIOS[i]) > 0.005) return false;
  }
  return true;
}

function isLegacyGenericSuspension(saved: Partial<VehicleUpgradeConfig>): boolean {
  return (
    typeof saved.suspensionTravelFront === 'number' &&
    typeof saved.suspensionTravelRear === 'number' &&
    typeof saved.suspensionStiffnessFront === 'number' &&
    typeof saved.suspensionStiffnessRear === 'number' &&
    Math.abs(saved.suspensionTravelFront - DEFAULT_TRAVEL_M) < 0.002 &&
    Math.abs(saved.suspensionTravelRear - DEFAULT_TRAVEL_M) < 0.002 &&
    Math.abs(saved.suspensionStiffnessFront - DEFAULT_STIFFNESS) < 50 &&
    Math.abs(saved.suspensionStiffnessRear - DEFAULT_STIFFNESS) < 50
  );
}

export function getVehicleUpgradeConfig(car: GarageVehicleSpec): VehicleUpgradeConfig {
  hydrateState();
  const defaults = createDefaultVehicleUpgradeConfig(car);
  const saved = state.upgradeOverrides?.[car.id] ?? {};
  const rawSavedRatios =
    Array.isArray(saved.gearRatios) && saved.gearRatios.length === 8
      ? saved.gearRatios.map((r, i) => (typeof r === 'number' && Number.isFinite(r) ? r : defaults.gearRatios[i]))
      : null;
  const usingLegacyRatios = rawSavedRatios ? isLegacyDefaultGearRatios(rawSavedRatios) : false;
  const savedRatios = rawSavedRatios && !usingLegacyRatios ? rawSavedRatios : defaults.gearRatios;
  const savedFinalDrive =
    typeof saved.finalDrive === 'number' &&
    Number.isFinite(saved.finalDrive) &&
    !(usingLegacyRatios && Math.abs(saved.finalDrive - LEGACY_DEFAULT_FINAL_DRIVE) < 0.005)
      ? clampNum(saved.finalDrive, 2.2, 6.5)
      : defaults.finalDrive;
  const useFactorySusp = isLegacyGenericSuspension(saved);
  const savedVinyls = Array.isArray(saved.vinyls)
    ? saved.vinyls
        .filter((v): v is VehicleVinylLayer => Boolean(v && typeof v.id === 'string' && typeof v.shapeId === 'string'))
        .slice(0, 10)
    : defaults.vinyls;
  const safeNum = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clampNum(v, lo, hi) : fallback;
  return {
    ...defaults,
    ...saved,
    suspensionTravelFront: useFactorySusp
      ? defaults.suspensionTravelFront
      : safeNum(saved.suspensionTravelFront, defaults.suspensionTravelFront, 0.08, 0.38),
    suspensionTravelRear: useFactorySusp
      ? defaults.suspensionTravelRear
      : safeNum(saved.suspensionTravelRear, defaults.suspensionTravelRear, 0.08, 0.38),
    suspensionStiffnessFront: useFactorySusp
      ? defaults.suspensionStiffnessFront
      : safeNum(saved.suspensionStiffnessFront, defaults.suspensionStiffnessFront, 15000, 80000),
    suspensionStiffnessRear: useFactorySusp
      ? defaults.suspensionStiffnessRear
      : safeNum(saved.suspensionStiffnessRear, defaults.suspensionStiffnessRear, 15000, 80000),
    finalDrive: savedFinalDrive,
    engineId:
      typeof saved.engineId === 'string' &&
      (saved.engineId === 'stock' || ENGINE_SWAP_CATALOG.some((e) => e.id === saved.engineId))
        ? saved.engineId
        : 'stock',
    turboTier: (safeNum(saved.turboTier, defaults.turboTier, 0, 3) as 0 | 1 | 2 | 3),
    exhaustTier: (safeNum(saved.exhaustTier, defaults.exhaustTier, 0, 2) as 0 | 1 | 2),
    exhaustBurble: typeof saved.exhaustBurble === 'boolean' ? saved.exhaustBurble : defaults.exhaustBurble,
    exhaustShot: typeof saved.exhaustShot === 'boolean' ? saved.exhaustShot : defaults.exhaustShot,
    ecuStage: (safeNum(saved.ecuStage, defaults.ecuStage, 0, 2) as 0 | 1 | 2),
    brakeTier: (safeNum(saved.brakeTier, defaults.brakeTier, 0, 2) as 0 | 1 | 2),
    intercoolerTier: (safeNum(saved.intercoolerTier, defaults.intercoolerTier, 0, 1) as 0 | 1),
    gearboxTier: (safeNum(saved.gearboxTier, defaults.gearboxTier, 0, 1) as 0 | 1),
    gearRatios: savedRatios,
    vinyls: savedVinyls,
    exteriorPaintHex: typeof saved.exteriorPaintHex === 'string' ? saved.exteriorPaintHex : '',
    windowPaintHex: typeof saved.windowPaintHex === 'string' ? saved.windowPaintHex : '',
    wheelStyleId:
      typeof saved.wheelStyleId === 'string' && saved.wheelStyleId.trim()
        ? saved.wheelStyleId
        : 'stock',
    wheelSizeFront: safeNum(saved.wheelSizeFront, 1, 0.74, 1.30),
    wheelSizeRear: safeNum(saved.wheelSizeRear, 1, 0.74, 1.30),
    rimSizeFront: safeNum(saved.rimSizeFront, 1, 0.72, 1.28),
    rimSizeRear: safeNum(saved.rimSizeRear, 1, 0.72, 1.28),
    wheelWidthFront: safeNum(saved.wheelWidthFront, 1, 0.70, 1.50),
    wheelWidthRear: safeNum(saved.wheelWidthRear, 1, 0.70, 1.50),
    wheelPaintHex: typeof saved.wheelPaintHex === 'string' ? saved.wheelPaintHex : '',
    caliperPaintHex: typeof saved.caliperPaintHex === 'string' ? saved.caliperPaintHex : '',
    tireText: typeof saved.tireText === 'string' ? saved.tireText.slice(0, 18) : '',
    tireTextFont:
      saved.tireTextFont === 'Impact' ||
      saved.tireTextFont === 'Oswald' ||
      saved.tireTextFont === 'Racing' ||
      saved.tireTextFont === 'Monospace'
        ? saved.tireTextFont
        : 'Arial',
    tireTextBold: typeof saved.tireTextBold === 'boolean' ? saved.tireTextBold : true,
    tireTextItalic: typeof saved.tireTextItalic === 'boolean' ? saved.tireTextItalic : false,
    tireTextColorHex:
      typeof saved.tireTextColorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(saved.tireTextColorHex)
        ? saved.tireTextColorHex.toUpperCase()
        : '#FFFFFF',
    tireTextSize: safeNum(saved.tireTextSize, 1.0, 0.65, 1.35),
    showSuspensionStruts: false,
  };
}

export function getEffectiveVehicleSpecs(
  car: GarageVehicleSpec,
  previewOverride?: Partial<VehicleUpgradeConfig>,
) {
  const baseUpg = getVehicleUpgradeConfig(car);
  const upg: VehicleUpgradeConfig = previewOverride ? { ...baseUpg, ...previewOverride } : baseUpg;

  const swapMeta =
    upg.engineId !== 'stock'
      ? getEngineUpgradeItemForVehicle(car, upg.engineId)
      : null;

  const carReal = resolveRealWorldCarSpecs({
    name: car.name,
    brand: car.brand,
    modelUrl: car.modelUrl,
    horsepower: car.horsepower,
    weightKg: car.weightKg,
    drivetrain: car.drivetrain,
    engineProfile: car.physics.engineProfile,
  });

  const stockHp = Math.max(car.horsepower, carReal.horsepower);
  const stockNm = Math.max(car.torqueNm ?? 0, carReal.torqueNm);
  const swapTier = getEngineAggressionTier(upg.engineId);
  // Real-world high-tier chassis scaling: keeps BMW M2 CS (523 HP) exact at 850 HP for V8 4.0L Biturbo,
  // while guaranteeing every single swap tier (1..9) delivers a real progressive increase over stock.
  const chassisScale = stockHp > 560 ? 1 + (stockHp - 523) / 1150 : 1;
  const tierFloorHp =
    swapTier > 0 ? Math.round(stockHp + swapTier * Math.max(42, stockHp * 0.075)) : stockHp;
  const tierFloorNm =
    swapTier > 0 ? Math.round(stockNm + swapTier * Math.max(52, stockNm * 0.075)) : stockNm;
  const baseHp = swapMeta
    ? Math.max(Math.round(swapMeta.baseHp * chassisScale), tierFloorHp)
    : stockHp;
  const baseNm = swapMeta
    ? Math.max(Math.round(swapMeta.baseNm * chassisScale), tierFloorNm)
    : stockNm;
  const baseRpm = swapMeta
    ? Math.max(swapMeta.redlineRpm, car.physics.redlineRpm >= 8400 ? car.physics.redlineRpm : swapMeta.redlineRpm)
    : car.physics.redlineRpm;

  const turboHp = upg.turboTier === 3 ? 360 : upg.turboTier === 2 ? 215 : upg.turboTier === 1 ? 110 : 0;
  const turboNm = upg.turboTier === 3 ? 410 : upg.turboTier === 2 ? 250 : upg.turboTier === 1 ? 130 : 0;
  const exhaustHp = (upg.exhaustTier === 2 ? 85 : upg.exhaustTier === 1 ? 42 : 0) + (upg.exhaustShot ? 30 : upg.exhaustBurble ? 18 : 0);
  const exhaustNm = (upg.exhaustTier === 2 ? 92 : upg.exhaustTier === 1 ? 48 : 0) + (upg.exhaustShot ? 38 : upg.exhaustBurble ? 22 : 0);
  const ecuHp = upg.ecuStage >= 2 ? 165 : upg.ecuStage === 1 ? 90 : upg.engineStage * 55;
  const ecuNm = upg.ecuStage >= 2 ? 195 : upg.ecuStage === 1 ? 110 : upg.engineStage * 72;
  const intercoolerHp = upg.intercoolerTier >= 1 ? 68 : 0;
  const intercoolerNm = upg.intercoolerTier >= 1 ? 82 : 0;

  const hp = Math.round(baseHp + turboHp + exhaustHp + ecuHp + intercoolerHp);
  const torqueNm = Math.round(baseNm + turboNm + exhaustNm + ecuNm + intercoolerNm);
  const maxRpm = Math.round(
    baseRpm + (upg.ecuStage >= 2 ? 400 : upg.ecuStage === 1 ? 200 : upg.engineStage * 200),
  );

  const stockSpeed = car.physics.topSpeedKmh || carReal.topSpeedKmh;
  const powerRatio = hp / Math.max(120, stockHp);
  const topSpeedKmh = Math.round(
    clampNum(stockSpeed * Math.pow(powerRatio, 0.28) + upg.exhaustTier * 5 + upg.turboTier * 7 + swapTier * 2, 220, 485),
  );
  const zeroToHundredSec = Number(
    clampNum((car.physics.zeroToHundredSec || carReal.zeroToHundredSec) / Math.pow(powerRatio, 0.36), 1.4, 8.5).toFixed(1),
  );

  const factorySusp = getFactorySuspensionDefaults(car);
  const factoryAvgTravel = (factorySusp.travelFront + factorySusp.travelRear) * 0.5;
  const avgTravelDelta =
    ((upg.suspensionTravelFront + upg.suspensionTravelRear) * 0.5 - factoryAvgTravel);
  const dragCoeff = Number(
    clampNum((car.dragCoeff ?? 0.34) + avgTravelDelta * 0.08, 0.28, 0.42).toFixed(4),
  );
  const tyreGripBonus =
    upg.tyreCompound === 'SEMI-SLICK'
      ? 100
      : upg.tyreCompound === 'SPORT'
        ? 100
        : upg.tyreCompound === 'OFFROAD'
          ? 96
          : 94;
  const camberFrontPenalty = Math.max(0, Math.abs(upg.camberFront) - 3.5) * 0.9;
  const camberRearPenalty = Math.max(0, Math.abs(upg.camberRear) - 3.5) * 0.9;
  const frontBiasPct = Math.round(upg.cogLongitudinal * 100);
  const frontGrip = Math.max(
    80,
    Math.min(100, Math.round(tyreGripBonus - Math.max(0, 50 - frontBiasPct) * 0.2 - camberFrontPenalty)),
  );
  const rearGrip = Math.max(
    80,
    Math.min(100, Math.round(tyreGripBonus - Math.max(0, frontBiasPct - 52) * 0.2 - camberRearPenalty)),
  );

  const brakeForce =
    upg.brakeTier >= 2 ? 2450 : upg.brakeTier === 1 ? 2050 : upg.brakeForce;
  const brakeDesc =
    brakeForce >= 2400
      ? `BREMBO 6-POT (${brakeForce})`
      : brakeForce >= 2000
        ? `SPORT VENTED (${brakeForce})`
        : `${brakeForce}`;

  const swapShiftCap =
    upg.engineId === 'v12_60_twinturbo'
      ? 0.085
      : upg.engineId === 'v10_52_exotic'
        ? 0.092
        : upg.engineId === 'v10_50_racing'
          ? 0.098
          : upg.engineId === 'v8_40_biturbo'
            ? 0.11
            : upg.engineId === 'v8_50_hemi'
              ? 0.124
              : upg.engineId === 'v6_38_supercharged'
                ? 0.131
                : upg.engineId === 'v6_30_twinturbo'
                  ? 0.138
                  : upg.engineId === 'i6_25_twincam'
                    ? 0.152
                    : upg.engineId === 'i4_20_turbo'
                      ? 0.165
                      : upg.shiftTimeSec;
  const rawShift = Math.min(upg.shiftTimeSec, swapShiftCap) - (upg.ecuStage >= 2 ? 0.01 : 0);
  const shiftTimeSec = Number(
    clampNum(upg.gearboxTier >= 1 ? Math.min(rawShift, 0.095) : rawShift, 0.075, 0.35).toFixed(3),
  );
  const shiftDesc =
    shiftTimeSec <= 0.12
      ? `${shiftTimeSec.toFixed(3)}S (RACING)`
      : `${shiftTimeSec.toFixed(3)}S`;

  const vehicleClass =
    hp >= 800
      ? 'S+ / T4'
      : hp >= 650
        ? 'S+'
        : hp >= 500
          ? (car.vehicleClass ?? 'S')
          : hp >= 320
            ? 'T3'
            : 'T2';

  const cgHeightM = clampNum(
    0.34 + upg.cogHeight * 0.32 + upg.engineHeightMm * 0.0005,
    0.32,
    0.72,
  );

  const baseAspiration = swapMeta ? swapMeta.aspiration : (car.aspiration ?? carReal.aspiration);
  const superchargerAggression = computeSuperchargerAggression({
    profile: swapMeta ? swapMeta.soundProfile : car.physics.engineProfile,
    engineId: upg.engineId,
    turboTier: upg.turboTier,
    ecuStage: upg.ecuStage,
    aspiration: baseAspiration,
  });

  const aspiration =
    superchargerAggression > 0 && upg.turboTier > 0
      ? `STAGE ${upg.turboTier} SUPERCHARGER`
      : upg.turboTier === 3
        ? 'TRIPLE TURBO'
        : upg.turboTier === 2
          ? 'TWIN TURBO'
          : upg.turboTier === 1
            ? 'TURBOCHARGED'
            : swapMeta
              ? swapMeta.aspiration
              : upg.engineStage >= 2
                ? 'HIGH BOOST TURBO'
                : (car.aspiration ?? carReal.aspiration);

  const engineSoundProfile: EngineSoundProfile = car.physics.engineProfile;

  const isElectricCar = Boolean(car.physics.isElectric || engineSoundProfile === 'polestar_4_ev');
  const tipCount = getVehicleExhaustTipCount(car);
  const layoutLabel = getExhaustLayoutLabel(tipCount);
  const dynamicExhaustDesc = isElectricCar
    ? 'NO EXHAUST (DUAL MOTOR EV)'
    : tipCount <= 0
      ? 'FACTORY BODY (NO EXHAUST)'
      : upg.exhaustShot
        ? `${layoutLabel} OPEN TITANIUM / SHOTGUN FLAME POP`
        : upg.exhaustBurble
          ? `${layoutLabel} VALVED SPORT / BURBLE & CRACKLE`
          : upg.exhaustTier >= 2
            ? `${layoutLabel} TITANIUM RACE / LARGE FLAME BURST`
            : upg.exhaustTier === 1
              ? `${layoutLabel} DEEP VALVED ROAR / CRACKLE POP`
              : swapMeta
                ? `${layoutLabel} ${swapMeta.exhaustDesc}`
                : upg.ecuStage >= 2
                  ? `${layoutLabel} STAGE 3 CRACKLE / FLAME POP MAP`
                  : `FACTORY ${layoutLabel} SPORT EXHAUST`;

  const exhaustFlameIntensity =
    isElectricCar || tipCount <= 0
      ? 0
      : clampNum(
          1.0 +
            upg.exhaustTier * 0.35 +
            (upg.exhaustShot ? 0.5 : upg.exhaustBurble ? 0.25 : 0) +
            upg.turboTier * 0.18 +
            (upg.ecuStage >= 2 ? 0.35 : 0) +
            ((swapMeta?.flameTier ?? 1) - 1) * 0.2,
          1.0,
          2.6,
        );

  const tyreDesc =
    upg.tyreCompound === 'SPORT'
      ? 'SPORT (DRAG COMPOUND)'
      : upg.tyreCompound === 'SEMI-SLICK'
        ? 'SEMI-SLICK (R-COMPOUND)'
        : upg.tyreCompound === 'OFFROAD'
          ? 'OFFROAD (ALL-TERRAIN)'
          : 'TOURING (STREET)';

  const swapSoundProfile: EngineSoundProfile = swapMeta
    ? swapMeta.soundProfile
    : car.physics.engineProfile;
  const swapAudioClips: VehicleAudioClips = swapMeta
    ? (ENGINE_SOUND_PACKS[swapMeta.soundProfile]?.clips ?? car.physics.audioClips)
    : car.physics.audioClips;
  const effectiveEngineLayout: EngineLayoutShape | null = swapMeta ? swapMeta.layout : null;
  const effectiveEngineCoverHex: string | null = swapMeta ? swapMeta.coverHex : null;
  const effectiveEngineAccentHex: string | null = swapMeta ? swapMeta.accentHex : null;
  const effectiveEngineName: string | null = swapMeta
    ? `${swapMeta.titleTop} ${swapMeta.titleBottom}`.trim()
    : null;

  return {
    upgrade: upg,
    horsepower: hp,
    torqueNm,
    maxRpm,
    topSpeedKmh,
    zeroToHundredSec,
    tyreType: upg.tyreCompound,
    tyreDesc,
    gears: upg.gearCount,
    dragCoeff,
    drivetrain: car.drivetrain,
    brakeForce,
    brakeDesc,
    shiftTimeSec,
    shiftDesc,
    aspiration,
    vehicleClass,
    mileageKm: car.mileageKm ?? 0.0,
    frontGrip,
    rearGrip,
    cgHeightM,
    engineSoundProfile,
    swapSoundProfile,
    swapAudioClips,
    superchargerAggression,
    effectiveEngineLayout,
    effectiveEngineCoverHex,
    effectiveEngineAccentHex,
    effectiveEngineName,
    dynamicExhaustDesc,
    exhaustFlameIntensity,
  };
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function updateVehicleUpgrade(
  vehicleId: string,
  patch: Partial<VehicleUpgradeConfig>,
): GarageVehicleSpec | null {
  hydrateState();
  const prev = state.upgradeOverrides?.[vehicleId] ?? {};
  state = {
    ...state,
    upgradeOverrides: {
      ...state.upgradeOverrides,
      [vehicleId]: {
        ...prev,
        ...patch,
      },
    },
  };
  persistState();
  emit();
  return getAllCatalogRaw().find((c) => c.id === vehicleId) ?? null;
}

export function resetVehicleUpgradeCategory(
  car: GarageVehicleSpec,
  category:
    | 'suspension'
    | 'cog'
    | 'gearbox'
    | 'tuning'
    | 'tuning_engine'
    | 'tuning_other'
    | 'exterior'
    | 'wheel_size',
): void {
  const d = createDefaultVehicleUpgradeConfig(car);
  if (category === 'suspension') {
    updateVehicleUpgrade(car.id, {
      suspensionTravelFront: d.suspensionTravelFront,
      suspensionTravelRear: d.suspensionTravelRear,
      suspensionStiffnessFront: d.suspensionStiffnessFront,
      suspensionStiffnessRear: d.suspensionStiffnessRear,
      camberFront: d.camberFront,
      camberRear: d.camberRear,
      offsetFront: d.offsetFront,
      offsetRear: d.offsetRear,
      steeringMaxAngle: d.steeringMaxAngle,
      showSuspensionStruts: d.showSuspensionStruts,
    });
  } else if (category === 'cog') {
    updateVehicleUpgrade(car.id, {
      cogLongitudinal: d.cogLongitudinal,
      cogHeight: d.cogHeight,
    });
  } else if (category === 'gearbox') {
    updateVehicleUpgrade(car.id, {
      gearCount: d.gearCount,
      shiftTimeSec: d.shiftTimeSec,
      finalDrive: d.finalDrive,
      gearRatios: [...d.gearRatios],
    });
  } else if (category === 'tuning_engine') {
    updateVehicleUpgrade(car.id, {
      engineId: d.engineId,
      engineStage: d.engineStage,
      engineHeightMm: d.engineHeightMm,
    });
  } else if (category === 'tuning_other') {
    updateVehicleUpgrade(car.id, {
      turboTier: d.turboTier,
      exhaustTier: d.exhaustTier,
      exhaustBurble: d.exhaustBurble,
      exhaustShot: d.exhaustShot,
      ecuStage: d.ecuStage,
      brakeTier: d.brakeTier,
      brakeForce: d.brakeForce,
      intercoolerTier: d.intercoolerTier,
      gearboxTier: d.gearboxTier,
      shiftTimeSec: d.shiftTimeSec,
      tyreCompound: d.tyreCompound,
    });
  } else if (category === 'tuning') {
    updateVehicleUpgrade(car.id, {
      engineId: d.engineId,
      turboTier: d.turboTier,
      exhaustTier: d.exhaustTier,
      exhaustBurble: d.exhaustBurble,
      exhaustShot: d.exhaustShot,
      ecuStage: d.ecuStage,
      brakeTier: d.brakeTier,
      brakeForce: d.brakeForce,
      intercoolerTier: d.intercoolerTier,
      gearboxTier: d.gearboxTier,
      shiftTimeSec: d.shiftTimeSec,
      tyreCompound: d.tyreCompound,
      engineStage: d.engineStage,
      engineHeightMm: d.engineHeightMm,
    });
  } else if (category === 'wheel_size') {
    updateVehicleUpgrade(car.id, {
      wheelSizeFront: 1,
      wheelSizeRear: 1,
      rimSizeFront: 1,
      rimSizeRear: 1,
      wheelWidthFront: 1,
      wheelWidthRear: 1,
    });
  } else if (category === 'exterior') {
    updateVehicleUpgrade(car.id, {
      exteriorFinish: d.exteriorFinish,
      exteriorPaintHex: '',
      windowPaintHex: '',
      wheelStyleId: 'stock',
      wheelSizeFront: 1,
      wheelSizeRear: 1,
      rimSizeFront: 1,
      rimSizeRear: 1,
      wheelWidthFront: 1,
      wheelWidthRear: 1,
      wheelPaintHex: '',
      caliperPaintHex: '',
      tireText: '',
      tireTextFont: 'Arial',
      tireTextBold: true,
      tireTextItalic: false,
      tireTextColorHex: '#FFFFFF',
      tireTextSize: 1.0,
      vinyls: [],
    });
  }
}

export function toggleFavoriteVinylShape(shapeId: string): void {
  hydrateState();
  const cur = state.favoriteVinylIds || [];
  const next = cur.includes(shapeId)
    ? cur.filter((id) => id !== shapeId)
    : [...cur, shapeId];
  state = {
    ...state,
    favoriteVinylIds: next,
  };
  persistState();
  emit();
}

export function applyNewAccountStarterGarage(): void {
  hydrated = true;
  state = createNewAccountStarterGarageSnapshot();
  persistState(true);
  emit();
}

export function exportGarageStateSnapshot(): PersistedGarageCarsState {
  hydrateState();
  return structuredClone(state);
}

export function importGarageStateSnapshot(raw: unknown): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  hydrated = true;
  const { next } = sanitizePersistedGarageState(raw as Partial<PersistedGarageCarsState>);
  state = next;
  persistState(true);
  emit();
}

export function subscribeGarageVehicles(cb: () => void): () => void {
  hydrateState();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export interface VehicleExchangePayload {
  carId: string;
  name: string;
  brand: string;
  modelUrl: string;
  thumbnailUrl?: string;
  isCustomLink: boolean;
  horsepower: number;
  torqueNm: number;
  weightKg: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  engineProfile?: EngineSoundProfile;
  paintHex: string;
  exteriorFinish: string;
  vinylCount: number;
  modCount: number;
  upgradePatch: Partial<VehicleUpgradeConfig>;
}

function isSafeModelUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') && !trimmed.startsWith('//')
  );
}

export function countVehicleModifications(upg: Partial<VehicleUpgradeConfig>): number {
  let count = 0;
  if (upg.engineId && upg.engineId !== 'stock') count++;
  if ((upg.turboTier ?? 0) > 0) count++;
  if ((upg.exhaustTier ?? 0) > 0) count++;
  if (upg.exhaustBurble) count++;
  if (upg.exhaustShot) count++;
  if ((upg.ecuStage ?? 0) > 0) count++;
  if ((upg.brakeTier ?? 0) > 0) count++;
  if ((upg.intercoolerTier ?? 0) > 0) count++;
  if ((upg.gearboxTier ?? 0) > 0) count++;
  if ((upg.engineStage ?? 0) > 0) count++;
  if (upg.wheelStyleId && upg.wheelStyleId !== 'stock') count++;
  if (upg.windowPaintHex) count++;
  if (upg.wheelPaintHex) count++;
  if (upg.caliperPaintHex) count++;
  if (upg.tireText) count++;
  return count;
}

export function buildVehicleExchangePayload(
  car: GarageVehicleSpec = getSelectedVehicleSpec(),
): VehicleExchangePayload {
  hydrateState();
  const upg = getVehicleUpgradeConfig(car);
  const eff = getEffectiveVehicleSpecs(car);
  const upgradePatch: Partial<VehicleUpgradeConfig> = {
    engineId: upg.engineId,
    turboTier: upg.turboTier,
    exhaustTier: upg.exhaustTier,
    exhaustBurble: upg.exhaustBurble,
    exhaustShot: upg.exhaustShot,
    ecuStage: upg.ecuStage,
    brakeTier: upg.brakeTier,
    intercoolerTier: upg.intercoolerTier,
    gearboxTier: upg.gearboxTier,
    engineStage: upg.engineStage,
    gearCount: upg.gearCount,
    shiftTimeSec: upg.shiftTimeSec,
    finalDrive: upg.finalDrive,
    brakeForce: upg.brakeForce,
    tyreCompound: upg.tyreCompound,
    exteriorFinish: upg.exteriorFinish,
    exteriorPaintHex: upg.exteriorPaintHex,
    windowPaintHex: upg.windowPaintHex,
    wheelStyleId: upg.wheelStyleId,
    wheelPaintHex: upg.wheelPaintHex,
    caliperPaintHex: upg.caliperPaintHex,
    tireText: upg.tireText,
  };
  return {
    carId: car.id,
    name: car.name.slice(0, 48),
    brand: car.brand.slice(0, 32),
    modelUrl: car.modelUrl,
    thumbnailUrl: car.thumbnailUrl && isSafeModelUrl(car.thumbnailUrl) ? car.thumbnailUrl : undefined,
    isCustomLink: Boolean(car.isCustomLink),
    horsepower: eff.horsepower,
    torqueNm: eff.torqueNm,
    weightKg: Math.max(700, Math.min(4500, Math.round(car.weightKg))),
    drivetrain: car.drivetrain,
    engineProfile: car.physics.engineProfile,
    paintHex: upg.exteriorPaintHex || '',
    exteriorFinish: upg.exteriorFinish || 'Metallic',
    vinylCount: Array.isArray(upg.vinyls) ? upg.vinyls.length : 0,
    modCount: countVehicleModifications(upg),
    upgradePatch,
  };
}

export function sanitizeVehicleExchangePayload(raw: unknown): VehicleExchangePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.carId !== 'string' || !o.carId.trim()) return null;
  if (typeof o.name !== 'string' || !o.name.trim()) return null;
  if (typeof o.modelUrl !== 'string' || !isSafeModelUrl(o.modelUrl)) return null;
  const dt = o.drivetrain === 'FWD' || o.drivetrain === 'AWD' || o.drivetrain === 'RWD' ? o.drivetrain : 'RWD';
  const patchRaw = o.upgradePatch && typeof o.upgradePatch === 'object' ? (o.upgradePatch as Record<string, unknown>) : {};
  const hexOk = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : '');
  const tier = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
  const upgradePatch: Partial<VehicleUpgradeConfig> = {
    turboTier: tier(patchRaw.turboTier, 3) as 0 | 1 | 2 | 3,
    exhaustTier: tier(patchRaw.exhaustTier, 2) as 0 | 1 | 2,
    exhaustBurble: Boolean(patchRaw.exhaustBurble),
    exhaustShot: Boolean(patchRaw.exhaustShot),
    ecuStage: tier(patchRaw.ecuStage, 2) as 0 | 1 | 2,
    brakeTier: tier(patchRaw.brakeTier, 2) as 0 | 1 | 2,
    intercoolerTier: tier(patchRaw.intercoolerTier, 1) as 0 | 1,
    gearboxTier: tier(patchRaw.gearboxTier, 1) as 0 | 1,
    engineStage: tier(patchRaw.engineStage, 3) as 0 | 1 | 2 | 3,
    exteriorFinish:
      typeof patchRaw.exteriorFinish === 'string' && patchRaw.exteriorFinish.trim()
        ? patchRaw.exteriorFinish.trim().slice(0, 24)
        : 'Metallic',
    exteriorPaintHex: hexOk(patchRaw.exteriorPaintHex),
    windowPaintHex: hexOk(patchRaw.windowPaintHex),
    wheelPaintHex: hexOk(patchRaw.wheelPaintHex),
    caliperPaintHex: hexOk(patchRaw.caliperPaintHex),
    tireText: typeof patchRaw.tireText === 'string' ? patchRaw.tireText.slice(0, 18) : '',
  };
  if (typeof patchRaw.engineId === 'string' && patchRaw.engineId.trim()) {
    upgradePatch.engineId = patchRaw.engineId.trim().slice(0, 32) as EngineSwapId;
  }
  if (typeof patchRaw.wheelStyleId === 'string' && patchRaw.wheelStyleId.trim()) {
    upgradePatch.wheelStyleId = patchRaw.wheelStyleId.trim().slice(0, 32);
  }
  return {
    carId: o.carId.trim().slice(0, 64),
    name: o.name.trim().slice(0, 48),
    brand: typeof o.brand === 'string' && o.brand.trim() ? o.brand.trim().slice(0, 32) : 'Custom',
    modelUrl: o.modelUrl.trim().slice(0, 320),
    thumbnailUrl: typeof o.thumbnailUrl === 'string' && isSafeModelUrl(o.thumbnailUrl) ? o.thumbnailUrl.trim() : undefined,
    isCustomLink: Boolean(o.isCustomLink),
    horsepower: typeof o.horsepower === 'number' && Number.isFinite(o.horsepower) ? Math.max(60, Math.min(3500, Math.round(o.horsepower))) : 250,
    torqueNm: typeof o.torqueNm === 'number' && Number.isFinite(o.torqueNm) ? Math.max(60, Math.min(3500, Math.round(o.torqueNm))) : 300,
    weightKg: typeof o.weightKg === 'number' && Number.isFinite(o.weightKg) ? Math.max(700, Math.min(4500, Math.round(o.weightKg))) : 1450,
    drivetrain: dt,
    engineProfile: typeof o.engineProfile === 'string' && o.engineProfile in ENGINE_SOUND_PACKS ? (o.engineProfile as EngineSoundProfile) : undefined,
    paintHex: hexOk(o.paintHex),
    exteriorFinish: typeof o.exteriorFinish === 'string' && o.exteriorFinish.trim() ? o.exteriorFinish.trim().slice(0, 24) : 'Metallic',
    vinylCount: typeof o.vinylCount === 'number' && Number.isFinite(o.vinylCount) ? Math.max(0, Math.min(200, Math.round(o.vinylCount))) : 0,
    modCount: typeof o.modCount === 'number' && Number.isFinite(o.modCount) ? Math.max(0, Math.min(99, Math.round(o.modCount))) : 0,
    upgradePatch,
  };
}

export function receiveExchangedVehicle(payload: VehicleExchangePayload): GarageVehicleSpec | null {
  hydrateState();
  const safe = sanitizeVehicleExchangePayload(payload);
  if (!safe) return null;

  let targetSpec = getAllCatalogRaw().find((c) => c.id === safe.carId) ?? null;
  if (!targetSpec && safe.isCustomLink) {
    targetSpec =
      state.customCars.find((c) => c.modelUrl === safe.modelUrl) ??
      addCustomVehicleByUrl({
        modelUrl: safe.modelUrl,
        name: safe.name,
        brand: safe.brand,
        drivetrain: safe.drivetrain,
        horsepower: safe.horsepower,
        weightKg: safe.weightKg,
        engineProfile: safe.engineProfile,
      });
  }
  if (!targetSpec) {
    targetSpec = getAllCatalogRaw().find((c) => c.modelUrl === safe.modelUrl) ?? null;
  }
  if (!targetSpec) return null;

  const targetId = targetSpec.id;
  if (!state.ownedIds.includes(targetId)) {
    state = {
      ...state,
      ownedIds: [...state.ownedIds, targetId],
      selectedOwnedId: targetId,
    };
  } else {
    state = {
      ...state,
      selectedOwnedId: targetId,
    };
  }

  const prev = state.upgradeOverrides?.[targetId] ?? {};
  state = {
    ...state,
    upgradeOverrides: {
      ...state.upgradeOverrides,
      [targetId]: {
        ...prev,
        ...safe.upgradePatch,
        exteriorPaintHex: safe.paintHex || safe.upgradePatch.exteriorPaintHex || '',
      },
    },
  };
  persistState(true);
  emit();
  return getAllCatalogRaw().find((c) => c.id === targetId) ?? targetSpec;
}

