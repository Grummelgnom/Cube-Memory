export const COMPOSITION_BPM = 104;
export const STEPS_PER_BAR = 16;
export const TOTAL_BARS = 4;
export const TOTAL_STEPS = STEPS_PER_BAR * TOTAL_BARS; // 64 steps (4-bar loop)

export type StemCategory = 'drums' | 'bass' | 'harmony' | 'melody';

export type DrumVoice =
  | 'kick'
  | 'closedHat'
  | 'openHat'
  | 'snare'
  | 'clap'
  | 'rim'
  | 'tomLow'
  | 'tomMid'
  | 'tomHigh'
  | 'shaker'
  | 'ride'
  | 'crash';

export type SynthVoice =
  | 'sub'
  | 'arp'
  | 'rhodes'
  | 'bass'
  | 'kalimba'
  | 'strings'
  | 'lead';

export interface NoteEvent {
  voice: SynthVoice;
  midi: number[];
  velocity: number;
  durationSteps: number;
  echoSend?: number;
}

export interface DrumEvent {
  voice: DrumVoice;
  velocity: number;
  timingOffsetSteps?: number;
  echoSend?: number;
}

export interface StepEvents {
  notes: NoteEvent[];
  drums: DrumEvent[];
}

export interface LampStemDef {
  index: number;
  name: string;
  category: StemCategory;
  gain: number;
}

/**
 * 15 distinct synchronized musical stems — one per lamp in Cube Memory.
 * Together they form a cohesive 4-bar composition in D Natural Minor at 104 BPM.
 */
export const LAMP_STEMS: readonly LampStemDef[] = [
  { index: 0, name: 'Sub-Bass', category: 'bass', gain: 0.72 },
  { index: 1, name: 'Deep Kick', category: 'drums', gain: 0.85 },
  { index: 2, name: 'Glas-Arpeggio', category: 'melody', gain: 0.42 },
  { index: 3, name: 'Closed Hi-Hat', category: 'drums', gain: 0.44 },
  { index: 4, name: 'E-Piano Chords', category: 'harmony', gain: 0.46 },
  { index: 5, name: 'Rimshot & Wood', category: 'drums', gain: 0.5 },
  { index: 6, name: 'Groove-Bass', category: 'bass', gain: 0.54 },
  { index: 7, name: 'Open Hi-Hat', category: 'drums', gain: 0.42 },
  { index: 8, name: 'Toms-Ensemble', category: 'drums', gain: 0.62 },
  { index: 9, name: 'Shaker & Tambourin', category: 'drums', gain: 0.36 },
  { index: 10, name: 'Snare & Clap', category: 'drums', gain: 0.64 },
  { index: 11, name: 'Kalimba-Melodie', category: 'melody', gain: 0.48 },
  { index: 12, name: 'Ride & Crash', category: 'drums', gain: 0.38 },
  { index: 13, name: 'Chor-Streicher', category: 'harmony', gain: 0.4 },
  { index: 14, name: 'Finale Lead-Synth', category: 'melody', gain: 0.5 },
] as const;

export function getStepDurationSeconds(bpm: number = COMPOSITION_BPM): number {
  return 60 / bpm / 4;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 4-bar chord progression strictly in D Natural Minor (D, E, F, G, A, Bb, C):
// Bar 0: Dm9    | Bar 1: BbMaj7 | Bar 2: Gm9    | Bar 3: Am7
const BAR_CHORDS: readonly number[][] = [
  [50, 53, 57, 60, 64], // Dm9:    D3, F3, A3, C4, E4
  [46, 50, 53, 57, 62], // BbMaj7: Bb2, D3, F3, A3, D4
  [43, 46, 50, 53, 57], // Gm9:    G2, Bb2, D3, F3, A3
  [45, 48, 52, 55, 60], // Am7:    A2, C3, E3, G3, C4
];

const BAR_ROOTS_SUB = [38, 34, 31, 33] as const; // D2, Bb1, G1, A1

const ARP_DEGREE_PATTERN = [0, 2, 4, 3, 1, 2, 4, 2, 0, 2, 3, 4, 2, 1, 3, 4] as const;

const KALIMBA_PATTERNS: readonly (readonly (number | null)[])[] = [
  [69, null, null, 72, null, null, 74, null, null, null, 76, null, 74, null, 72, null], // Bar 0
  [69, null, null, 70, null, null, 74, null, null, null, 77, null, 74, null, 70, null], // Bar 1
  [67, null, null, 70, null, null, 74, null, null, null, 77, null, 74, null, 72, null], // Bar 2
  [69, null, null, 72, null, null, 76, null, null, null, 79, null, 76, null, 72, null], // Bar 3
];

const LEAD_PATTERNS: readonly (readonly { step: number; midi: number; dur: number; vel: number }[])[] = [
  [
    { step: 0, midi: 77, dur: 3, vel: 0.9 }, // F5
    { step: 3, midi: 76, dur: 3, vel: 0.8 }, // E5
    { step: 6, midi: 74, dur: 4, vel: 0.85 }, // D5
    { step: 12, midi: 72, dur: 2, vel: 0.75 }, // C5
    { step: 14, midi: 74, dur: 2, vel: 0.82 }, // D5
  ],
  [
    { step: 0, midi: 77, dur: 4, vel: 0.92 }, // F5
    { step: 6, midi: 81, dur: 4, vel: 0.95 }, // A5
    { step: 10, midi: 79, dur: 3, vel: 0.85 }, // G5
    { step: 14, midi: 77, dur: 2, vel: 0.8 }, // F5
  ],
  [
    { step: 0, midi: 79, dur: 4, vel: 0.9 }, // G5
    { step: 4, midi: 74, dur: 3, vel: 0.82 }, // D5
    { step: 8, midi: 82, dur: 4, vel: 0.96 }, // Bb5
    { step: 12, midi: 81, dur: 2, vel: 0.86 }, // A5
    { step: 14, midi: 79, dur: 2, vel: 0.82 }, // G5
  ],
  [
    { step: 0, midi: 76, dur: 4, vel: 0.88 }, // E5
    { step: 4, midi: 79, dur: 3, vel: 0.85 }, // G5
    { step: 8, midi: 77, dur: 3, vel: 0.84 }, // F5
    { step: 11, midi: 76, dur: 2, vel: 0.78 }, // E5
    { step: 13, midi: 74, dur: 3, vel: 0.86 }, // D5
  ],
];

/**
 * Computes all musical events for a single lamp stem at a given 16th-note step (0..63).
 */
export function getStepEvents(stemIndex: number, rawStep: number): StepEvents {
  const step = ((rawStep % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
  const bar = Math.floor(step / STEPS_PER_BAR);
  const s = step % STEPS_PER_BAR;
  const chord = BAR_CHORDS[bar];
  const rootSub = BAR_ROOTS_SUB[bar];

  const notes: NoteEvent[] = [];
  const drums: DrumEvent[] = [];

  switch (stemIndex) {
    case 0: {
      // Sub-Bass
      if (s === 0) {
        notes.push({ voice: 'sub', midi: [rootSub], velocity: 0.95, durationSteps: 5.5 });
      } else if (s === 6) {
        notes.push({ voice: 'sub', midi: [rootSub], velocity: 0.85, durationSteps: 7.2 });
      } else if (s === 14) {
        notes.push({ voice: 'sub', midi: [rootSub + 12], velocity: 0.7, durationSteps: 1.7 });
      }
      break;
    }

    case 1: {
      // Deep Kick
      if (s === 0 || s === 4 || s === 8 || s === 12) {
        drums.push({ voice: 'kick', velocity: s === 0 ? 1.0 : 0.9 });
      } else if ((bar === 1 || bar === 3) && s === 14) {
        drums.push({ voice: 'kick', velocity: 0.56 });
      }
      break;
    }

    case 2: {
      // Glas-Arpeggio (sparkles on 16ths/8ths)
      const deg = ARP_DEGREE_PATTERN[s];
      const baseNote = chord[deg] + 12; // octave up into crystal register
      const accent = s % 4 === 0 ? 0.88 : s % 2 === 0 ? 0.68 : 0.48;
      notes.push({
        voice: 'arp',
        midi: [baseNote],
        velocity: accent,
        durationSteps: 1.15,
        echoSend: 0.42,
      });
      break;
    }

    case 3: {
      // Closed Hi-Hat (16th groove with gentle swing on odd 16ths)
      const swing = s % 2 === 1 ? 0.14 : 0;
      const vel = s % 4 === 2 ? 0.82 : s % 4 === 0 ? 0.5 : 0.28;
      // Leave tiny pocket when open hat rings strongly at bar end
      if (!(bar % 2 === 1 && s === 14)) {
        drums.push({ voice: 'closedHat', velocity: vel, timingOffsetSteps: swing });
      }
      break;
    }

    case 4: {
      // E-Piano Chords
      const voicing = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[3] + 12];
      if (s === 0) {
        notes.push({
          voice: 'rhodes',
          midi: voicing,
          velocity: 0.88,
          durationSteps: 5.5,
          echoSend: 0.2,
        });
      } else if (s === 6) {
        notes.push({
          voice: 'rhodes',
          midi: voicing,
          velocity: 0.68,
          durationSteps: 4.5,
          echoSend: 0.25,
        });
      } else if (bar === 3 && s === 12) {
        notes.push({
          voice: 'rhodes',
          midi: [60, 64, 67, 72], // Cmaj/A turnaround lift
          velocity: 0.72,
          durationSteps: 3.5,
          echoSend: 0.25,
        });
      }
      break;
    }

    case 5: {
      // Rimshot & Wood Percussion
      if (s === 4 || s === 12) {
        drums.push({ voice: 'rim', velocity: 0.84, echoSend: 0.35 });
      } else if (s === 7 || (bar % 2 === 1 && s === 14)) {
        drums.push({
          voice: 'rim',
          velocity: 0.56,
          timingOffsetSteps: s === 7 ? 0.12 : 0,
          echoSend: 0.35,
        });
      }
      break;
    }

    case 6: {
      // Groove-Bass (interlocking octave/fifth synth bass)
      if (s === 0) {
        notes.push({ voice: 'bass', midi: [rootSub], velocity: 0.86, durationSteps: 2.2 });
      } else if (s === 3) {
        notes.push({
          voice: 'bass',
          midi: [rootSub + 12],
          velocity: 0.74,
          durationSteps: 1.5,
        });
      } else if (s === 6) {
        notes.push({ voice: 'bass', midi: [rootSub + 7], velocity: 0.78, durationSteps: 1.6 });
      } else if (s === 8) {
        notes.push({ voice: 'bass', midi: [rootSub], velocity: 0.84, durationSteps: 1.6 });
      } else if (s === 10) {
        notes.push({ voice: 'bass', midi: [rootSub + 12], velocity: 0.76, durationSteps: 1.5 });
      } else if (s === 14) {
        const seventhOffset = bar === 1 ? 11 : 10;
        notes.push({ voice: 'bass', midi: [rootSub + seventhOffset], velocity: 0.7, durationSteps: 1.4 });
      }
      break;
    }

    case 7: {
      // Open Hi-Hat (breathing off-beats)
      if (s === 2 || s === 10) {
        drums.push({ voice: 'openHat', velocity: 0.62 });
      } else if (bar % 2 === 1 && s === 14) {
        drums.push({ voice: 'openHat', velocity: 0.78 });
      }
      break;
    }

    case 8: {
      // Toms-Ensemble (Low, Mid, High tuned percussion + bar 2 & 4 fills)
      if (bar === 0 || bar === 2) {
        if (s === 11) drums.push({ voice: 'tomMid', velocity: 0.72, timingOffsetSteps: 0.1 });
        if (s === 14) drums.push({ voice: 'tomLow', velocity: 0.78 });
      } else if (bar === 1) {
        if (s === 10) drums.push({ voice: 'tomHigh', velocity: 0.82 });
        if (s === 12) drums.push({ voice: 'tomMid', velocity: 0.84 });
        if (s === 14) drums.push({ voice: 'tomLow', velocity: 0.9 });
      } else if (bar === 3) {
        if (s === 8) drums.push({ voice: 'tomHigh', velocity: 0.78 });
        if (s === 10) drums.push({ voice: 'tomHigh', velocity: 0.74 });
        if (s === 11) drums.push({ voice: 'tomMid', velocity: 0.82, timingOffsetSteps: 0.08 });
        if (s === 13) drums.push({ voice: 'tomMid', velocity: 0.8, timingOffsetSteps: 0.08 });
        if (s === 14) drums.push({ voice: 'tomLow', velocity: 0.92 });
        if (s === 15) drums.push({ voice: 'tomLow', velocity: 0.84, timingOffsetSteps: 0.08 });
      }
      break;
    }

    case 9: {
      // Shaker & Tambourin (silky continuous 16ths)
      const swing = s % 2 === 1 ? 0.14 : 0;
      const accent = s === 4 || s === 12 ? 0.86 : s % 4 === 2 ? 0.62 : 0.34;
      drums.push({ voice: 'shaker', velocity: accent, timingOffsetSteps: swing });
      break;
    }

    case 10: {
      // Snare & Clap (tight backbeat on 2 and 4)
      if (s === 4 || s === 12) {
        drums.push({ voice: 'snare', velocity: 0.84, echoSend: 0.18 });
        drums.push({ voice: 'clap', velocity: 0.82, echoSend: 0.25 });
      } else if (bar === 3 && s === 15) {
        drums.push({ voice: 'snare', velocity: 0.42, timingOffsetSteps: 0.1, echoSend: 0.15 });
      }
      break;
    }

    case 11: {
      // Kalimba-Melodie (warm wooden mallet counter-motif)
      const kalimbaNote = KALIMBA_PATTERNS[bar][s];
      if (kalimbaNote !== null) {
        notes.push({
          voice: 'kalimba',
          midi: [kalimbaNote],
          velocity: s === 0 || s === 10 ? 0.86 : 0.72,
          durationSteps: 1.8,
          echoSend: 0.32,
        });
      }
      break;
    }

    case 12: {
      // Ride & Crash (Crash on phrase start step 0, shimmering Ride on 8ths)
      if (step === 0) {
        drums.push({ voice: 'crash', velocity: 0.88, echoSend: 0.28 });
      }
      if (s % 2 === 0) {
        drums.push({ voice: 'ride', velocity: s % 4 === 0 ? 0.76 : 0.44 });
      }
      break;
    }

    case 13: {
      // Chor-Streicher (sweeping sustained harmonic choir/strings pad)
      if (s === 0) {
        const stringVoicing = [chord[2] + 12, chord[3] + 12, chord[4] + 12];
        notes.push({
          voice: 'strings',
          midi: stringVoicing,
          velocity: 0.85,
          durationSteps: 15.2,
          echoSend: 0.22,
        });
      }
      break;
    }

    case 14: {
      // Finale Lead-Synth (expressive solo hook crowning all 15 lamps)
      const hit = LEAD_PATTERNS[bar].find((n) => n.step === s);
      if (hit) {
        notes.push({
          voice: 'lead',
          midi: [hit.midi],
          velocity: hit.vel,
          durationSteps: hit.dur,
          echoSend: 0.42,
        });
      }
      break;
    }
  }

  return { notes, drums };
}
