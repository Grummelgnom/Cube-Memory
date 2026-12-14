/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LAMP_STEMS } from './audio/composition';
import { SoundEngine } from './audio/soundEngine';
import { EndScreenModal } from './components/EndScreenModal';
import { GameHud } from './components/GameHud';
import { LobbyScreen } from './components/LobbyScreen';
import { PauseModal } from './components/PauseModal';
import { GridPreset, HandModelId, PAIR_COLORS } from './game/types';
import { useMultiplayerRoom } from './net/useMultiplayerRoom';
import { CubeMemoryScene } from './three/CubeMemoryScene';

type UiScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CubeMemoryScene | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [playerName, setPlayerName] = useState('Spieler 1');
  const [handModel, setHandModel] = useState<HandModelId>('claw');
  const [preset, setPreset] = useState<GridPreset>('6x5');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [matchToast, setMatchToast] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const showMatchToast = useCallback((text: string) => {
    setMatchToast(text);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setMatchToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const room = useMultiplayerRoom({
    onCubeTapped: (slot, cubeId, colorIndex) => {
      sceneRef.current?.triggerCubeTap(slot, cubeId);
      soundRef.current?.playCubeTap(colorIndex);
    },
    onPairMatched: (_slot, cubeIds, colorIndex, lampIndices) => {
      sceneRef.current?.triggerMatchParticles(cubeIds, colorIndex, lampIndices);
      soundRef.current?.playMatch(colorIndex);
      const colorName = PAIR_COLORS[colorIndex % PAIR_COLORS.length]?.name ?? 'Farbe';
      const firstLampIdx = lampIndices[0] ?? 0;
      const stemName = LAMP_STEMS[firstLampIdx]?.name ?? 'Klangspur';
      if (lampIndices.length > 1) {
        showMatchToast(
          `Paar gefunden (${colorName}) · ${lampIndices.length} Lampen & Klangspuren aktiv`,
        );
      } else {
        showMatchToast(`Paar gefunden (${colorName}) · Lampe ${firstLampIdx + 1}: ${stemName}`);
      }
    },
    onPairMismatched: () => {
      soundRef.current?.playMismatch();
    },
    onCursorUpdate: (_slot, x, z) => {
      sceneRef.current?.updateOpponentCursor(x, z);
    },
    onGameFinished: () => {
      soundRef.current?.playVictory();
    },
  });

  const roomRef = useRef(room);
  roomRef.current = room;

  // Derive top-level game shell state
  const uiState: UiScreenState = !room.snapshot
    ? 'title'
    : room.snapshot.phase === 'finished' || room.snapshot.phase === 'disconnected'
      ? 'gameover'
      : paused
        ? 'paused'
        : 'playing';

  // Mirror state to document.body dataset for clean testability and lifecycle parity
  useEffect(() => {
    document.body.dataset.state = uiState;
    document.body.dataset.phase = room.snapshot?.phase ?? 'lobby';
    document.body.dataset.turn = room.snapshot ? String(room.snapshot.currentTurn) : '';
    document.body.dataset.room = room.snapshot?.roomCode ?? '';
  }, [uiState, room.snapshot]);

  // Mount Three.js scene & Web Audio once (never recreated on React state updates)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const sound = new SoundEngine();
    soundRef.current = sound;

    const scene = new CubeMemoryScene(mount, {
      onCubeClick: (cubeId) => {
        soundRef.current?.unlock();
        roomRef.current.selectCube(cubeId);
      },
      onCursorMove: (x, z) => {
        roomRef.current.emitCursorMove(x, z);
      },
      onContextLostChange: (lost) => {
        setContextLost(lost);
      },
      sampleBeatLevels: (dt) => sound.sampleBeatLevels(dt),
    });
    sceneRef.current = scene;

    const unlockOnGesture = () => {
      sound.unlock();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      scene.dispose();
      sceneRef.current = null;
      sound.dispose();
      soundRef.current = null;
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Synchronize snapshot, UI mode, and illumination audio progress into the 3D scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setUiMode(uiState);
    scene.syncSnapshot(room.snapshot, room.mySlot);

    if (!room.snapshot) {
      scene.setPreviewHandModel(handModel);
      soundRef.current?.syncLamps([]);
      soundRef.current?.updateIlluminationProgress(0);
    } else {
      const ratio =
        room.snapshot.totalPairs > 0
          ? room.snapshot.foundPairs / room.snapshot.totalPairs
          : 0;
      soundRef.current?.syncLamps(room.snapshot.lamps);
      soundRef.current?.updateIlluminationProgress(ratio);
    }
  }, [uiState, room.snapshot, room.mySlot, handModel]);

  const handleHostGame = useCallback(() => {
    soundRef.current?.unlock();
    setPaused(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    room.createRoom(playerName.trim() || 'Spieler 1', handModel, preset);
  }, [room, playerName, handModel, preset]);

  const handleJoinGame = useCallback(
    (code: string) => {
      soundRef.current?.unlock();
      setPaused(false);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const nameToUse =
        playerName.trim() === 'Spieler 1' || !playerName.trim()
          ? 'Spieler 2'
          : playerName.trim();
      const handToUse: HandModelId = handModel === 'claw' ? 'skeleton' : handModel;
      setPlayerName(nameToUse);
      setHandModel(handToUse);
      room.joinRoom(code, nameToUse, handToUse);
    },
    [room, playerName, handModel],
  );

  // Handle ?autostart=1 and ?join=CODE URL parameters on initial load
  const autoHandledRef = useRef(false);
  useEffect(() => {
    if (autoHandledRef.current) return;
    autoHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    const autostart = params.get('autostart');
    const presetParam = params.get('preset') === '2x2' ? '2x2' : '6x5';

    if (joinParam) {
      setPlayerName('Spieler 2');
      setHandModel('skeleton');
      room.joinRoom(joinParam, 'Spieler 2', 'skeleton');
    } else if (autostart === '1') {
      setPreset(presetParam);
      room.createRoom('Spieler 1', 'claw', presetParam);
    }
  }, [room]);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    soundRef.current?.setMuted(next);
  }, [muted]);

  // Global keyboard bindings: Enter/Space on title, Esc/P for Pause, M for Mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTyping) return;

      if (uiState === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleHostGame();
        return;
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (uiState === 'playing') {
          e.preventDefault();
          setPaused(true);
        } else if (uiState === 'paused') {
          e.preventDefault();
          setPaused(false);
        }
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleToggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uiState, handleHostGame, handleToggleMute]);

  const handleLeaveToMenu = useCallback(() => {
    setPaused(false);
    setMatchToast(null);
    room.leaveRoom();
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [room]);

  const handleHandChangeInGame = useCallback(
    (nextModel: HandModelId) => {
      setHandModel(nextModel);
      room.changeHandModel(nextModel);
    },
    [room],
  );

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#04060b] select-none">
      {/* Isolated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-mount"
        className="fixed inset-0 w-full h-full"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#04060b]/95 p-6 text-center">
          <div className="max-w-sm rounded-xl bg-[#0c111b] border border-white/12 p-6">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              3D-Kontext unterbrochen
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Die Grafikdarstellung wird neu initialisiert. Falls das Problem anhält, lade die
              Seite bitte neu.
            </p>
          </div>
        </div>
      )}

      {uiState === 'title' && (
        <LobbyScreen
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          handModel={handModel}
          onHandModelChange={setHandModel}
          preset={preset}
          onPresetChange={setPreset}
          openRooms={room.openRooms}
          onRefreshRooms={room.fetchOpenRooms}
          onHostGame={handleHostGame}
          onJoinGame={handleJoinGame}
          errorMessage={room.errorMessage}
          connected={room.connected}
        />
      )}

      {room.snapshot && room.mySlot && uiState !== 'title' && (
        <GameHud
          snapshot={room.snapshot}
          mySlot={room.mySlot}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenPause={() => setPaused(true)}
          matchToast={matchToast}
        />
      )}

      {uiState === 'paused' && (
        <PauseModal
          handModel={handModel}
          onChangeHandModel={handleHandChangeInGame}
          onResume={() => setPaused(false)}
          onLeave={handleLeaveToMenu}
        />
      )}

      {uiState === 'gameover' && room.snapshot && room.mySlot && (
        <EndScreenModal
          snapshot={room.snapshot}
          mySlot={room.mySlot}
          onRematch={() => room.requestRematch()}
          onBackToMenu={handleLeaveToMenu}
        />
      )}
    </main>
  );
}
