import {
  ClientCubeState,
  GridPreset,
  HandModelId,
  LampState,
  PlayerPublicInfo,
  PlayerSlot,
  RoomSnapshot,
} from './types';

export const TOTAL_ROOM_LAMPS = 15;
export const CHECK_PHASE_DURATION_MS = 1200;

export interface ServerCube {
  id: number;
  row: number;
  col: number;
  pairId: number;
  colorIndex: number;
  status: 'inactive' | 'selected' | 'solved';
}

export interface ServerRoomState {
  roomCode: string;
  preset: GridPreset;
  cols: number;
  rows: number;
  totalPairs: number;
  foundPairs: number;
  phase: 'waiting' | 'playing' | 'checking' | 'finished' | 'disconnected';
  currentTurn: PlayerSlot;
  selectedCubeIds: number[];
  winner: PlayerSlot | null;
  cubes: ServerCube[];
  lamps: LampState[];
  players: Record<PlayerSlot, PlayerPublicInfo>;
  turnCount: number;
  nextLampCursor: number;
}

export function getGridDimensions(preset: GridPreset): {
  cols: number;
  rows: number;
  totalCubes: number;
  totalPairs: number;
} {
  if (preset === '2x2') {
    return { cols: 2, rows: 2, totalCubes: 4, totalPairs: 2 };
  }
  return { cols: 6, rows: 5, totalCubes: 30, totalPairs: 15 };
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createInitialRoomState(
  roomCode: string,
  preset: GridPreset,
  hostName: string,
  hostHand: HandModelId,
  rng: () => number = Math.random,
): ServerRoomState {
  const { cols, rows, totalCubes, totalPairs } = getGridDimensions(preset);

  const pairAssignments: number[] = [];
  for (let p = 0; p < totalPairs; p++) {
    pairAssignments.push(p, p);
  }
  const shuffled = shuffleArray(pairAssignments, rng);

  const cubes: ServerCube[] = [];
  for (let id = 0; id < totalCubes; id++) {
    const row = Math.floor(id / cols);
    const col = id % cols;
    const pairId = shuffled[id];
    cubes.push({
      id,
      row,
      col,
      pairId,
      colorIndex: pairId,
      status: 'inactive',
    });
  }

  const lamps: LampState[] = [];
  for (let i = 0; i < TOTAL_ROOM_LAMPS; i++) {
    lamps.push({
      index: i,
      lit: false,
      colorIndex: null,
      litByPlayer: null,
    });
  }

  return {
    roomCode,
    preset,
    cols,
    rows,
    totalPairs,
    foundPairs: 0,
    phase: 'waiting',
    currentTurn: 1,
    selectedCubeIds: [],
    winner: null,
    cubes,
    lamps,
    players: {
      1: {
        slot: 1,
        name: hostName.trim() || 'Spieler 1',
        handModel: hostHand,
        score: 0,
        connected: true,
      },
      2: {
        slot: 2,
        name: 'Spieler 2',
        handModel: 'skeleton',
        score: 0,
        connected: false,
      },
    },
    turnCount: 0,
    nextLampCursor: 0,
  };
}

export function resetForRematch(
  prev: ServerRoomState,
  rng: () => number = Math.random,
): ServerRoomState {
  const fresh = createInitialRoomState(
    prev.roomCode,
    prev.preset,
    prev.players[1].name,
    prev.players[1].handModel,
    rng,
  );
  fresh.players[2] = {
    ...prev.players[2],
    score: 0,
  };
  fresh.phase =
    fresh.players[1].connected && fresh.players[2].connected ? 'playing' : 'waiting';
  fresh.currentTurn = 1;
  return fresh;
}

export function canSelectCube(
  state: ServerRoomState,
  playerSlot: PlayerSlot,
  cubeId: number,
): { ok: boolean; reason?: string } {
  if (state.phase !== 'playing') {
    return { ok: false, reason: 'Aktion aktuell nicht möglich.' };
  }
  if (state.currentTurn !== playerSlot) {
    return { ok: false, reason: 'Nicht dein Zug.' };
  }
  const cube = state.cubes[cubeId];
  if (!cube) {
    return { ok: false, reason: 'Ungültiger Würfel.' };
  }
  if (cube.status !== 'inactive') {
    return { ok: false, reason: 'Würfel ist bereits aktiv oder gelöst.' };
  }
  if (state.selectedCubeIds.length >= 2) {
    return { ok: false, reason: 'Bereits zwei Würfel gewählt.' };
  }
  if (state.selectedCubeIds.includes(cubeId)) {
    return { ok: false, reason: 'Dieser Würfel wurde bereits gewählt.' };
  }
  return { ok: true };
}

export interface SelectionResult {
  state: ServerRoomState;
  cubeColorIndex: number;
  shouldScheduleCheck: boolean;
}

export function applyCubeSelection(
  state: ServerRoomState,
  playerSlot: PlayerSlot,
  cubeId: number,
): SelectionResult {
  const check = canSelectCube(state, playerSlot, cubeId);
  if (!check.ok) {
    throw new Error(check.reason ?? 'Invalid cube selection');
  }

  const cubes = state.cubes.map((c) =>
    c.id === cubeId ? { ...c, status: 'selected' as const } : c,
  );
  const selectedCubeIds = [...state.selectedCubeIds, cubeId];
  const shouldScheduleCheck = selectedCubeIds.length === 2;

  const nextState: ServerRoomState = {
    ...state,
    cubes,
    selectedCubeIds,
    phase: shouldScheduleCheck ? 'checking' : 'playing',
  };

  return {
    state: nextState,
    cubeColorIndex: cubes[cubeId].colorIndex,
    shouldScheduleCheck,
  };
}

export interface CheckResolution {
  matched: boolean;
  cubeIds: [number, number];
  colorIndex: number;
  litLampIndices: number[];
  nextTurn: PlayerSlot;
  finished: boolean;
  winner: PlayerSlot | null;
  state: ServerRoomState;
}

export function resolveCheckPhase(state: ServerRoomState): CheckResolution {
  if (state.phase !== 'checking' || state.selectedCubeIds.length !== 2) {
    throw new Error('resolveCheckPhase called outside valid checking state');
  }

  const [idA, idB] = state.selectedCubeIds;
  const cubeA = state.cubes[idA];
  const cubeB = state.cubes[idB];
  const matched = cubeA.pairId === cubeB.pairId;

  if (matched) {
    const cubes = state.cubes.map((c) =>
      c.id === idA || c.id === idB ? { ...c, status: 'solved' as const } : c,
    );
    const foundPairs = state.foundPairs + 1;

    // In 6x5 mode, 1 pair lights 1 lamp (15 pairs -> 15 lamps).
    // In 2x2 mode, 2 pairs progressively light all 15 lamps (7 + 8) so full illumination is testable.
    const lampsToLightCount =
      state.preset === '2x2'
        ? foundPairs === state.totalPairs
          ? TOTAL_ROOM_LAMPS - state.nextLampCursor
          : Math.floor(TOTAL_ROOM_LAMPS / state.totalPairs)
        : 1;

    const litLampIndices: number[] = [];
    const lamps = state.lamps.map((lamp) => ({ ...lamp }));
    let cursor = state.nextLampCursor;

    for (let k = 0; k < lampsToLightCount && cursor < TOTAL_ROOM_LAMPS; k++) {
      lamps[cursor] = {
        index: cursor,
        lit: true,
        colorIndex: cubeA.colorIndex,
        litByPlayer: state.currentTurn,
      };
      litLampIndices.push(cursor);
      cursor += 1;
    }

    const updatedPlayers: Record<PlayerSlot, PlayerPublicInfo> = {
      1: {
        ...state.players[1],
        score: state.currentTurn === 1 ? state.players[1].score + 1 : state.players[1].score,
      },
      2: {
        ...state.players[2],
        score: state.currentTurn === 2 ? state.players[2].score + 1 : state.players[2].score,
      },
    };

    const finished = foundPairs >= state.totalPairs;
    let winner: PlayerSlot | null = null;
    if (finished) {
      if (updatedPlayers[1].score > updatedPlayers[2].score) {
        winner = 1;
      } else if (updatedPlayers[2].score > updatedPlayers[1].score) {
        winner = 2;
      } else {
        // Only possible in 2x2 test mode; in 6x5 (15 pairs), ties are mathematically impossible.
        winner = state.currentTurn;
      }
    }

    const nextState: ServerRoomState = {
      ...state,
      cubes,
      lamps,
      foundPairs,
      selectedCubeIds: [],
      players: updatedPlayers,
      phase: finished ? 'finished' : 'playing',
      winner,
      turnCount: state.turnCount + 1,
      nextLampCursor: cursor,
    };

    return {
      matched: true,
      cubeIds: [idA, idB],
      colorIndex: cubeA.colorIndex,
      litLampIndices,
      nextTurn: state.currentTurn,
      finished,
      winner,
      state: nextState,
    };
  }

  // Mismatch: reset selected cubes to inactive and switch turn
  const cubes = state.cubes.map((c) =>
    c.id === idA || c.id === idB ? { ...c, status: 'inactive' as const } : c,
  );
  const nextTurn: PlayerSlot = state.currentTurn === 1 ? 2 : 1;

  const nextState: ServerRoomState = {
    ...state,
    cubes,
    selectedCubeIds: [],
    currentTurn: nextTurn,
    phase: 'playing',
    turnCount: state.turnCount + 1,
  };

  return {
    matched: false,
    cubeIds: [idA, idB],
    colorIndex: cubeA.colorIndex,
    litLampIndices: [],
    nextTurn,
    finished: false,
    winner: null,
    state: nextState,
  };
}

export function toClientSnapshot(state: ServerRoomState): RoomSnapshot {
  const cubes: ClientCubeState[] = state.cubes.map((c) => ({
    id: c.id,
    row: c.row,
    col: c.col,
    status: c.status,
    // Hide colorIndex while cube is inactive (strictly server-authoritative)
    colorIndex: c.status === 'inactive' ? null : c.colorIndex,
  }));

  return {
    roomCode: state.roomCode,
    preset: state.preset,
    cols: state.cols,
    rows: state.rows,
    totalPairs: state.totalPairs,
    foundPairs: state.foundPairs,
    phase: state.phase,
    currentTurn: state.currentTurn,
    selectedCubeIds: [...state.selectedCubeIds],
    winner: state.winner,
    cubes,
    lamps: state.lamps.map((l) => ({ ...l })),
    players: {
      1: { ...state.players[1] },
      2: { ...state.players[2] },
    },
    turnCount: state.turnCount,
  };
}

/**
 * GDD §4.4 Visibility Rule:
 * The opponent's 3D hand is ONLY visible on screen when you are NOT on turn.
 */
export function isOpponentHandVisible(
  phase: RoomSnapshot['phase'],
  currentTurn: PlayerSlot,
  mySlot: PlayerSlot | null,
): boolean {
  if (!mySlot) return false;
  if (phase !== 'playing' && phase !== 'checking') return false;
  return currentTurn !== mySlot;
}

export function isOwnHandVisible(
  phase: RoomSnapshot['phase'],
  currentTurn: PlayerSlot,
  mySlot: PlayerSlot | null,
): boolean {
  if (!mySlot) return false;
  if (phase === 'waiting') return true;
  if (phase !== 'playing' && phase !== 'checking') return false;
  return currentTurn === mySlot;
}

export function getCubeWorldPosition(
  row: number,
  col: number,
  rows: number,
  cols: number,
  spacing = 1.08,
  tableSurfaceY = 0.0,
): { x: number; y: number; z: number } {
  const x = (col - (cols - 1) / 2) * spacing;
  const z = (row - (rows - 1) / 2) * spacing;
  const y = tableSurfaceY + 0.32;
  return { x, y, z };
}

export function getLampWorldPosition(
  index: number,
  totalLamps = TOTAL_ROOM_LAMPS,
  radius = 6.2,
): { x: number; y: number; z: number; angle: number } {
  const angle = (index / totalLamps) * Math.PI * 2 - Math.PI / 2;
  return {
    x: Math.cos(angle) * radius,
    y: 0,
    z: Math.sin(angle) * radius,
    angle,
  };
}
