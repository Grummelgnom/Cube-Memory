import { useState } from 'react';
import { LAMP_STEMS } from '../audio/composition';
import { PAIR_COLORS, PlayerSlot, RoomSnapshot } from '../game/types';

interface GameHudProps {
  snapshot: RoomSnapshot;
  mySlot: PlayerSlot;
  muted: boolean;
  onToggleMute: () => void;
  onOpenPause: () => void;
  matchToast: string | null;
}

export function GameHud({
  snapshot,
  mySlot,
  muted,
  onToggleMute,
  onOpenPause,
  matchToast,
}: GameHudProps) {
  const [copied, setCopied] = useState(false);

  const p1 = snapshot.players[1];
  const p2 = snapshot.players[2];
  const isMyTurn = snapshot.phase === 'playing' && snapshot.currentTurn === mySlot;
  const isChecking = snapshot.phase === 'checking';
  const isWaiting = snapshot.phase === 'waiting';
  const litLampsCount = snapshot.lamps.filter((l) => l.lit).length;

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?join=${snapshot.roomCode}`
      : `/?join=${snapshot.roomCode}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Perimeter HUD Row */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Minimal Split Score Counter (GDD §8) */}
        <div className="pointer-events-auto flex items-center gap-4 rounded-xl bg-[#0b1019]/92 border border-white/10 px-4 py-2.5 shadow-lg">
          <div className="flex items-baseline gap-2">
            <span
              className={`text-xs font-medium ${
                snapshot.currentTurn === 1 && !isWaiting ? 'text-amber-300' : 'text-slate-400'
              }`}
            >
              {p1.name}
              {mySlot === 1 ? ' (Du)' : ''}
            </span>
            <span
              data-testid="score-p1"
              className="font-mono-tabular text-xl font-semibold text-slate-50"
            >
              {p1.score}
            </span>
          </div>

          <span className="text-slate-600 font-mono-tabular text-sm">:</span>

          <div className="flex items-baseline gap-2">
            <span
              data-testid="score-p2"
              className="font-mono-tabular text-xl font-semibold text-slate-50"
            >
              {p2.score}
            </span>
            <span
              className={`text-xs font-medium ${
                snapshot.currentTurn === 2 && !isWaiting ? 'text-sky-300' : 'text-slate-400'
              }`}
            >
              {p2.connected ? p2.name : 'Wartet…'}
              {mySlot === 2 ? ' (Du)' : ''}
            </span>
          </div>
        </div>

        {/* Top-Center: Subtle Turn Indicator & Lamp Count */}
        <div className="hidden sm:flex flex-col items-center gap-1 rounded-xl bg-[#0b1019]/92 border border-white/10 px-5 py-2 shadow-lg">
          <span
            data-testid="turn-indicator"
            className={`text-xs font-medium ${
              isWaiting
                ? 'text-slate-300'
                : isChecking
                  ? 'text-slate-300'
                  : isMyTurn
                    ? 'text-amber-300'
                    : 'text-sky-300'
            }`}
          >
            {isWaiting
              ? 'Warte auf 2. Spieler'
              : isChecking
                ? 'Prüfe Paar…'
                : isMyTurn
                  ? 'Du bist am Zug'
                  : `${snapshot.players[snapshot.currentTurn].name} ist am Zug`}
          </span>
          <span className="text-[11px] text-slate-400 font-mono-tabular">
            {litLampsCount} / 15 Lampen · Raum {snapshot.roomCode}
          </span>
          <div
            data-testid="lamp-loop-strip"
            aria-label={`${litLampsCount} von 15 Klangspuren aktiv`}
            className="flex items-center gap-1 pt-0.5 pointer-events-auto"
          >
            {snapshot.lamps.map((lamp) => {
              const stem = LAMP_STEMS[lamp.index];
              const colorHex =
                lamp.lit && lamp.colorIndex !== null
                  ? PAIR_COLORS[lamp.colorIndex % PAIR_COLORS.length].hex
                  : undefined;
              return (
                <span
                  key={lamp.index}
                  title={`Lampe ${lamp.index + 1}: ${stem?.name ?? 'Klangspur'}${lamp.lit ? ' (aktiv)' : ' (dunkel)'}`}
                  style={colorHex ? { backgroundColor: colorHex } : undefined}
                  className={`w-1.5 rounded-[2px] transition-all duration-300 ${
                    lamp.lit ? 'h-2.5 opacity-95' : 'h-1.5 bg-white/15'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Top-Right: Compact Utility Icon Controls (Mute [M] & Pause/Menu [Esc]) */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
            title={muted ? 'Ton einschalten (M)' : 'Ton stummschalten (M)'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#0b1019]/92 border border-white/10 text-slate-300 hover:text-white hover:border-white/25 transition-colors"
          >
            {muted ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M11 5L6 9H2V15H6L11 19V5Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M22 9L16 15M16 9L22 15"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M11 5L6 9H2V15H6L11 19V5Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M15.5 8.5C16.7 9.7 16.7 14.3 15.5 15.5M18.5 6C21 8.8 21 15.2 18.5 18"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Menü öffnen"
            title="Menü öffnen (Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenPause();
            }}
            className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#0b1019]/92 border border-white/10 text-slate-300 hover:text-white hover:border-white/25 transition-colors"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7H20M4 12H20M4 17H20"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Unobtrusive Center-Bottom Prompts: Waiting Invite OR Brief Match Feedback */}
      <div className="flex flex-col items-center gap-2.5">
        {matchToast && (
          <div
            role="status"
            className="rounded-lg bg-[#0d131f]/95 border border-amber-400/35 px-4 py-2 text-xs font-medium text-amber-100 shadow-lg"
          >
            {matchToast}
          </div>
        )}

        {isWaiting && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-xl bg-[#0c111b]/95 border border-white/12 px-4 py-3 shadow-2xl">
            <span className="text-xs text-slate-300">
              Raum-Code:{' '}
              <strong
                data-testid="room-code-badge"
                className="font-mono-tabular text-sm text-amber-300 tracking-wider"
              >
                {snapshot.roomCode}
              </strong>
            </span>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
            >
              {copied ? 'Link kopiert' : 'Einladungslink kopieren'}
            </button>
            <a
              href={`/?join=${snapshot.roomCode}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              2. Client öffnen
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
