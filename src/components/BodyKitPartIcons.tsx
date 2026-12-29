import React from 'react';

interface PartIconProps {
  slotId: string;
  optionId: string;
  className?: string;
}

/**
 * Crisp Car Parking Multiplayer–style monochrome silhouette icons for every real
 * built-in GLB body swap part (front/rear bumper, wide fenders, side skirts,
 * ducktail/GT wing spoilers, power bulge hood, headlight brows, roof light bar).
 */
export const BodyKitPartIcon: React.FC<PartIconProps> = ({
  slotId,
  optionId,
  className = 'h-8 w-12',
}) => {
  const isStock = optionId === 'stock';

  if (slotId === 'front_bumper') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <>
            <path d="M6 21C8 15 16 11 32 11C48 11 56 15 58 21L56 26H8L6 21Z" fill="#cbd5e1" fillOpacity="0.88" />
            <rect x="16" y="18" width="32" height="5" rx="1.5" fill="#1e293b" />
            <path d="M10 26H54" stroke="#94a3b8" strokeWidth="1.5" />
          </>
        ) : (
          <>
            <path d="M4 22L8 12C15 9 49 9 56 12L60 22L57 27H7L4 22Z" fill="#f8fafc" />
            <path d="M12 16H52L50 23H14L12 16Z" fill="#0f172a" />
            <path d="M3 27H61" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M6 20L11 18M58 20L53 18" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'rear_bumper') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <>
            <path d="M7 14H57L59 23L55 26H9L5 23L7 14Z" fill="#cbd5e1" fillOpacity="0.88" />
            <rect x="14" y="21" width="10" height="3.5" rx="1" fill="#1e293b" />
            <rect x="40" y="21" width="10" height="3.5" rx="1" fill="#1e293b" />
          </>
        ) : (
          <>
            <path d="M5 13H59L61 23L56 27H8L3 23L5 13Z" fill="#f8fafc" />
            <path d="M15 21H49L47 28H17L15 21Z" fill="#0f172a" />
            <path d="M22 22V28M28 22V28M36 22V28M42 22V28" stroke="#cbd5e1" strokeWidth="1.7" />
            <circle cx="13" cy="24" r="2.6" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.2" />
            <circle cx="51" cy="24" r="2.6" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.2" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'fenders') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <>
            <path d="M6 26C10 14 21 10 32 10C43 10 54 14 58 26" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            <circle cx="32" cy="27" r="7" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
          </>
        ) : (
          <>
            <path d="M4 26C7 10 18 7 32 7C46 7 57 10 60 26L53 26C51 15 43 12 32 12C21 12 13 15 11 26H4Z" fill="#f8fafc" />
            <path d="M8 20L10 17M17 12L20 11M44 11L47 12M54 17L56 20" stroke="#0f172a" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="32" cy="27" r="7.5" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.5" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'side_skirts') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <path d="M6 20L58 18L59 23L5 25L6 20Z" fill="#cbd5e1" fillOpacity="0.85" />
        ) : (
          <>
            <path d="M4 18L60 15L62 21L56 24L8 26L2 23L4 18Z" fill="#f8fafc" />
            <path d="M5 23L58 20" stroke="#38bdf8" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M49 16L54 12L58 16" fill="#e2e8f0" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'spoiler') {
    if (optionId === 'gt_wing') {
      return (
        <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
          <path d="M22 14L20 30H24L27 14H22Z" fill="#64748b" />
          <path d="M37 14L40 30H44L42 14H37Z" fill="#64748b" />
          <path d="M5 10L59 7L57 14L7 16L5 10Z" fill="#f8fafc" />
          <path d="M4 8L9 7L8 20L3 18L4 8Z" fill="#e2e8f0" />
          <path d="M55 6L60 5L61 17L56 18L55 6Z" fill="#e2e8f0" />
        </svg>
      );
    }
    if (optionId === 'ducktail') {
      return (
        <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
          <path d="M7 26C18 24 38 19 52 9L57 12C54 20 49 26 42 28H7V26Z" fill="#f8fafc" />
          <path d="M12 24C28 21 43 16 53 10" stroke="#94a3b8" strokeWidth="1.2" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        <path d="M9 22L55 20L53 24H11L9 22Z" fill="#cbd5e1" fillOpacity="0.82" />
      </svg>
    );
  }

  if (slotId === 'hood') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <>
            <path d="M14 9H50L57 28H7L14 9Z" fill="#cbd5e1" fillOpacity="0.86" />
            <path d="M18 11L13 26M46 11L51 26" stroke="#475569" strokeWidth="1.2" />
          </>
        ) : (
          <>
            <path d="M14 8H50L58 28H6L14 8Z" fill="#f8fafc" />
            <path d="M23 11H41L43 24H21L23 11Z" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.2" />
            <path d="M25 14H39V18H25V14Z" fill="#0f172a" />
            <path d="M15 20L19 16H21L18 22H15V20ZM49 20L45 16H43L46 22H49V20Z" fill="#0f172a" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'face') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <>
            <circle cx="20" cy="20" r="6" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.8" />
            <circle cx="44" cy="20" r="6" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.8" />
          </>
        ) : (
          <>
            <circle cx="20" cy="21" r="6" fill="#0f172a" stroke="#f8fafc" strokeWidth="1.8" />
            <circle cx="44" cy="21" r="6" fill="#0f172a" stroke="#f8fafc" strokeWidth="1.8" />
            <path d="M10 12L28 19L27 14L11 9L10 12Z" fill="#f8fafc" />
            <path d="M54 12L36 19L37 14L53 9L54 12Z" fill="#f8fafc" />
          </>
        )}
      </svg>
    );
  }

  if (slotId === 'roof') {
    return (
      <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
        {isStock ? (
          <path d="M10 24C18 14 46 14 54 24" stroke="#cbd5e1" strokeWidth="2.8" strokeLinecap="round" />
        ) : (
          <>
            <path d="M10 26C18 17 46 17 54 26" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
            <rect x="13" y="10" width="38" height="7" rx="2" fill="#f8fafc" />
            <rect x="16" y="12" width="32" height="3" rx="1" fill="#fde047" />
            <path d="M15 17V21M49 17V21" stroke="#cbd5e1" strokeWidth="2" />
          </>
        )}
      </svg>
    );
  }

  // Fallback generic kit piece icon
  return (
    <svg viewBox="0 0 64 36" className={className} fill="none" aria-hidden="true">
      <rect x="10" y="12" width="44" height="12" rx="3" fill={isStock ? '#94a3b8' : '#f8fafc'} />
    </svg>
  );
};

interface ZoneIconProps {
  slotId: string;
  className?: string;
}

/**
 * Muscle-car silhouette highlighting which body zone is selected (`#1` Front Bumper, `#2` Rear Bumper, etc.)
 * matching the right-side #1/#2/#3 strip in Car Parking Multiplayer's BODY workshop.
 */
export const CarZoneSilhouetteIcon: React.FC<ZoneIconProps> = ({
  slotId,
  className = 'h-7 w-14',
}) => {
  const hi = (id: string) => (slotId === id ? '#ffffff' : 'rgba(255,255,255,0.22)');
  const hiGlow = (id: string) => (slotId === id ? '#f8fafc' : 'none');

  return (
    <svg viewBox="0 0 72 32" className={className} fill="none" aria-hidden="true">
      {/* Main Dodge Challenger muscle-car side silhouette */}
      <path
        d="M8 22L10 15L22 13L33 8H49L57 14L65 15L66 22H8Z"
        fill="#0b1220"
        stroke="rgba(255,255,255,0.42)"
        strokeWidth="1.2"
      />
      {/* Wheels */}
      <circle cx="21" cy="23" r="4.6" fill="#020617" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
      <circle cx="52" cy="23" r="4.6" fill="#020617" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />

      {/* Highlighted Zone */}
      {slotId === 'front_bumper' && (
        <path d="M7 16L13 15L14 23H7L7 16Z" fill={hi('front_bumper')} stroke={hiGlow('front_bumper')} />
      )}
      {slotId === 'rear_bumper' && (
        <path d="M58 14L66 15L66 23H59L58 14Z" fill={hi('rear_bumper')} />
      )}
      {slotId === 'fenders' && (
        <>
          <path d="M14 23C15 16 27 16 28 23" stroke={hi('fenders')} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M45 23C46 16 58 16 59 23" stroke={hi('fenders')} strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}
      {slotId === 'side_skirts' && (
        <rect x="25" y="21.5" width="23" height="3.2" rx="1" fill={hi('side_skirts')} />
      )}
      {slotId === 'spoiler' && (
        <path d="M58 13L67 9L68 12L60 15H58V13Z" fill={hi('spoiler')} />
      )}
      {slotId === 'hood' && (
        <path d="M11 14L27 11.5L29 14L10 16Z" fill={hi('hood')} />
      )}
      {slotId === 'face' && (
        <rect x="8" y="15.5" width="5" height="3.2" rx="1" fill={hi('face')} />
      )}
      {slotId === 'roof' && (
        <rect x="33" y="5.5" width="15" height="3" rx="1.2" fill={hi('roof')} />
      )}
      {slotId === 'full_kit' && (
        <path
          d="M7 16L13 15L27 11.5M58 13L67 9M25 22.5H48M14 22C15 16 27 16 28 22M45 22C46 16 58 16 59 22M34 7H47"
          stroke="#4ade80"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};
