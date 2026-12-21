import React, { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import {
  getModularAccessory,
  getModularGarment,
  type ModularAccessoryOption,
  type ModularAnimOption,
  type ModularFacePreset,
  type ModularGarmentOption,
  type ModularHairPreset,
  type ModularOutfitPack,
} from '../world/modularCatalog';
import {
  subscribeModularExternalThumb,
  subscribeModularGarmentThumb,
  subscribeModularHairThumb,
} from '../world/modularThumbRenderer';

export const ModularGarmentThumb: React.FC<{ item: ModularGarmentOption }> = ({ item }) => {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    setUri(null);
    if (item.kind === 'none') return;
    return subscribeModularGarmentThumb(item, setUri);
  }, [item.id, item.kind, item.primaryColor]);

  if (item.kind === 'none') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black/25">
        <Ban className="w-6 h-6 text-white/45" />
      </div>
    );
  }
  if (uri) {
    return <img src={uri} alt={item.shortLabel} className="w-full h-full object-contain p-1 drop-shadow" />;
  }
  const stroke = 'rgba(255,255,255,0.28)';
  return (
    <div className="w-full h-full flex items-center justify-center">
      <svg viewBox="0 0 64 64" className="w-11 h-11 opacity-90 drop-shadow">
        {item.category === 'shoes' ? (
          <path
            d={item.ccId === 'boots'
              ? 'M18 14h14v22l14 6c4 2 5 6 4 10H14V40l4-4V14z'
              : 'M12 36l8-12 8 6c5 3 13 3 22 7 3 1 5 4 4 8H10v-5l2-4z'}
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.category === 'bottoms' ? (
          <path
            d={item.ccId === 'skirt'
              ? 'M18 12h28l8 38H10L18 12z'
              : item.ccId === 'shorts'
                ? 'M16 12h32l4 24H36l-4-12-4 12H12l4-24z'
                : 'M18 10h28l4 44H36l-4-26-4 26H14l4-44z'}
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.ccId === 'dress' ? (
          <path
            d="M22 10h20l6 18 6 24H10l6-24 6-18z"
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.category === 'outerwear' ? (
          <path
            d="M18 10l-12 10 6 12 6-4v26h28V28l6 4 6-12-12-10-8 6-6 20-6-20-8-6z"
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M20 10L6 20l6 12 8-5v27h24V27l8 5 6-12-14-10c-3 4-9 6-12 6s-9-2-12-6z"
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
};

export const ModularAccessoryThumb: React.FC<{ item: ModularAccessoryOption }> = ({ item }) => {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    setUri(null);
    if (item.id === 'none' || !item.model) return;
    return subscribeModularExternalThumb(`a:${item.id}`, item.model, item.category, setUri);
  }, [item.id]);

  if (item.id === 'none') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black/25">
        <Ban className="w-6 h-6 text-white/45" />
      </div>
    );
  }
  if (uri) {
    return <img src={uri} alt={item.shortLabel} className="w-full h-full object-contain p-1 drop-shadow" />;
  }
  const stroke = 'rgba(255,255,255,0.32)';
  return (
    <div className="w-full h-full flex items-center justify-center">
      <svg viewBox="0 0 64 64" className="w-10 h-10 opacity-90 drop-shadow">
        {item.category === 'hats' ? (
          <path
            d={item.style === 'full_helmet' || item.style === 'flight_helmet'
              ? 'M12 34c0-13 9-22 20-22s20 9 20 22c0 8-5 14-14 16l-6-10h14c-1-6-6-10-14-10-8 0-14 5-16 14-3-3-4-6-4-10z'
              : 'M14 34c0-12 8-18 18-18s18 6 18 18l8 4v4H6v-4l8-4z'}
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.category === 'glasses' ? (
          <path
            d="M8 26h19v10c0 5-4 8-9 8s-10-3-10-8V26zm29 0h19v10c0 5-5 8-10 8s-9-3-9-8V26zm-10 2h10"
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.category === 'bags' ? (
          <path
            d="M24 14h16v6H24v-6zm-8 6h32a4 4 0 014 4v26a4 4 0 01-4 4H16a4 4 0 01-4-4V24a4 4 0 014-4zm6 14h20"
            fill={item.primaryColor}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ) : item.category === 'watches' ? (
          <>
            <rect x="25" y="6" width="14" height="52" rx="3" fill="#2c3038" stroke={stroke} strokeWidth="2" />
            <circle cx="32" cy="32" r="13" fill={item.primaryColor} stroke={stroke} strokeWidth="2" />
            <path d="M32 24v8l5 4" stroke="#111" strokeWidth="2" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <circle cx="32" cy="32" r="18" fill={item.primaryColor} stroke={stroke} strokeWidth="2" />
        )}
      </svg>
    </div>
  );
};

export const ModularHairThumb: React.FC<{ hair: ModularHairPreset; color: string }> = ({ hair, color }) => {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    setUri(null);
    if (hair.hairFileId === 'none') return;
    return subscribeModularHairThumb(hair.hairFileId, color, setUri);
  }, [hair.hairFileId, color]);

  if (hair.hairFileId === 'none') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black/25">
        <Ban className="w-6 h-6 text-white/45" />
      </div>
    );
  }
  if (uri) {
    return <img src={uri} alt={hair.label} className="w-full h-full object-contain p-1 drop-shadow" />;
  }
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-9 h-9 rounded-full border border-white/20" style={{ background: color }} />
    </div>
  );
};

export const ModularFaceThumb: React.FC<{ face: ModularFacePreset }> = ({ face }) => {
  const [hairUri, setHairUri] = useState<string | null>(null);
  useEffect(() => {
    setHairUri(null);
    return subscribeModularHairThumb(face.hairStyleId, face.hairColor, setHairUri);
  }, [face.hairStyleId, face.hairColor]);

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-b from-black/15 to-black/45">
      {/* Stylized head bust matching skin + iris + real 3D hair preview */}
      <div className="relative w-12 h-14 flex flex-col items-center justify-center">
        <div
          className="w-9 h-10 rounded-[46%_46%_48%_48%] shadow-md border border-white/10"
          style={{ background: `radial-gradient(circle at 42% 35%, ${face.skinHex}, #140c08 160%)` }}
        />
        {hairUri && (
          <img
            src={hairUri}
            alt=""
            className="absolute -top-2 left-1/2 -translate-x-1/2 w-12 h-12 object-contain pointer-events-none"
          />
        )}
        <div className="flex gap-2 absolute top-6">
          <span className="w-1.5 h-1.5 rounded-full border border-black/40" style={{ background: face.eyeHex }} />
          <span className="w-1.5 h-1.5 rounded-full border border-black/40" style={{ background: face.eyeHex }} />
        </div>
      </div>
    </div>
  );
};

/** Crisp CPM-style silhouette figure pose thumbnail (matching IMG_6483 including seated figure!) */
export const ModularAnimThumb: React.FC<{ anim: ModularAnimOption }> = ({ anim }) => {
  const isWhite = anim.thumbTint === 'white';
  const fill = isWhite ? '#f3f4f6' : '#c62828';
  const stroke = isWhite ? '#1f2328' : '#2b0f12';
  const isSit = anim.category === 'sit' || anim.clipName.startsWith('sit');
  const isWave = anim.clipName === 'wave';
  const isCheer = anim.clipName === 'cheer';
  const isRun = anim.category === 'run';
  const isWalk = anim.category === 'walk';
  const isCross = anim.clipName === 'arms_crossed';
  const isHips = anim.clipName === 'hands_on_hips';
  const isPhone = anim.category === 'phone';
  const isSalute = anim.clipName === 'salute';
  const isThink = anim.clipName === 'think';

  return (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#2f3238]/60 to-[#18191d]/80">
      <svg viewBox="0 0 64 76" className="w-12 h-14 drop-shadow">
        {isSit ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.2">
            {/* Simple chair stool silhouette */}
            <rect x="18" y="45" width="22" height="3.5" rx="1.5" fill="#4b5563" stroke="none" />
            <line x1="21" y1="48" x2="21" y2="66" stroke="#4b5563" strokeWidth="2.5" />
            <line x1="36" y1="48" x2="36" y2="66" stroke="#4b5563" strokeWidth="2.5" />
            {/* Seated human */}
            <circle cx="26" cy="17" r="5.5" />
            <path d="M22 24h9l2 20H22z" />
            {/* Thighs forward + calves straight down */}
            <path d="M24 41h19l2 5H24z" />
            <path d="M40 43h5v22h-5z" />
            {/* Arm resting on thigh */}
            <path d="M29 27l7 10 6 2-1 4-8-2-7-11z" />
          </g>
        ) : isCheer ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="32" cy="15" r="5.2" />
            <path d="M26 22h12l1.5 22h-15z" />
            <path d="M26 24L15 8l4-2.5 9 15z" />
            <path d="M38 24L49 8l-4-2.5-9 15z" />
            <path d="M26 44h5.5l-2 26h-5z" />
            <path d="M32.5 44H38l1.5 26h-5z" />
          </g>
        ) : isWave ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="31" cy="15" r="5.2" />
            <path d="M25 22h12l1.5 22h-15z" />
            <path d="M25 24l-5 19 4 1 5-17z" />
            <path d="M37 24l12-13 3.5 3-11 14z" />
            <path d="M25 44h5.5l-1 26h-5z" />
            <path d="M31.5 44H37l1.5 26h-5z" />
          </g>
        ) : isRun ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="37" cy="14" r="5" />
            <path d="M28 21h12l-4 22H24z" />
            <path d="M38 23l11 9-3 3.5-9-8z" />
            <path d="M28 23l-12 6 2 4 10-5z" />
            <path d="M27 42l16 10-3 4-15-9z" />
            <path d="M24 42l-9 22 4.5 2 9-22z" />
          </g>
        ) : isWalk ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="33" cy="14" r="5.2" />
            <path d="M27 21h12l-1 22H27z" />
            <path d="M27 24l-7 17 3.8 1.5 6-16z" />
            <path d="M39 24l8 16-3.8 1.8-7-15z" />
            <path d="M28 43l-7 25 4.8 1.5 6.5-25z" />
            <path d="M34 43l9 25-4.8 1.5-8.5-25z" />
          </g>
        ) : isHips ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="32" cy="14" r="5.2" />
            <path d="M26 21h12l1.5 22h-15z" />
            <path d="M26 23l-9 10 9 7 2-3.5-5.5-4.2 5.5-6z" />
            <path d="M38 23l9 10-9 7-2-3.5 5.5-4.2-5.5-6z" />
            <path d="M25.5 43H31l-1 26h-5z" />
            <path d="M33 43h5.5l1 26h-5z" />
          </g>
        ) : isCross ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="32" cy="14" r="5.2" />
            <path d="M25.5 21h13l1 22h-15z" />
            <rect x="21" y="29" width="22" height="5" rx="2.5" />
            <path d="M25.5 43H31l-1 26h-5z" />
            <path d="M33 43h5.5l1 26h-5z" />
          </g>
        ) : isPhone || isSalute || isThink ? (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="32" cy="14" r="5.2" />
            <path d="M26 21h12l1 22h-14z" />
            <path d="M26 24l-5 19 4 1 4-17z" />
            <path d="M38 24l6 8-7-10-3 2 5 9-6-3-2 3.5 8 4z" />
            <path d="M26 43h5.5l-0.5 26h-5z" />
            <path d="M32.5 43H38l0.5 26h-5z" />
          </g>
        ) : (
          <g fill={fill} stroke={stroke} strokeWidth="1.1">
            <circle cx="32" cy="14" r="5.2" />
            <path d="M26 21h12l1 22h-14z" />
            <path d="M26 24l-4.5 21 3.8 1 4-19z" />
            <path d="M38 24l4.5 21-3.8 1-4-19z" />
            <path d="M26 43h5.5l-0.5 26h-5z" />
            <path d="M32.5 43H38l0.5 26h-5z" />
          </g>
        )}
      </svg>
    </div>
  );
};

/** Real layered outfit preview card for PACKS tab (no flat colored dots!) */
export const ModularPackThumb: React.FC<{ pack: ModularOutfitPack }> = ({ pack }) => {
  const c = pack.config;
  const top = getModularGarment('tops', c.topId ?? 'none');
  const outer = getModularGarment('outerwear', c.outerwearId ?? 'none');
  const bot = getModularGarment('bottoms', c.bottomId ?? 'none');
  const shoe = getModularGarment('shoes', c.footwearId ?? 'none');
  const hat = getModularAccessory('hats', c.hatId ?? 'none');

  const jacketColor = outer.id !== 'none' ? outer.primaryColor : null;
  const shirtColor = top.id !== 'none' ? top.primaryColor : '#d0b098';
  const botColor = bot.id !== 'none' ? bot.primaryColor : (top.ccId === 'dress' ? top.primaryColor : '#2e2f36');
  const isSkirt = bot.ccId === 'skirt' || top.ccId === 'dress';
  const shoeColor = shoe.id !== 'none' ? shoe.primaryColor : '#3a3430';

  return (
    <div className="w-14 h-16 shrink-0 rounded-md bg-gradient-to-b from-black/30 to-black/55 border border-white/10 flex items-center justify-center overflow-hidden">
      <svg viewBox="0 0 56 72" className="w-12 h-15 drop-shadow">
        {hat.id !== 'none' && (
          <path d="M18 11c0-5 20-5 20 0h4v3H14v-3z" fill={hat.primaryColor} stroke="rgba(255,255,255,0.2)" strokeWidth="0.6" />
        )}
        <circle cx="28" cy="14" r="5" fill="#d8b296" />
        {/* Top / dress */}
        <path
          d={top.ccId === 'dress' ? 'M19 21h18l4 28H15z' : 'M18 21h20l2 18H16z'}
          fill={shirtColor}
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.7"
        />
        {/* Outerwear lapels / coat overlay */}
        {jacketColor && (
          <>
            <path d="M15 21h10l-1 22H14z" fill={jacketColor} stroke="rgba(255,255,255,0.15)" strokeWidth="0.6" />
            <path d="M31 21h10l1 22H32z" fill={jacketColor} stroke="rgba(255,255,255,0.15)" strokeWidth="0.6" />
          </>
        )}
        {/* Bottoms (real flared skirt vs pants/shorts!) */}
        {top.ccId !== 'dress' && (
          isSkirt ? (
            <path d="M19 39h18l5 16H14z" fill={botColor} stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" />
          ) : (
            <>
              <path d="M19 39h8.5l-1 21H18z" fill={botColor} stroke="rgba(255,255,255,0.15)" strokeWidth="0.7" />
              <path d="M28.5 39H37l1 21h-8.5z" fill={botColor} stroke="rgba(255,255,255,0.15)" strokeWidth="0.7" />
            </>
          )
        )}
        {/* Shoes / Boots */}
        <rect x="17" y="61" width="9" height="5" rx="2" fill={shoeColor} />
        <rect x="30" y="61" width="9" height="5" rx="2" fill={shoeColor} />
      </svg>
    </div>
  );
};
