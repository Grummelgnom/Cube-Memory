import { useEffect, useState } from 'react';
import {
  GridPreset,
  HAND_MODEL_OPTIONS,
  HandModelId,
  OpenRoomListing,
} from '../game/types';
import { TitleLogo } from './TitleLogo';

interface LobbyScreenProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  handModel: HandModelId;
  onHandModelChange: (model: HandModelId) => void;
  preset: GridPreset;
  onPresetChange: (preset: GridPreset) => void;
  openRooms: OpenRoomListing[];
  onRefreshRooms: () => void;
  onHostGame: () => void;
  onJoinGame: (roomCode: string) => void;
  errorMessage: string | null;
  connected: boolean;
}

function HandPreviewIcon({ id }: { id: HandModelId }) {
  if (id === 'claw') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6 17V10L8 5M11 16V7L12 3M15 16V8L17 5M18 17L20 11"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M5 17H19V20H5V17Z" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  if (id === 'skeleton') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="8" cy="11" r="1.4" fill="currentColor" />
        <circle cx="12" cy="9" r="1.4" fill="currentColor" />
        <circle cx="16" cy="11" r="1.4" fill="currentColor" />
        <path
          d="M8 11V6M12 9V4M16 11V7M8 11L9 19H15L16 11"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3L17 10L15 20H9L7 10L12 3Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 3V20M7 10H17" stroke="currentColor" strokeWidth="1.2" opacity="0.65" />
    </svg>
  );
}

export function LobbyScreen({
  playerName,
  onPlayerNameChange,
  handModel,
  onHandModelChange,
  preset,
  onPresetChange,
  openRooms,
  onRefreshRooms,
  onHostGame,
  onJoinGame,
  errorMessage,
  connected,
}: LobbyScreenProps) {
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    onRefreshRooms();
    const timer = window.setInterval(onRefreshRooms, 3500);
    return () => window.clearInterval(timer);
  }, [onRefreshRooms]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinGame(joinCode.trim());
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 pointer-events-none">
      {/* Main Lobby Card anchored left/center leaving 3D cube table visible on right */}
      <div className="my-auto w-full max-w-md max-h-[calc(100vh-5.5rem)] overflow-y-auto pointer-events-auto rounded-xl bg-[#0c111b]/95 border border-white/10 shadow-2xl p-5 sm:p-7">
        <TitleLogo />

        <div className="mt-6 space-y-5">
          {/* Player Name */}
          <div>
            <label
              htmlFor="player-name-input"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Spielername
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              placeholder="Dein Name"
              className="w-full rounded-lg bg-[#070a10] border border-white/12 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
            />
          </div>

          {/* 3D Hand Model Selection */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              3D-Hand-Modell wählen
            </span>
            <div className="grid grid-cols-3 gap-2">
              {HAND_MODEL_OPTIONS.map((opt) => {
                const active = handModel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onHandModelChange(opt.id)}
                    className={`flex flex-col items-start gap-1.5 rounded-lg p-2.5 text-left border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-amber-500/15 border-amber-400/70 text-amber-100'
                        : 'bg-[#080c14] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <HandPreviewIcon id={opt.id} />
                    <span className="text-xs font-medium truncate w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grid Format Selection (GDD §6.1: 6x5 Standard + optional 2x2 Testgrid) */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              Spielfeld-Raster
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#070a10] border border-white/10">
              <button
                type="button"
                onClick={() => onPresetChange('6x5')}
                className={`px-2 sm:px-3 py-2 rounded-md text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                  preset === '6x5'
                    ? 'bg-slate-800 text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                6×5 Standard · 15 Paare
              </button>
              <button
                type="button"
                onClick={() => onPresetChange('2x2')}
                className={`px-2 sm:px-3 py-2 rounded-md text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                  preset === '2x2'
                    ? 'bg-slate-800 text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="sm:hidden">2×2 Test · 2 Paare</span>
                <span className="hidden sm:inline">2×2 Schnelltest · 2 Paare</span>
              </button>
            </div>
          </div>

          {/* Primary Host Action */}
          <button
            type="button"
            data-start="true"
            onClick={onHostGame}
            className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-semibold text-sm py-3 px-4 transition-colors whitespace-nowrap"
          >
            Als Host starten
          </button>

          {/* Divider */}
          <div className="h-px bg-white/10" />

          {/* Join by Room Code */}
          <form onSubmit={handleJoinSubmit} className="space-y-2.5">
            <label
              htmlFor="room-code-input"
              className="block text-xs font-medium text-slate-300"
            >
              Als Client beitreten
            </label>
            <div className="flex gap-2">
              <input
                id="room-code-input"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Raum-Code (z. B. A7K2)"
                className="flex-1 min-w-0 rounded-lg bg-[#070a10] border border-white/12 px-3.5 py-2 text-sm font-mono-tabular uppercase tracking-wider text-slate-100 placeholder:text-slate-500 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-sky-400/70"
              />
              <button
                type="submit"
                disabled={!joinCode.trim()}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:pointer-events-none text-slate-100 text-sm font-medium px-4 py-2 border border-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                Beitreten
              </button>
            </div>
          </form>

          {/* Open Lobbies from Server */}
          {openRooms.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Offene Räume</span>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="text-slate-300 hover:text-white underline underline-offset-2"
                >
                  Aktualisieren
                </button>
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto">
                {openRooms.map((room) => (
                  <button
                    key={room.roomCode}
                    type="button"
                    onClick={() => onJoinGame(room.roomCode)}
                    className="w-full flex items-center justify-between rounded-lg bg-[#080c14] hover:bg-slate-800/80 border border-white/10 px-3 py-2 text-xs text-left transition-colors"
                  >
                    <span className="text-slate-200 truncate">
                      {room.hostName} · {room.preset}
                    </span>
                    <span className="font-mono-tabular text-amber-300 shrink-0 ml-2">
                      {room.roomCode} →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/80 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
            >
              {errorMessage}
            </div>
          )}

          {!connected && (
            <p className="text-xs text-slate-400">
              Verbindung zum Server wird hergestellt…
            </p>
          )}
        </div>
      </div>

      {/* Bottom Safe-Margin Control Hint (single flat line with legible contrast) */}
      <div className="self-start rounded-lg bg-[#080c14]/90 px-3 py-1.5 text-xs text-slate-300 pointer-events-none">
        Maus bewegen: Hand steuern · Linksklick: Würfel berühren · Esc: Menü · M: Ton
      </div>
    </div>
  );
}
