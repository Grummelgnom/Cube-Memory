import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCubeSelection,
  canSelectCube,
  createInitialRoomState,
  getCubeWorldPosition,
  getGridDimensions,
  isOpponentHandVisible,
  isOwnHandVisible,
  resetForRematch,
  resolveCheckPhase,
  toClientSnapshot,
  TOTAL_ROOM_LAMPS,
} from './rules';

test('6x5 grid has 30 cubes, 15 pairs, and 15 unlit lamps', () => {
  const dims = getGridDimensions('6x5');
  assert.equal(dims.cols, 6);
  assert.equal(dims.rows, 5);
  assert.equal(dims.totalCubes, 30);
  assert.equal(dims.totalPairs, 15);

  const state = createInitialRoomState('ABCD', '6x5', 'Alice', 'claw', () => 0.42);
  assert.equal(state.cubes.length, 30);
  assert.equal(state.lamps.length, TOTAL_ROOM_LAMPS);
  assert.equal(state.lamps.every((l) => !l.lit), true);
  assert.equal(state.phase, 'waiting');

  const pairCounts = new Map<number, number>();
  for (const cube of state.cubes) {
    pairCounts.set(cube.pairId, (pairCounts.get(cube.pairId) ?? 0) + 1);
  }
  assert.equal(pairCounts.size, 15);
  for (const count of pairCounts.values()) {
    assert.equal(count, 2);
  }
});

test('toClientSnapshot hides colorIndex on inactive cubes', () => {
  const state = createInitialRoomState('ABCD', '6x5', 'Alice', 'claw');
  state.phase = 'playing';
  const snap = toClientSnapshot(state);
  assert.equal(snap.cubes.every((c) => c.colorIndex === null), true);

  const { state: s1 } = applyCubeSelection(state, 1, 0);
  const snapAfterOne = toClientSnapshot(s1);
  assert.notEqual(snapAfterOne.cubes[0].colorIndex, null);
  assert.equal(snapAfterOne.cubes[1].colorIndex, null);
});

test('turn enforcement blocks out-of-turn player and duplicate cube clicks', () => {
  const state = createInitialRoomState('ABCD', '6x5', 'Alice', 'claw');
  state.phase = 'playing';
  state.currentTurn = 1;

  assert.equal(canSelectCube(state, 2, 0).ok, false);
  assert.equal(canSelectCube(state, 1, 0).ok, true);

  const { state: afterFirst } = applyCubeSelection(state, 1, 0);
  assert.equal(afterFirst.phase, 'playing');
  assert.equal(canSelectCube(afterFirst, 1, 0).ok, false);
});

test('mismatch switches turn and resets selected cubes back to inactive', () => {
  const state = createInitialRoomState('ABCD', '6x5', 'Alice', 'claw', () => 0.1);
  state.phase = 'playing';

  const first = state.cubes[0];
  const mismatchCube = state.cubes.find((c) => c.pairId !== first.pairId)!;

  const { state: s1 } = applyCubeSelection(state, 1, first.id);
  const { state: s2, shouldScheduleCheck } = applyCubeSelection(s1, 1, mismatchCube.id);
  assert.equal(shouldScheduleCheck, true);
  assert.equal(s2.phase, 'checking');

  const res = resolveCheckPhase(s2);
  assert.equal(res.matched, false);
  assert.equal(res.nextTurn, 2);
  assert.equal(res.state.currentTurn, 2);
  assert.equal(res.state.phase, 'playing');
  assert.equal(res.state.cubes[first.id].status, 'inactive');
  assert.equal(res.state.cubes[mismatchCube.id].status, 'inactive');
  assert.equal(res.state.players[1].score, 0);
});

test('match increments score, keeps turn, ignites a lamp, and ends without tie in 6x5', () => {
  let state = createInitialRoomState('ABCD', '6x5', 'Alice', 'claw', () => 0.3);
  state.phase = 'playing';
  state.players[2].connected = true;

  // Resolve all 15 pairs alternating or directly by player 1 / 2
  const byPair = new Map<number, number[]>();
  for (const cube of state.cubes) {
    const arr = byPair.get(cube.pairId) ?? [];
    arr.push(cube.id);
    byPair.set(cube.pairId, arr);
  }

  let pairNum = 0;
  for (const [pairId, [idA, idB]] of byPair.entries()) {
    pairNum++;
    const activeSlot = state.currentTurn;
    const { state: s1 } = applyCubeSelection(state, activeSlot, idA);
    const { state: s2 } = applyCubeSelection(s1, activeSlot, idB);
    const res = resolveCheckPhase(s2);
    assert.equal(res.matched, true);
    assert.equal(res.litLampIndices.length, 1);
    state = res.state;
    assert.equal(state.lamps[pairNum - 1].lit, true);
    assert.equal(state.lamps[pairNum - 1].colorIndex, pairId);
    if (pairNum < 15) {
      assert.equal(state.phase, 'playing');
      assert.equal(state.currentTurn, activeSlot);
    } else {
      assert.equal(state.phase, 'finished');
      assert.equal(state.winner, 1);
      assert.equal(state.players[1].score, 15);
      assert.equal(state.players[2].score, 0);
    }
  }
});

test('hand visibility follows GDD 4.4 rule strictly', () => {
  assert.equal(isOpponentHandVisible('playing', 1, 1), false);
  assert.equal(isOpponentHandVisible('playing', 2, 1), true);
  assert.equal(isOwnHandVisible('playing', 1, 1), true);
  assert.equal(isOwnHandVisible('playing', 2, 1), false);
});

test('cube world positions are evenly spaced and centered around origin', () => {
  const topLeft = getCubeWorldPosition(0, 0, 5, 6);
  const bottomRight = getCubeWorldPosition(4, 5, 5, 6);
  assert.ok(Math.abs(topLeft.x + bottomRight.x) < 1e-6);
  assert.ok(Math.abs(topLeft.z + bottomRight.z) < 1e-6);
});

test('resetForRematch resets scores and lamps while keeping connected players', () => {
  const state = createInitialRoomState('ABCD', '2x2', 'Alice', 'claw');
  state.players[2].connected = true;
  state.players[1].score = 2;
  state.foundPairs = 2;
  state.phase = 'finished';

  const rematch = resetForRematch(state);
  assert.equal(rematch.phase, 'playing');
  assert.equal(rematch.players[1].score, 0);
  assert.equal(rematch.players[2].score, 0);
  assert.equal(rematch.foundPairs, 0);
  assert.equal(rematch.lamps.every((l) => !l.lit), true);
});
