import { HAND_MODEL_OPTIONS, HandModelId } from '../game/types';

interface PauseModalProps {
  handModel: HandModelId;
  onChangeHandModel: (model: HandModelId) => void;
  onResume: () => void;
  onLeave: () => void;
}

export function PauseModal({
  handModel,
  onChangeHandModel,
  onResume,
  onLeave,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm rounded-xl bg-[#0c111b] border border-white/12 p-6 shadow-2xl space-y-5"
      >
        <div>
          <h2 id="pause-title" className="font-display text-xl font-semibold text-slate-50">
            Spielmenü
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Die Partie läuft auf dem Server weiter, bis beide Spieler bereit sind.
          </p>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-300 mb-2">
            Eigenes Hand-Modell wechseln
          </span>
          <div className="grid grid-cols-3 gap-2">
            {HAND_MODEL_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeHandModel(opt.id)}
                className={`rounded-lg px-2.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                  handModel === opt.id
                    ? 'bg-amber-500/15 border-amber-400/70 text-amber-100'
                    : 'bg-[#070a10] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm py-2.5 px-4 transition-colors whitespace-nowrap"
          >
            Weiterspielen
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm py-2.5 px-4 border border-white/10 transition-colors whitespace-nowrap"
          >
            Zurück zur Lobby
          </button>
        </div>
      </div>
    </div>
  );
}
