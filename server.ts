import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  applyCubeSelection,
  canSelectCube,
  CHECK_PHASE_DURATION_MS,
  createInitialRoomState,
  resetForRematch,
  resolveCheckPhase,
  ServerRoomState,
  toClientSnapshot,
} from './src/game/rules.ts';
import {
  ClientToServerMessage,
  OpenRoomListing,
  PlayerSlot,
  ServerToClientMessage,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomRuntime {
  state: ServerRoomState;
  clients: Record<PlayerSlot, WebSocket | null>;
  checkTimer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
}

const rooms = new Map<string, RoomRuntime>();
const socketMeta = new WeakMap<WebSocket, { roomCode: string; slot: PlayerSlot }>();

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function sendMsg(ws: WebSocket | null, payload: ServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: RoomRuntime, payload: ServerToClientMessage): void {
  sendMsg(room.clients[1], payload);
  sendMsg(room.clients[2], payload);
}

function clearRoomTimer(room: RoomRuntime): void {
  if (room.checkTimer) {
    clearTimeout(room.checkTimer);
    room.checkTimer = null;
  }
}

function detachSocket(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;

  if (room.clients[meta.slot] === ws) {
    room.clients[meta.slot] = null;
    room.state.players[meta.slot] = {
      ...room.state.players[meta.slot],
      connected: false,
    };

    const otherSlot: PlayerSlot = meta.slot === 1 ? 2 : 1;
    const otherClient = room.clients[otherSlot];

    if (!otherClient) {
      clearRoomTimer(room);
      rooms.delete(meta.roomCode);
      return;
    }

    if (room.state.phase === 'playing' || room.state.phase === 'checking') {
      clearRoomTimer(room);
      room.state.phase = 'disconnected';
    }

    sendMsg(otherClient, {
      type: 'room:state',
      snapshot: toClientSnapshot(room.state),
    });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const openRooms: OpenRoomListing[] = [];
    for (const room of rooms.values()) {
      if (room.state.phase === 'waiting' && room.clients[1] && !room.clients[2]) {
        openRooms.push({
          roomCode: room.state.roomCode,
          preset: room.state.preset,
          hostName: room.state.players[1].name,
          hostHand: room.state.players[1].handModel,
          createdAt: room.createdAt,
        });
      }
    }
    openRooms.sort((a, b) => b.createdAt - a.createdAt);
    res.json({ rooms: openRooms });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:create') {
        detachSocket(ws);
        const code = generateRoomCode();
        const preset = msg.preset === '2x2' ? '2x2' : '6x5';
        const handModel =
          msg.handModel === 'skeleton' || msg.handModel === 'crystal' ? msg.handModel : 'claw';
        const state = createInitialRoomState(code, preset, msg.playerName, handModel);

        const room: RoomRuntime = {
          state,
          clients: { 1: ws, 2: null },
          checkTimer: null,
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        socketMeta.set(ws, { roomCode: code, slot: 1 });

        sendMsg(ws, {
          type: 'room:joined',
          slot: 1,
          snapshot: toClientSnapshot(state),
        });
        return;
      }

      if (msg.type === 'room:join') {
        detachSocket(ws);
        const code = String(msg.roomCode || '')
          .trim()
          .toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendMsg(ws, {
            type: 'room:error',
            code: 'ROOM_NOT_FOUND',
            message: `Raum "${code}" wurde nicht gefunden.`,
          });
          return;
        }
        if (room.clients[2]) {
          sendMsg(ws, {
            type: 'room:error',
            code: 'ROOM_FULL',
            message: `Raum "${code}" ist bereits voll (2/2 Spieler).`,
          });
          return;
        }

        const handModel =
          msg.handModel === 'skeleton' || msg.handModel === 'crystal' ? msg.handModel : 'skeleton';
        room.clients[2] = ws;
        room.state.players[2] = {
          slot: 2,
          name: String(msg.playerName || '').trim() || 'Spieler 2',
          handModel,
          score: 0,
          connected: true,
        };
        room.state.phase = 'playing';
        room.state.currentTurn = 1;

        socketMeta.set(ws, { roomCode: code, slot: 2 });

        const snap = toClientSnapshot(room.state);
        sendMsg(ws, {
          type: 'room:joined',
          slot: 2,
          snapshot: snap,
        });
        sendMsg(room.clients[1], {
          type: 'room:state',
          snapshot: snap,
        });
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (msg.type === 'player:set_hand') {
        const handModel =
          msg.handModel === 'skeleton' || msg.handModel === 'crystal' ? msg.handModel : 'claw';
        room.state.players[meta.slot] = {
          ...room.state.players[meta.slot],
          handModel,
        };
        broadcastRoom(room, {
          type: 'room:state',
          snapshot: toClientSnapshot(room.state),
        });
        return;
      }

      if (msg.type === 'cursor:move') {
        if (room.state.currentTurn !== meta.slot) return;
        const x = Math.max(-5, Math.min(5, Number(msg.x) || 0));
        const z = Math.max(-5, Math.min(5, Number(msg.z) || 0));
        const otherSlot: PlayerSlot = meta.slot === 1 ? 2 : 1;
        sendMsg(room.clients[otherSlot], {
          type: 'cursor:update',
          slot: meta.slot,
          x,
          z,
        });
        return;
      }

      if (msg.type === 'cube:select') {
        const check = canSelectCube(room.state, meta.slot, msg.cubeId);
        if (!check.ok) {
          return;
        }
        const selection = applyCubeSelection(room.state, meta.slot, msg.cubeId);
        room.state = selection.state;

        broadcastRoom(room, {
          type: 'cube:tapped',
          slot: meta.slot,
          cubeId: msg.cubeId,
          colorIndex: selection.cubeColorIndex,
        });
        broadcastRoom(room, {
          type: 'room:state',
          snapshot: toClientSnapshot(room.state),
        });

        if (selection.shouldScheduleCheck) {
          clearRoomTimer(room);
          room.checkTimer = setTimeout(() => {
            room.checkTimer = null;
            if (room.state.phase !== 'checking') return;
            const resolution = resolveCheckPhase(room.state);
            room.state = resolution.state;
            const snap = toClientSnapshot(room.state);

            if (resolution.matched) {
              broadcastRoom(room, {
                type: 'pair:matched',
                slot: meta.slot,
                cubeIds: resolution.cubeIds,
                colorIndex: resolution.colorIndex,
                lampIndices: resolution.litLampIndices,
                snapshot: snap,
              });
              if (resolution.finished && resolution.winner) {
                broadcastRoom(room, {
                  type: 'game:finished',
                  winner: resolution.winner,
                  snapshot: snap,
                });
              }
            } else {
              broadcastRoom(room, {
                type: 'pair:mismatched',
                slot: meta.slot,
                cubeIds: resolution.cubeIds,
                nextTurn: resolution.nextTurn,
                snapshot: snap,
              });
            }
          }, CHECK_PHASE_DURATION_MS);
        }
        return;
      }

      if (msg.type === 'game:rematch') {
        clearRoomTimer(room);
        room.state = resetForRematch(room.state);
        broadcastRoom(room, {
          type: 'room:state',
          snapshot: toClientSnapshot(room.state),
        });
      }
    });

    ws.on('close', () => {
      detachSocket(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Cube Memory server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cube Memory server:', err);
  process.exit(1);
});
