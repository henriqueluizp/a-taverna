/**
 * Gerador procedural de áudio medieval original (.wav PCM 16-bit) para A Taverna.
 * 100% local, determinístico e sem dependências externas.
 *
 * Executar: pnpm tsx scripts/generate-audio.ts
 */
import fs from 'node:fs';
import path from 'node:path';

const SAMPLE_RATE = 22050;
const OUT_DIR = path.resolve(process.cwd(), 'apps/web/public/audio');

// PRNG determinístico para ruído/crepitados reproduzíveis
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function saveWav(filename: string, samples: Float32Array): void {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, filename), encodeWav(samples));
}

function normalize(samples: Float32Array, peakTarget = 0.85): Float32Array {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.abs(samples[i]!);
    if (v > peak) peak = v;
  }
  if (peak < 1e-6) return samples;
  const gain = peakTarget / peak;
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = samples[i]! * gain;
  }
  return samples;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Adiciona uma nota dedilhada estilo alaúde/harpa medieval (síntese aditiva com decaimento natural).
 */
function addPluck(
  buf: Float32Array,
  startSec: number,
  freq: number,
  durationSec: number,
  gain: number,
  brightness = 1.0,
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durationSec * SAMPLE_RATE);
  const attackSamples = Math.max(1, Math.floor(0.006 * SAMPLE_RATE));

  for (let i = 0; i < len; i += 1) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SAMPLE_RATE;
    const attack = i < attackSamples ? i / attackSamples : 1;
    const env = attack * Math.exp(-t * (3.6 / Math.max(0.25, durationSec)));
    const s =
      Math.sin(2 * Math.PI * freq * t) * 0.62 +
      Math.sin(2 * Math.PI * freq * 2 * t) * 0.24 * brightness * Math.exp(-t * 4) +
      Math.sin(2 * Math.PI * freq * 3 * t) * 0.1 * brightness * Math.exp(-t * 7) +
      Math.sin(2 * Math.PI * freq * 4 * t) * 0.04 * brightness * Math.exp(-t * 10);
    buf[idx] = buf[idx]! + s * env * gain;
  }
}

/**
 * Adiciona uma nota sustentada de sopro/corneta medieval (para fanfarras e suspense).
 */
function addHorn(
  buf: Float32Array,
  startSec: number,
  freq: number,
  durationSec: number,
  gain: number,
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durationSec * SAMPLE_RATE);
  const attack = Math.floor(0.035 * SAMPLE_RATE);
  const release = Math.floor(0.08 * SAMPLE_RATE);

  for (let i = 0; i < len; i += 1) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SAMPLE_RATE;
    let env = 1;
    if (i < attack) env = i / attack;
    else if (i > len - release) env = Math.max(0, (len - i) / release);
    const vib = 1 + Math.sin(2 * Math.PI * 5.2 * t) * 0.004;
    const f = freq * vib;
    const s =
      Math.sin(2 * Math.PI * f * t) * 0.52 +
      Math.sin(2 * Math.PI * f * 2 * t) * 0.28 +
      Math.sin(2 * Math.PI * f * 3 * t) * 0.14 +
      Math.sin(2 * Math.PI * f * 4 * t) * 0.06;
    buf[idx] = buf[idx]! + s * env * gain;
  }
}

function makeSeamlessLoop(buf: Float32Array, crossfadeSec = 0.25): Float32Array {
  const cf = Math.min(Math.floor(crossfadeSec * SAMPLE_RATE), Math.floor(buf.length / 4));
  for (let i = 0; i < cf; i += 1) {
    const t = i / cf;
    const endIdx = buf.length - cf + i;
    buf[i] = buf[i]! * t + buf[endIdx]! * (1 - t);
  }
  return buf.subarray(0, buf.length - cf);
}

// ============================================================================
// 1. Música de Taverna (loop suave medieval em Ré Dórico, ~16s)
// ============================================================================
function generateMusicTavern(): Float32Array {
  const bpm = 92;
  const beat = 60 / bpm;
  const totalBeats = 24; // 8 compassos em 3/4 (valsa medieval de taverna)
  const extraTail = 0.4;
  const totalSamples = Math.floor((totalBeats * beat + extraTail) * SAMPLE_RATE);
  const buf = new Float32Array(totalSamples);

  // Progressão Dórico: Dm - C - Dm - Am - Bb - C - Dm - A(sus)/Dm
  const chords: Array<{ bass: number; arp: number[] }> = [
    { bass: 50, arp: [62, 65, 69] }, // Dm
    { bass: 48, arp: [60, 64, 67] }, // C
    { bass: 50, arp: [62, 65, 69] }, // Dm
    { bass: 45, arp: [57, 60, 64] }, // Am
    { bass: 46, arp: [58, 62, 65] }, // Bb
    { bass: 48, arp: [60, 64, 67] }, // C
    { bass: 50, arp: [62, 65, 69] }, // Dm
    { bass: 45, arp: [57, 62, 64] }, // Asus4
  ];

  // Melodia medieval suave de alaúde
  const melody: Array<[number, number, number]> = [
    // [beatOffset, midiNote, durationBeats]
    [0, 74, 1.5], [1.5, 72, 0.5], [2, 69, 1.0],
    [3, 72, 1.5], [4.5, 71, 0.5], [5, 67, 1.0],
    [6, 69, 1.0], [7, 72, 1.0], [8, 74, 1.0],
    [9, 76, 1.5], [10.5, 74, 0.5], [11, 72, 1.0],
    [12, 74, 1.0], [13, 77, 1.0], [14, 74, 1.0],
    [15, 72, 1.5], [16.5, 69, 0.5], [17, 67, 1.0],
    [18, 69, 1.0], [19, 65, 1.0], [20, 69, 1.0],
    [21, 64, 1.5], [22.5, 67, 0.5], [23, 62, 1.0],
  ];

  chords.forEach((ch, bar) => {
    const barStart = bar * 3 * beat;
    // Bordão grave no tempo 1
    addPluck(buf, barStart, midiToFreq(ch.bass), beat * 2.8, 0.34, 0.5);
    // Arpejo suave nos 3 tempos
    ch.arp.forEach((note, idx) => {
      addPluck(buf, barStart + idx * beat, midiToFreq(note), beat * 1.6, 0.22, 0.75);
    });
  });

  for (const [b, midi, dur] of melody) {
    addPluck(buf, b * beat, midiToFreq(midi), dur * beat * 1.15, 0.32, 1.0);
  }

  return normalize(makeSeamlessLoop(buf, extraTail), 0.72);
}

// ============================================================================
// 2. Ambiente de Taverna (lareira crepitando + calor de salão, loop ~8s)
// ============================================================================
function generateAmbientTavern(): Float32Array {
  const duration = 8.4;
  const len = Math.floor(duration * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const rng = createRng(1337);

  // Ruído marrom suave (calor da lareira)
  let brown = 0;
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const white = rng() * 2 - 1;
    brown = (brown + 0.025 * white) / 1.025;
    lp = lp * 0.92 + brown * 0.08;
    const t = i / SAMPLE_RATE;
    // Respiração suave do fogo
    const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.35 * t);
    buf[i] = lp * 2.8 * swell;
  }

  // Estalos discretos de lenha na lareira
  const crackleCount = 46;
  for (let c = 0; c < crackleCount; c += 1) {
    const pos = Math.floor(rng() * (len - 800));
    const amp = 0.08 + rng() * 0.24;
    const crackLen = 40 + Math.floor(rng() * 140);
    for (let k = 0; k < crackLen; k += 1) {
      const env = Math.exp(-k / (crackLen * 0.25));
      buf[pos + k] = buf[pos + k]! + (rng() * 2 - 1) * env * amp;
    }
  }

  return normalize(makeSeamlessLoop(buf, 0.4), 0.55);
}

// ============================================================================
// 3. Efeitos Sonoros (SFX)
// ============================================================================
function generateCoinDrop(): Float32Array {
  const len = Math.floor(0.55 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const hits = [0, 0.065, 0.135];
  const baseFreqs = [2580, 3120, 2890];

  hits.forEach((startSec, h) => {
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const f0 = baseFreqs[h]!;
    for (let i = 0; i < len - startIdx; i += 1) {
      const t = i / SAMPLE_RATE;
      const env = Math.exp(-t * (14 + h * 2));
      const s =
        Math.sin(2 * Math.PI * f0 * t) * 0.5 +
        Math.sin(2 * Math.PI * f0 * 1.51 * t) * 0.3 +
        Math.sin(2 * Math.PI * f0 * 2.27 * t) * 0.2;
      buf[startIdx + i] = buf[startIdx + i]! + s * env * (0.9 - h * 0.18);
    }
  });
  return normalize(buf, 0.82);
}

function generateCardSlide(): Float32Array {
  const len = Math.floor(0.24 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const rng = createRng(404);
  let prev = 0;
  let hp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / len;
    const white = rng() * 2 - 1;
    // Bandpass simples para som de pergaminho deslizando na madeira
    hp = 0.78 * (hp + white - prev);
    prev = white;
    const env = Math.sin(Math.PI * t) * Math.exp(-t * 1.8);
    buf[i] = hp * env;
  }
  return normalize(buf, 0.75);
}

function generateWoodKnock(): Float32Array {
  const len = Math.floor(0.2 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const rng = createRng(707);
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const freq = 165 * Math.exp(-t * 14) + 75;
    const env = Math.exp(-t * 28);
    const body = Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 2.4 * t);
    const click = i < 160 ? (rng() * 2 - 1) * (1 - i / 160) * 0.45 : 0;
    buf[i] = (body + click) * env;
  }
  return normalize(buf, 0.85);
}

function generateMugClink(): Float32Array {
  const len = Math.floor(0.42 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 11);
    const ceramic =
      Math.sin(2 * Math.PI * 1180 * t) * 0.45 +
      Math.sin(2 * Math.PI * 1790 * t) * 0.35 +
      Math.sin(2 * Math.PI * 2640 * t) * 0.2;
    const wood = Math.sin(2 * Math.PI * 280 * t) * Math.exp(-t * 24) * 0.5;
    buf[i] = ceramic * env + wood;
  }
  return normalize(buf, 0.8);
}

function generateChallengeTension(): Float32Array {
  const len = Math.floor(1.1 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  // Batida grave + trítono tenso (D3 + G#3 + C4)
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const drumEnv = Math.exp(-t * 12);
    const drum = Math.sin(2 * Math.PI * (92 * Math.exp(-t * 5) + 46) * t) * drumEnv * 0.8;
    buf[i] = drum;
  }
  addHorn(buf, 0.05, midiToFreq(50), 0.95, 0.35); // D3
  addHorn(buf, 0.08, midiToFreq(56), 0.92, 0.32); // G#3
  addHorn(buf, 0.14, midiToFreq(62), 0.86, 0.25); // D4
  return normalize(buf, 0.82);
}

function generateBlockShield(): Float32Array {
  const len = Math.floor(0.55 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const rng = createRng(909);
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 8.5);
    const clang =
      Math.sin(2 * Math.PI * 520 * t) * 0.4 +
      Math.sin(2 * Math.PI * 845 * t) * 0.35 +
      Math.sin(2 * Math.PI * 1390 * t) * 0.25 +
      (i < 400 ? (rng() * 2 - 1) * (1 - i / 400) * 0.5 : 0);
    buf[i] = clang * env;
  }
  addPluck(buf, 0.06, midiToFreq(69), 0.4, 0.28, 1.0);
  return normalize(buf, 0.85);
}

function generateAttackStrike(): Float32Array {
  const len = Math.floor(0.48 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  const rng = createRng(515);
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const white = rng() * 2 - 1;
    lp = lp * 0.65 + white * 0.35;
    // Whoosh de lâmina (0..0.14s)
    const whoosh = t < 0.16 ? lp * Math.sin((t / 0.16) * Math.PI) * 0.75 : 0;
    // Impacto pesado em 0.12s
    const hitT = t - 0.12;
    const impact =
      hitT >= 0
        ? (Math.sin(2 * Math.PI * (140 * Math.exp(-hitT * 10) + 52) * hitT) +
            Math.sin(2 * Math.PI * 980 * hitT) * 0.3 * Math.exp(-hitT * 20)) *
          Math.exp(-hitT * 11)
        : 0;
    buf[i] = whoosh + impact;
  }
  return normalize(buf, 0.88);
}

function generateElimination(): Float32Array {
  const len = Math.floor(1.35 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  // Acorde menor sombrio descendente + sino grave
  addHorn(buf, 0.0, midiToFreq(53), 0.45, 0.38); // F3
  addHorn(buf, 0.28, midiToFreq(50), 0.55, 0.4); // D3
  addHorn(buf, 0.58, midiToFreq(45), 0.72, 0.45); // A2
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const boom = Math.sin(2 * Math.PI * (78 * Math.exp(-t * 2.5) + 42) * t) * Math.exp(-t * 3.5);
    buf[i] = buf[i]! + boom * 0.45;
  }
  return normalize(buf, 0.85);
}

function generateEventFanfare(): Float32Array {
  const len = Math.floor(1.15 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  // Chamada medieval em quinta/oitava (D4 -> A4 -> D5)
  addHorn(buf, 0.0, midiToFreq(62), 0.22, 0.42);
  addHorn(buf, 0.2, midiToFreq(69), 0.24, 0.46);
  addHorn(buf, 0.42, midiToFreq(74), 0.65, 0.52);
  addPluck(buf, 0.42, midiToFreq(62), 0.65, 0.32, 1.1);
  addPluck(buf, 0.48, midiToFreq(69), 0.6, 0.28, 1.1);
  return normalize(buf, 0.84);
}

function generateVictoryFanfare(): Float32Array {
  const len = Math.floor(2.2 * SAMPLE_RATE);
  const buf = new Float32Array(len);
  // Fanfarra triunfante em Ré Maior (D4 - F#4 - A4 - D5) + arpejo de harpa
  addHorn(buf, 0.0, midiToFreq(62), 0.22, 0.38);
  addHorn(buf, 0.2, midiToFreq(66), 0.22, 0.4);
  addHorn(buf, 0.4, midiToFreq(69), 0.25, 0.44);
  addHorn(buf, 0.64, midiToFreq(74), 1.35, 0.5);
  addHorn(buf, 0.64, midiToFreq(66), 1.35, 0.3);
  addHorn(buf, 0.64, midiToFreq(69), 1.35, 0.3);
  // Arpejo brilhante de harpa sobre o acorde final
  const harpNotes = [62, 66, 69, 74, 78, 81, 86];
  harpNotes.forEach((midi, idx) => {
    addPluck(buf, 0.66 + idx * 0.075, midiToFreq(midi), 1.1, 0.26, 1.2);
  });
  return normalize(buf, 0.86);
}

function main(): void {
  const files: Array<[string, () => Float32Array]> = [
    ['music-tavern.wav', generateMusicTavern],
    ['ambient-tavern.wav', generateAmbientTavern],
    ['coin-drop.wav', generateCoinDrop],
    ['card-slide.wav', generateCardSlide],
    ['wood-knock.wav', generateWoodKnock],
    ['mug-clink.wav', generateMugClink],
    ['challenge-tension.wav', generateChallengeTension],
    ['block-shield.wav', generateBlockShield],
    ['attack-strike.wav', generateAttackStrike],
    ['elimination.wav', generateElimination],
    ['event-fanfare.wav', generateEventFanfare],
    ['victory-fanfare.wav', generateVictoryFanfare],
  ];

  for (const [filename, gen] of files) {
    saveWav(filename, gen());
  }

  console.log(`[generate-audio] ${files.length} arquivos WAV gerados em ${OUT_DIR}`);
  for (const [filename] of files) {
    const sizeKb = (fs.statSync(path.join(OUT_DIR, filename)).size / 1024).toFixed(1);
    console.log(`  - /audio/${filename} (${sizeKb} KB)`);
  }
}

main();
