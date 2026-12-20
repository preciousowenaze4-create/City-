import React, { useEffect, useState } from 'react';
import { Loader2, Ban } from 'lucide-react';
import {
  formatPedLabel,
  getPedThumbnailDataUri,
} from '../world/driverAvatars';
import {
  getCachedWearableThumbnail,
  subscribeWearableThumbnail,
} from '../world/wearableThumbRenderer';
import type {
  AnimationCatalogItem,
  BodyBuildItem,
  OutfitPackItem,
  PedHeadCatalogItem,
  SkinTonePreset,
  WardrobeItem,
} from '../world/wardrobeCatalog';

export const WardrobeItemThumb: React.FC<{ item: WardrobeItem }> = ({ item }) => {
  const [thumbUri, setThumbUri] = useState<string | null>(() =>
    item.model ? getCachedWearableThumbnail(item.id) : null,
  );

  useEffect(() => {
    if (!item.model) {
      setThumbUri(null);
      return;
    }
    const immediate = getCachedWearableThumbnail(item.id);
    if (immediate) {
      setThumbUri(immediate);
      return;
    }
    setThumbUri(null);
    return subscribeWearableThumbnail(item, (uri) => {
      setThumbUri(uri);
    });
  }, [item]);

  if (item.style === 'none') {
    return (
      <div className="flex h-12 w-12 items-center justify-center rounded-sm bg-white/5">
        <Ban className="h-6 w-6 text-white/45" />
      </div>
    );
  }

  // Physical 3D wearables: show real offscreen WebGL rendered 3D model snapshot
  if (item.model) {
    if (thumbUri) {
      return (
        <img
          src={thumbUri}
          alt={item.label}
          draggable={false}
          className="h-12 w-12 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
        />
      );
    }
    return (
      <div
        className="flex h-11 w-11 items-center justify-center rounded-sm border border-white/15"
        style={{
          background: `radial-gradient(circle at 35% 30%, ${item.primaryColor}88, #14161c 80%)`,
        }}
      >
        <Loader2 className="h-4 w-4 animate-spin text-white/65" />
      </div>
    );
  }

  // Tailored textile swatches for Bip01 shader garments (shirts, pants, leather driving gloves)
  return (
    <div
      className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-sm border border-white/20 shadow-inner"
      style={{
        background:
          item.pattern === 'raglan'
            ? `linear-gradient(115deg, ${item.secondaryColor} 28%, ${item.primaryColor} 28%, ${item.primaryColor} 72%, ${item.secondaryColor} 72%)`
            : item.pattern === 'plaid'
              ? `repeating-linear-gradient(0deg, ${item.primaryColor}, ${item.primaryColor} 6px, ${item.secondaryColor} 6px, ${item.secondaryColor} 9px), repeating-linear-gradient(90deg, transparent, transparent 6px, ${item.accentColor}44 6px, ${item.accentColor}44 8px)`
              : item.pattern === 'stripe'
                ? `linear-gradient(90deg, ${item.primaryColor} 38%, ${item.accentColor} 38%, ${item.accentColor} 48%, ${item.secondaryColor} 48%, ${item.secondaryColor} 58%, ${item.primaryColor} 58%)`
                : `linear-gradient(145deg, ${item.primaryColor}, ${item.secondaryColor})`,
      }}
    >
      {item.badgeText && (
        <span
          className="px-1 py-0.5 text-[8px] font-black tracking-wider shadow"
          style={{ color: item.accentColor, backgroundColor: 'rgba(0,0,0,0.55)' }}
        >
          {item.badgeText}
        </span>
      )}
    </div>
  );
};

export const HeadThumb: React.FC<{ item: PedHeadCatalogItem }> = ({ item }) => {
  if (item.avatarId === '__match__') {
    return (
      <div className="flex h-12 w-12 items-center justify-center rounded-sm bg-white/8 text-[10px] font-bold uppercase text-white/75">
        ORIG
      </div>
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

export const BuildThumb: React.FC<{ item: BodyBuildItem }> = ({ item }) => (
  <div className="flex h-11 w-11 flex-col items-center justify-center gap-1 rounded-sm border border-white/15 bg-white/5">
    <div
      className="h-2 rounded-full bg-white/85"
      style={{ width: `${Math.round(22 * item.shoulderScale)}px` }}
    />
    <div
      className="h-3 rounded-sm bg-white/65"
      style={{ width: `${Math.round(14 * item.waistScale)}px` }}
    />
  </div>
);

export const AnimationThumb: React.FC<{ item: AnimationCatalogItem; active: boolean }> = ({
  item,
  active,
}) => (
  <div
    className={`flex h-11 w-11 items-center justify-center rounded-sm border text-[9px] font-bold uppercase tracking-wider ${
      active
        ? 'border-[#f5d90a] bg-[#f5d90a]/20 text-[#f5d90a]'
        : 'border-white/15 bg-white/5 text-white/80'
    }`}
  >
    {item.category}
  </div>
);

export const PackThumb: React.FC<{ item: OutfitPackItem }> = ({ item }) => (
  <div
    className="flex h-11 w-11 items-center justify-center rounded-sm border border-white/25"
    style={{ background: `linear-gradient(135deg, ${item.accent}44, #14171f)` }}
  >
    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.accent }} />
  </div>
);
