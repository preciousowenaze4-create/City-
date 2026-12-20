import React from 'react';
import {
  formatPedLabel,
  getPedThumbnailDataUri,
} from '../world/driverAvatars';
import type {
  AnimationCatalogItem,
  BodyBuildItem,
  FacialStyleItem,
  HairStyleRecipe,
  OutfitPackItem,
  PedHeadCatalogItem,
  SkinTonePreset,
  WardrobeItem,
} from '../world/wardrobeCatalog';

export const WardrobeItemThumb: React.FC<{ item: WardrobeItem }> = ({ item }) => {
  const { category, style, primaryColor, secondaryColor, accentColor, pattern, badgeText } = item;

  if (style === 'none') {
    return (
      <svg viewBox="0 0 64 64" className="h-11 w-11 opacity-75">
        <circle cx="32" cy="32" r="18" fill="none" stroke="#9ca3af" strokeWidth="2.5" strokeDasharray="4 3" />
        <path d="M22 42L42 22" stroke="#9ca3af" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (category === 'hats') {
    if (style === 'full_helmet' || style === 'mx_open') {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <path d="M14 38c0-13 8-22 20-22 11 0 18 8 18 20v6c0 3-2 5-5 5H20c-4 0-6-3-6-9z" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
          <path d="M32 25h17c1 4 1 8-1 11H33c-3 0-5-2-5-6s2-5 4-5z" fill="#18263a" stroke={accentColor} strokeWidth="1.4" />
          <path d="M22 18c6-1 12-1 17 2" stroke={accentColor} strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </svg>
      );
    }
    if (style === 'cowboy') {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <path d="M20 34l3-15c2-3 16-3 18 0l3 15z" fill={primaryColor} stroke="#111" strokeWidth="1.4" />
          <path d="M8 35c8 5 40 5 48 0-6 7-15 9-24 9s-18-2-24-9z" fill={primaryColor} stroke="#111" strokeWidth="1.4" />
          <rect x="20" y="31" width="24" height="3" fill={accentColor} />
        </svg>
      );
    }
    if (style === 'keffiyeh') {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <path d="M16 48l5-26c2-6 20-6 22 0l5 26-10-4-6 4-6-4z" fill="#f3f1ed" stroke={primaryColor} strokeWidth="2" />
          <ellipse cx="32" cy="21" rx="11" ry="3.5" fill="#151518" stroke={accentColor} strokeWidth="1" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path d="M14 38c0-11 8-19 18-19s18 8 18 19H14z" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
        <path d="M14 38h38c3 0 5 2 3 4H12c-1 0-1-4 2-4z" fill={secondaryColor} stroke="#111" strokeWidth="1.3" />
        {badgeText && (
          <text x="32" y="32" fontSize="8" fontWeight="800" textAnchor="middle" fill={accentColor}>
            {badgeText.slice(0, 4)}
          </text>
        )}
      </svg>
    );
  }

  if (category === 'glasses') {
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <rect x="8" y="24" width="20" height="14" rx={style === 'round' ? 10 : 3} fill={primaryColor} stroke={accentColor} strokeWidth="2.4" />
        <rect x="36" y="24" width="20" height="14" rx={style === 'round' ? 10 : 3} fill={primaryColor} stroke={accentColor} strokeWidth="2.4" />
        <path d="M28 29h8" stroke={accentColor} strokeWidth="2.4" />
        <path d="M12 27l6 6" stroke="rgba(255,255,255,0.45)" strokeWidth="2" strokeLinecap="round" />
        <path d="M40 27l6 6" stroke="rgba(255,255,255,0.45)" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (category === 'masks') {
    if (style === 'chain') {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <path d="M16 20c0 16 7 26 16 26s16-10 16-26" fill="none" stroke={primaryColor} strokeWidth="6" strokeDasharray="5 2" strokeLinecap="round" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path d="M12 22h40l-4 14-16 14-16-14z" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
        {pattern === 'paisley' && (
          <>
            <circle cx="26" cy="30" r="2.2" fill={accentColor} />
            <circle cx="38" cy="30" r="2.2" fill={accentColor} />
            <circle cx="32" cy="38" r="2.2" fill={accentColor} />
          </>
        )}
      </svg>
    );
  }

  if (category === 'shirts') {
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path d="M20 14l5-3h14l5 3 11 9-6 10-7-4v22H22V29l-7 4-6-10z" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
        {(pattern === 'raglan' || style === 'varsity') && (
          <>
            <path d="M20 14l-11 9 6 10 7-4V21z" fill={secondaryColor} />
            <path d="M44 14l11 9-6 10-7-4V21z" fill={secondaryColor} />
          </>
        )}
        {pattern === 'stripe' && <rect x="30" y="13" width="4" height="38" fill={accentColor} />}
        {pattern === 'hivis' && (
          <>
            <rect x="22" y="30" width="20" height="4" fill="#eef6ff" />
            <rect x="22" y="39" width="20" height="4" fill="#eef6ff" />
          </>
        )}
        {badgeText && (
          <text x="32" y="31" fontSize="6.5" fontWeight="900" textAnchor="middle" fill={accentColor}>
            {badgeText.slice(0, 6)}
          </text>
        )}
      </svg>
    );
  }

  if (category === 'gloves') {
    if (style.startsWith('watch_')) {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <rect x="26" y="10" width="12" height="44" rx="2" fill={secondaryColor} />
          <circle cx="32" cy="32" r="11" fill={primaryColor} stroke={accentColor} strokeWidth="2.5" />
          <path d="M32 26v6l4 3" stroke={accentColor} strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path d="M20 30V18a3 3 0 016 0v10h2V14a3 3 0 016 0v14h2V16a3 3 0 016 0v14h2v-9a3 3 0 015 0v20c0 7-5 11-12 11h-7c-6 0-10-4-10-10z" fill={primaryColor} stroke={accentColor} strokeWidth="1.4" />
      </svg>
    );
  }

  if (category === 'bags') {
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <rect x="18" y="16" width="28" height="36" rx="8" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
        <rect x="22" y="31" width="20" height="14" rx="4" fill={secondaryColor} stroke={accentColor} strokeWidth="1.2" />
        <path d="M25 16c0-5 14-5 14 0" fill="none" stroke={accentColor} strokeWidth="3" />
      </svg>
    );
  }

  if (category === 'pants') {
    const isShorts = style === 'shorts' || style === 'cargo_shorts';
    const isSkirt = style === 'skirt';
    if (isSkirt) {
      return (
        <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
          <path d="M20 14h24l8 34H12z" fill={primaryColor} stroke="#111" strokeWidth="1.5" />
          <rect x="20" y="14" width="24" height="4" fill={accentColor} />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path
          d={isShorts ? 'M18 14h28l4 24H36l-4-10-4 10H14z' : 'M18 12h28l3 40H36l-4-24-4 24H15z'}
          fill={primaryColor}
          stroke="#111"
          strokeWidth="1.5"
        />
        {pattern === 'number22' && (
          <text x="41" y="29" fontSize="8" fontWeight="900" textAnchor="middle" fill={accentColor}>
            22
          </text>
        )}
      </svg>
    );
  }

  // Shoes / Timberland Boots / Sneakers / Slippers
  if (style === 'slides' || style === 'sandals') {
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
        <path d="M10 39c6-2 32-2 44 0 2 1 2 6-1 6H12c-4 0-4-5-2-6z" fill={secondaryColor} stroke="#111" strokeWidth="1.4" />
        <path d="M22 39c2-11 16-11 18 0z" fill={primaryColor} stroke="#111" strokeWidth="1.4" />
      </svg>
    );
  }

  const isBoot = style === 'timb' || style === 'platform_boot' || style === 'race_boot';
  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
      <path
        d={
          isBoot
            ? 'M18 16h15v17l17 4c3 1 4 4 4 7H14V16h4z'
            : 'M18 26h13v7l19 4c3 1 4 4 4 7H14V26h4z'
        }
        fill={primaryColor}
        stroke="#111"
        strokeWidth="1.5"
      />
      <rect x="14" y="42" width="40" height="5" rx="1.5" fill={secondaryColor} stroke="#111" strokeWidth="1.2" />
      {isBoot && <rect x="17" y="15" width="17" height="4" rx="1.5" fill={accentColor} />}
    </svg>
  );
};

export const HeadThumb: React.FC<{ item: PedHeadCatalogItem }> = ({ item }) => {
  if (item.avatarId === '__match__') {
    return (
      <svg viewBox="0 0 64 64" className="h-11 w-11 opacity-85">
        <circle cx="32" cy="24" r="10" fill="#d1d5db" />
        <path d="M16 50c2-10 9-15 16-15s14 5 16 15" fill="#9ca3af" />
      </svg>
    );
  }
  return (
    <img
      src={getPedThumbnailDataUri(item.avatarId)}
      alt={formatPedLabel(item.avatarId)}
      className="h-12 w-12 rounded-sm object-cover"
    />
  );
};

export const SkinThumb: React.FC<{ item: SkinTonePreset }> = ({ item }) => (
  <div className="flex flex-col items-center justify-center gap-1">
    <div
      className="h-9 w-9 rounded-full border-2 border-white/60 shadow-inner"
      style={{
        background:
          item.id === '__original__'
            ? 'linear-gradient(135deg, #d8b094 50%, #6b432c 50%)'
            : `radial-gradient(circle at 35% 30%, ${item.hex}, #140c08)`,
      }}
    />
  </div>
);

export const HairThumb: React.FC<{ item: HairStyleRecipe; colorHex: string }> = ({
  item,
  colorHex,
}) => (
  <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow">
    <circle cx="32" cy="36" r="13" fill="#c79e82" />
    {item.silhouette === 'original' ? (
      <path d="M18 32c1-11 27-11 28 0" fill="none" stroke="#9ca3af" strokeWidth="3" strokeDasharray="3 3" />
    ) : item.silhouette === 'afro' ? (
      <circle cx="32" cy="24" r="16" fill={colorHex} />
    ) : item.silhouette === 'ponytail' ? (
      <>
        <path d="M19 32c0-11 26-11 26 0z" fill={colorHex} />
        <ellipse cx="45" cy="26" rx="6" ry="12" transform="rotate(20 45 26)" fill={colorHex} />
      </>
    ) : (
      <path d="M18 32c0-13 28-13 28 0-4-5-24-5-28 0z" fill={colorHex} />
    )}
  </svg>
);

export const FacialThumb: React.FC<{ item: FacialStyleItem }> = ({ item }) => (
  <svg viewBox="0 0 64 64" className="h-11 w-11">
    <circle cx="32" cy="30" r="15" fill="#cfa487" />
    {item.kind === 'none' && <path d="M24 38h16" stroke="#8c5e45" strokeWidth="2" />}
    {(item.kind === 'beard' || item.kind === 'stubble') && (
      <path d="M18 32c2 12 26 12 28 0v4c-2 10-26 10-28 0z" fill={item.color} opacity={item.kind === 'stubble' ? 0.55 : 0.95} />
    )}
    {item.kind === 'goatee' && <path d="M26 36h12l-3 10h-6z" fill={item.color} />}
    {item.kind === 'mustache' && <path d="M23 35q9-4 18 0" stroke={item.color} strokeWidth="4" fill="none" strokeLinecap="round" />}
    {item.kind === 'brows' && (
      <>
        <path d="M21 24h8" stroke={item.color} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M35 24h8" stroke={item.color} strokeWidth="3.5" strokeLinecap="round" />
      </>
    )}
    {item.kind === 'facepaint' && (
      <>
        <rect x="21" y="28" width="7" height="3" fill={item.color} />
        <rect x="36" y="28" width="7" height="3" fill={item.color} />
      </>
    )}
  </svg>
);

export const BuildThumb: React.FC<{ item: BodyBuildItem }> = ({ item }) => (
  <svg viewBox="0 0 64 64" className="h-11 w-11">
    <circle cx="32" cy="14" r="6" fill="#e5e7eb" />
    <path
      d={`M${Math.round(32 - 12 * item.shoulderScale)} 23h${Math.round(24 * item.shoulderScale)}l-3 18h-4v15h-10V41h-4z`}
      fill="#d1d5db"
    />
  </svg>
);

export const AnimationThumb: React.FC<{ item: AnimationCatalogItem; active: boolean }> = ({
  item,
  active,
}) => {
  const stroke = active ? '#f5d90a' : '#e5e7eb';
  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12">
      <circle cx="32" cy="14" r="5" fill={stroke} />
      {item.category === 'walk' || item.category === 'run' ? (
        <path
          d="M32 20v16l-10 16M32 36l11 15M21 26l11 4 11-5"
          stroke={stroke}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : item.category === 'sit' ? (
        <path
          d="M28 20v16h12l4 14M28 27l10 4"
          stroke={stroke}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : item.category === 'phone' ? (
        <path
          d="M32 20v18M27 52l5-14 5 14M32 25l8-4 2-6"
          stroke={stroke}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : (
        <path
          d="M32 20v18M26 52l6-14 6 14M19 18l13 8 13-8"
          stroke={stroke}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      )}
    </svg>
  );
};

export const PackThumb: React.FC<{ item: OutfitPackItem }> = ({ item }) => (
  <svg viewBox="0 0 64 64" className="h-12 w-12">
    <path d="M12 22l20-10 20 10v24l-20 10-20-10z" fill="#1f242d" stroke={item.accent} strokeWidth="2.2" />
    <path d="M12 22l20 10 20-10M32 32v24" stroke={item.accent} strokeWidth="2" fill="none" />
  </svg>
);
