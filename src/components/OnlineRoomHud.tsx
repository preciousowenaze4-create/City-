import React, { useEffect, useState } from 'react';
import { ChevronDown, Copy, Check, Navigation, Users, WifiOff, X } from 'lucide-react';
import {
  getServerRegionByCode,
  onlineMultiplayer,
  type OnlineSnapshot,
} from '../world/onlineMultiplayer';

interface OnlineRoomHudProps {
  onTeleportToFriend: (friendId: string) => void;
}

export const OnlineRoomHud: React.FC<OnlineRoomHudProps> = ({ onTeleportToFriend }) => {
  const [snap, setSnap] = useState<OnlineSnapshot>(() => onlineMultiplayer.getSnapshot());
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => onlineMultiplayer.subscribe(setSnap), []);

  const room = snap.activeRoom;
  if (!room) return null;

  const region = getServerRegionByCode(room.country);
  const playerCount = Math.max(1, snap.roomMembers.length);
  const isOffline = snap.status === 'offline';

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(snap.myPlayerId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="pointer-events-none fixed top-[max(env(safe-area-inset-top),8px)] left-1/2 z-30 -translate-x-1/2 select-none">
      <div className="pointer-events-auto relative flex flex-col items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`flex h-7 items-center gap-1.5 rounded-[3px] border px-2.5 text-[10px] sm:text-[11px] font-display font-bold uppercase tracking-wider shadow-lg transition-colors ${
            isOffline
              ? 'border-red-400/80 bg-red-950/90 text-red-100'
              : 'border-[#0da3d6]/80 bg-[#07101a]/88 text-white hover:border-[#38bdf8]'
          }`}
        >
          {isOffline ? (
            <WifiOff className="h-3 w-3 text-red-300" />
          ) : (
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          )}
          <span>{isOffline ? 'RECONNECTING' : region.shortLabel}</span>
          <span className="text-white/40">·</span>
          <Users className="h-3 w-3 text-sky-300" />
          <span className="tabular-nums text-sky-200">{playerCount}</span>
          {room.friendsOnly && (
            <span className="ml-0.5 rounded-[2px] bg-amber-500/25 px-1 text-[8.5px] text-amber-200">
              PRIV
            </span>
          )}
          <ChevronDown className="h-3 w-3 opacity-75" />
        </button>

        {open && (
          <div className="mt-1.5 w-[240px] rounded-[4px] border border-white/25 bg-[#07101a]/95 p-2.5 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <div className="min-w-0">
                <p className="truncate font-display text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
                  {room.cityLabel}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex items-center gap-1 text-[9.5px] font-semibold tabular-nums text-white/75 hover:text-white"
                >
                  <span>My ID: {snap.myPlayerId}</span>
                  {copied ? (
                    <Check className="h-2.5 w-2.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-2.5 w-2.5 opacity-60" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close room list"
                className="flex h-6 w-6 items-center justify-center rounded border border-white/15 text-slate-300 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2 max-h-[180px] space-y-1 overflow-y-auto">
              {snap.roomMembers.length === 0 ? (
                <p className="py-2 text-center text-[10px] text-white/55">
                  You are the only player in this room right now.
                </p>
              ) : (
                snap.roomMembers.map((member) => {
                  const isMe = member.playerId === snap.myPlayerId;
                  return (
                    <div
                      key={member.playerId}
                      className="flex items-center justify-between gap-2 rounded-[2px] border border-white/10 bg-white/5 px-2 py-1"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-display text-[10.5px] font-bold uppercase text-white">
                          {member.name} {isMe ? '(YOU)' : ''}
                        </p>
                        <p className="truncate text-[9px] tabular-nums text-white/55">
                          ID: {member.playerId}
                        </p>
                      </div>
                      {!isMe && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onTeleportToFriend(member.playerId);
                          }}
                          className="flex shrink-0 items-center gap-1 rounded-[2px] bg-[#0da3d6] px-2 py-1 font-display text-[9px] font-bold uppercase text-white hover:bg-[#11b1e8]"
                        >
                          <Navigation className="h-2.5 w-2.5" />
                          Go
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
