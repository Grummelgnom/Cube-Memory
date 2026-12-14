import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPOSITION_BPM,
  getStepDurationSeconds,
  getStepEvents,
  LAMP_STEMS,
  midiToFreq,
  TOTAL_STEPS,
} from './composition';

// D Natural Minor pitch classes: D(2), E(4), F(5), G(7), A(9), Bb(10), C(0)
const D_NATURAL_MINOR_PITCH_CLASSES = new Set([0, 2, 4, 5, 7, 9, 10]);

test('all 15 lamps have unique synchronized stem definitions across drums, bass, harmony, and melody', () => {
  assert.equal(LAMP_STEMS.length, 15);
  const names = new Set(LAMP_STEMS.map((s) => s.name));
  assert.equal(names.size, 15);

  const categories = new Set(LAMP_STEMS.map((s) => s.category));
  assert.equal(categories.has('drums'), true);
  assert.equal(categories.has('bass'), true);
  assert.equal(categories.has('harmony'), true);
  assert.equal(categories.has('melody'), true);
});

test('every lamp stem triggers valid musical events within the 64-step 4-bar loop', () => {
  const seenDrumVoices = new Set<string>();

  for (let lampIndex = 0; lampIndex < LAMP_STEMS.length; lampIndex++) {
    let eventCount = 0;
    for (let step = 0; step < TOTAL_STEPS; step++) {
      const ev = getStepEvents(lampIndex, step);
      eventCount += ev.notes.length + ev.drums.length;

      for (const note of ev.notes) {
        assert.ok(note.midi.length > 0);
        assert.ok(note.velocity > 0 && note.velocity <= 1);
        assert.ok(note.durationSteps > 0);
        for (const m of note.midi) {
          assert.equal(
            D_NATURAL_MINOR_PITCH_CLASSES.has(m % 12),
            true,
            `Lamp ${lampIndex} MIDI note ${m} must belong to D Natural Minor`,
          );
        }
      }

      for (const drum of ev.drums) {
        seenDrumVoices.add(drum.voice);
        assert.ok(drum.velocity > 0 && drum.velocity <= 1);
      }
    }

    assert.ok(eventCount > 0, `Lamp ${lampIndex} (${LAMP_STEMS[lampIndex].name}) must emit events`);
  }

  // Verify rich individual drum kit elements (hi-hats, toms, kick, snare/clap, rim, shaker, ride/crash)
  for (const required of [
    'kick',
    'closedHat',
    'openHat',
    'snare',
    'clap',
    'rim',
    'tomLow',
    'tomMid',
    'tomHigh',
    'shaker',
    'ride',
    'crash',
  ]) {
    assert.equal(seenDrumVoices.has(required), true, `Missing drum voice: ${required}`);
  }
});

test('step timing and MIDI-to-frequency conversion are exact', () => {
  const stepSec = getStepDurationSeconds(COMPOSITION_BPM);
  assert.ok(Math.abs(stepSec - 60 / 104 / 4) < 1e-9);
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6);
});
