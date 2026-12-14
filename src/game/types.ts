export type HandModelId = 'claw' | 'skeleton' | 'crystal';

export type GridPreset = '6x5' | '2x2';

export type CubeStatus = 'inactive' | 'selected' | 'solved';

export type PlayerSlot = 1 | 2;

export type GamePhase = 'waiting' | 'playing' | 'checking' | 'finished' | 'disconnected';

export interface PairColorDef {
  index: number;
  name: string;
  hex: string;
}

export const PAIR_COLORS: readonly PairColorDef[] = [
  { index: 0, name: 'Bernstein', hex: '#F59E0B' },
  { index: 1, name: 'Rubin', hex: '#EF4444' },
  { index: 2, name: 'Saphir', hex: '#38BDF8' },
  { index: 3, name: 'Smaragd', hex: '#10B981' },
  { index: 4, name: 'Rosenquarz', hex: '#EC4899' },
  { index: 5, name: 'Amethyst', hex: '#8B5CF6' },
  { index: 6, name: 'Koralle', hex: '#F97316' },
  { index: 7, name: 'Türkis', hex: '#14B8A6' },
  { index: 8, name: 'Zitrin', hex: '#EAB308' },
  { index: 9, name: 'Indigo', hex: '#6366F1' },
  { index: 10, name: 'Peridot', hex: '#84CC16' },
  { index: 11, name: 'Flamingo', hex: '#FB7185' },
  { index: 12, name: 'Aquamarin', hex: '#06B6D4' },
  { index: 13, name: 'Orchidee', hex: '#D946EF' },
  { index: 14, name: 'Sonnenlicht', hex: '#FDE047' },
] as const;

export const HAND_MODEL_OPTIONS: readonly {
  id: HandModelId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'claw', label: 'Krallenhand', subtitle: 'Dunkle Obsidian-Klauen' },
  { id: 'skeleton', label: 'Skeletthand', subtitle: 'Filigrane Knochengelenke' },
  { id: 'crystal', label: 'Kristallhand', subtitle: 'Geschliffenes Rauchglas' },
] as const;

export interface ClientCubeState {
  id: number;
  row: number;
  col: number;
  status: CubeStatus;
  /** Only populated by server while selected or solved; null when inactive. */
  colorIndex: number | null;
}

export interface LampState {
  index: number;
  lit: boolean;
  colorIndex: number | null;
  litByPlayer: PlayerSlot | null;
}

export interface PlayerPublicInfo {
  slot: PlayerSlot;
  name: string;
  handModel: HandModelId;
  score: number;
  connected: boolean;
}

export interface RoomSnapshot {
  roomCode: string;
  preset: GridPreset;
  cols: number;
  rows: number;
  totalPairs: number;
  foundPairs: number;
  phase: GamePhase;
  currentTurn: PlayerSlot;
  selectedCubeIds: number[];
  winner: PlayerSlot | null;
  cubes: ClientCubeState[];
  lamps: LampState[];
  players: Record<PlayerSlot, PlayerPublicInfo>;
  turnCount: number;
}

export interface CursorVector {
  x: number;
  z: number;
}

export interface OpenRoomListing {
  roomCode: string;
  preset: GridPreset;
  hostName: string;
  hostHand: HandModelId;
  createdAt: number;
}

export type ClientToServerMessage =
  | {
      type: 'room:create';
      playerName: string;
      handModel: HandModelId;
      preset: GridPreset;
    }
  | {
      type: 'room:join';
      roomCode: string;
      playerName: string;
      handModel: HandModelId;
    }
  | {
      type: 'player:set_hand';
      handModel: HandModelId;
    }
  | {
      type: 'cursor:move';
      x: number;
      z: number;
    }
  | {
      type: 'cube:select';
      cubeId: number;
    }
  | {
      type: 'game:rematch';
    };

export type ServerToClientMessage =
  | {
      type: 'room:joined';
      slot: PlayerSlot;
      snapshot: RoomSnapshot;
    }
  | {
      type: 'room:state';
      snapshot: RoomSnapshot;
    }
  | {
      type: 'room:error';
      code: string;
      message: string;
    }
  | {
      type: 'cursor:update';
      slot: PlayerSlot;
      x: number;
      z: number;
    }
  | {
      type: 'cube:tapped';
      slot: PlayerSlot;
      cubeId: number;
      colorIndex: number;
    }
  | {
      type: 'pair:matched';
      slot: PlayerSlot;
      cubeIds: [number, number];
      colorIndex: number;
      lampIndices: number[];
      snapshot: RoomSnapshot;
    }
  | {
      type: 'pair:mismatched';
      slot: PlayerSlot;
      cubeIds: [number, number];
      nextTurn: PlayerSlot;
      snapshot: RoomSnapshot;
    }
  | {
      type: 'game:finished';
      winner: PlayerSlot;
      snapshot: RoomSnapshot;
    };
