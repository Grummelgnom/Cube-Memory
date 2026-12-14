import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClientToServerMessage,
  GridPreset,
  HandModelId,
  OpenRoomListing,
  PlayerSlot,
  RoomSnapshot,
  ServerToClientMessage,
} from '../game/types';

export interface RoomEventHandlers {
  onCubeTapped?: (slot: PlayerSlot, cubeId: number, colorIndex: number) => void;
  onPairMatched?: (
    slot: PlayerSlot,
    cubeIds: [number, number],
    colorIndex: number,
    lampIndices: number[],
  ) => void;
  onPairMismatched?: (
    slot: PlayerSlot,
    cubeIds: [number, number],
    nextTurn: PlayerSlot,
  ) => void;
  onCursorUpdate?: (slot: PlayerSlot, x: number, z: number) => void;
  onGameFinished?: (winner: PlayerSlot) => void;
}

export function useMultiplayerRoom(handlers: RoomEventHandlers) {
  const [connected, setConnected] = useState(false);
  const [mySlot, setMySlot] = useState<PlayerSlot | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openRooms, setOpenRooms] = useState<OpenRoomListing[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef<RoomEventHandlers>(handlers);
  handlersRef.current = handlers;

  const pendingMessageRef = useRef<ClientToServerMessage | null>(null);

  const connectSocket = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return wsRef.current;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setErrorMessage(null);
      if (pendingMessageRef.current) {
        ws.send(JSON.stringify(pendingMessageRef.current));
        pendingMessageRef.current = null;
      }
    };

    ws.onmessage = (event) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerToClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:joined') {
        setMySlot(msg.slot);
        setSnapshot(msg.snapshot);
        setErrorMessage(null);
      } else if (msg.type === 'room:state') {
        setSnapshot(msg.snapshot);
      } else if (msg.type === 'room:error') {
        setErrorMessage(msg.message);
      } else if (msg.type === 'cursor:update') {
        handlersRef.current.onCursorUpdate?.(msg.slot, msg.x, msg.z);
      } else if (msg.type === 'cube:tapped') {
        handlersRef.current.onCubeTapped?.(msg.slot, msg.cubeId, msg.colorIndex);
      } else if (msg.type === 'pair:matched') {
        setSnapshot(msg.snapshot);
        handlersRef.current.onPairMatched?.(
          msg.slot,
          msg.cubeIds,
          msg.colorIndex,
          msg.lampIndices,
        );
      } else if (msg.type === 'pair:mismatched') {
        setSnapshot(msg.snapshot);
        handlersRef.current.onPairMismatched?.(msg.slot, msg.cubeIds, msg.nextTurn);
      } else if (msg.type === 'game:finished') {
        setSnapshot(msg.snapshot);
        handlersRef.current.onGameFinished?.(msg.winner);
      }
    };

    ws.onclose = () => {
      setConnected(false);
    };

    ws.onerror = () => {
      setErrorMessage('Verbindung zum Spielserver unterbrochen.');
    };

    return ws;
  }, []);

  useEffect(() => {
    connectSocket();
    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connectSocket]);

  const send = useCallback(
    (msg: ClientToServerMessage) => {
      const ws = connectSocket();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      } else {
        pendingMessageRef.current = msg;
      }
    },
    [connectSocket],
  );

  const fetchOpenRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: OpenRoomListing[] };
      if (Array.isArray(data.rooms)) {
        setOpenRooms(data.rooms);
      }
    } catch {
      // ignore transient poll failures
    }
  }, []);

  const createRoom = useCallback(
    (playerName: string, handModel: HandModelId, preset: GridPreset) => {
      setErrorMessage(null);
      send({
        type: 'room:create',
        playerName,
        handModel,
        preset,
      });
    },
    [send],
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string, handModel: HandModelId) => {
      setErrorMessage(null);
      send({
        type: 'room:join',
        roomCode: roomCode.trim().toUpperCase(),
        playerName,
        handModel,
      });
    },
    [send],
  );

  const selectCube = useCallback(
    (cubeId: number) => {
      send({ type: 'cube:select', cubeId });
    },
    [send],
  );

  const emitCursorMove = useCallback(
    (x: number, z: number) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'cursor:move', x, z }));
      }
    },
    [],
  );

  const changeHandModel = useCallback(
    (handModel: HandModelId) => {
      send({ type: 'player:set_hand', handModel });
    },
    [send],
  );

  const requestRematch = useCallback(() => {
    send({ type: 'game:rematch' });
  }, [send]);

  const leaveRoom = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setSnapshot(null);
    setMySlot(null);
    setErrorMessage(null);
    setTimeout(() => {
      connectSocket();
    }, 50);
  }, [connectSocket]);

  return {
    connected,
    mySlot,
    snapshot,
    errorMessage,
    openRooms,
    clearError: () => setErrorMessage(null),
    fetchOpenRooms,
    createRoom,
    joinRoom,
    selectCube,
    emitCursorMove,
    changeHandModel,
    requestRematch,
    leaveRoom,
  };
}
