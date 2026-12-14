import { PlayerSlot, RoomSnapshot } from '../game/types';

interface EndScreenModalProps {
  snapshot: RoomSnapshot;
  mySlot: PlayerSlot;
  onRematch: () => void;
  onBackToMenu: () => void;
}

export function EndScreenModal({
  snapshot,
  mySlot,
  onRematch,
  onBackToMenu,
}: EndScreenModalProps) {
  const isDisconnected = snapshot.phase === 'disconnected';
  const p1 = snapshot.players[1];
  const p2 = snapshot.players[2];
  const winnerSlot = snapshot.winner;
  const iWon = !isDisconnected && winnerSlot === mySlot;
  const winnerName = winnerSlot ? snapshot.players[winnerSlot].name : '';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-title"
        className="w-full max-w-md rounded-xl bg-[#0c111b]/95 border border-white/15 p-6 sm:p-7 shadow-2xl space-y-5"
      >
        <div>
          <p className="text-xs text-amber-300 font-medium">
            {isDisconnected
              ? 'Verbindung getrennt'
              : 'Alle 15 Lampen erleuchtet'}
          </p>
          <h2 id="end-title" className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-slate-50">
            {isDisconnected
              ? 'Partie beendet'
              : iWon
                ? 'Du hast gewonnen'
                : `${winnerName} gewinnt`}
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">
            {isDisconnected
              ? 'Der Gegenspieler hat die Verbindung zum Spielraum verloren.'
              : 'Die gesamte Kulisse erstrahlt und alle 15 Klangspuren erklingen synchron.'}
          </p>
        </div>

        {/* Pair Counts */}
        <div className="grid grid-cols-2 gap-3">
          <div
            className={`rounded-lg p-3.5 border ${
              winnerSlot === 1 && !isDisconnected
                ? 'bg-amber-500/12 border-amber-400/50'
                : 'bg-[#070a10] border-white/10'
            }`}
          >
            <div className="text-xs text-slate-400 truncate">
              {p1.name}
              {mySlot === 1 ? ' (Du)' : ''}
            </div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-50">
              {p1.score} <span className="text-xs font-normal text-slate-400">Paare</span>
            </div>
          </div>

          <div
            className={`rounded-lg p-3.5 border ${
              winnerSlot === 2 && !isDisconnected
                ? 'bg-sky-500/12 border-sky-400/50'
                : 'bg-[#070a10] border-white/10'
            }`}
          >
            <div className="text-xs text-slate-400 truncate">
              {p2.name}
              {mySlot === 2 ? ' (Du)' : ''}
            </div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-50">
              {p2.score} <span className="text-xs font-normal text-slate-400">Paare</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {!isDisconnected && (
            <button
              type="button"
              data-start="true"
              onClick={onRematch}
              className="flex-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm py-2.5 px-4 transition-colors whitespace-nowrap"
            >
              Revanche
            </button>
          )}
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm py-2.5 px-4 border border-white/10 transition-colors whitespace-nowrap"
          >
            Menü
          </button>
        </div>
      </div>
    </div>
  );
}
