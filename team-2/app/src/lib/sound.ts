// Bloom's sounds, synthesised in the browser so there are no audio files to ship.
// Browsers only allow sound after a click or key press, which is when nearly all of these play.
export type SoundName = "plant" | "water" | "bloom" | "step" | "tick" | "rest" | "cheer" | "nudge";

type Tone = { from: number; to?: number; at?: number; length: number; volume: number; wave?: OscillatorType; attack?: number };

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    return context;
  } catch {
    return null;
  }
}

function play(c: AudioContext, { from, to, at = 0, length, volume, wave = "sine", attack = 0.012 }: Tone, out: AudioNode = c.destination) {
  const start = c.currentTime + at;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(from, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

const SOUNDS: Record<SoundName, Tone[]> = {
  // A soft thud as the seed goes in, then a small lift
  plant: [
    { from: 190, to: 95, length: 0.2, volume: 0.16 },
    { from: 520, to: 780, at: 0.13, length: 0.14, volume: 0.05 },
  ],
  // Two water drops
  water: [
    { from: 460, to: 1150, length: 0.09, volume: 0.1 },
    { from: 620, to: 1500, at: 0.12, length: 0.08, volume: 0.07 },
  ],
  // A slow swell as the plant rises, then a chime timed to the flower opening in the bloom moment
  bloom: [
    { from: 196, to: 392, length: 0.85, volume: 0.05, attack: 0.5 },
    { from: 523.25, at: 0.62, length: 1, volume: 0.09, wave: "triangle" },
    { from: 659.25, at: 0.75, length: 1, volume: 0.08, wave: "triangle" },
    { from: 783.99, at: 0.88, length: 1.1, volume: 0.08, wave: "triangle" },
    { from: 1046.5, at: 1.02, length: 1.5, volume: 0.07, wave: "triangle" },
    { from: 1567.98, at: 1.18, length: 1.3, volume: 0.03 },
  ],
  // A pencil tap as a new step goes on the list
  step: [
    { from: 880, to: 660, length: 0.07, volume: 0.05 },
    { from: 1175, at: 0.05, length: 0.06, volume: 0.03 },
  ],
  // The lightest click, for choosing a reminder
  tick: [{ from: 1320, length: 0.04, volume: 0.035 }],
  // Settling down, for letting an idea go. Falling, but not sad.
  rest: [
    { from: 392, to: 294, length: 0.5, volume: 0.06, wave: "triangle" },
    { from: 294, to: 196, at: 0.22, length: 0.7, volume: 0.05, wave: "triangle" },
  ],
  // Two bright notes for cheering a friend on
  cheer: [
    { from: 784, length: 0.16, volume: 0.06, wave: "triangle" },
    { from: 1175, at: 0.09, length: 0.24, volume: 0.06, wave: "triangle" },
  ],
  // A soft two-note call when a reminder comes due
  nudge: [
    { from: 659.25, length: 0.5, volume: 0.05 },
    { from: 880, at: 0.18, length: 0.8, volume: 0.05 },
  ],
};

export function playSound(name: SoundName) {
  // A reminder comes due with no click to wake the audio, and sound that waited would play late, at the next click.
  // So it only speaks if Bloom's audio is already awake.
  const c = name === "nudge" ? context : audio();
  if (!c || (name === "nudge" && c.state !== "running")) return;
  SOUNDS[name].forEach((tone) => play(c, tone));
}

// Garden sounds: wind in the grass and an occasional soft note, so it never settles into a loop you start to notice.
const NOTES = [523.25, 587.33, 659.25, 783.99, 880];
const WIND_SECONDS = 8;
const SEAM_SECONDS = 1;

function windBuffer(c: AudioContext): AudioBuffer {
  const length = c.sampleRate * WIND_SECONDS;
  const seam = c.sampleRate * SEAM_SECONDS;
  const raw = new Float32Array(length + seam);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    raw[i] = last * 3.5;
  }
  const buffer = c.createBuffer(1, length, c.sampleRate);
  const data = buffer.getChannelData(0);
  // Fade the end into the start so the loop has no click
  for (let i = 0; i < length; i++) data[i] = i < seam ? raw[i] * (i / seam) + raw[length + i] * (1 - i / seam) : raw[i];
  return buffer;
}

let ambient: (() => void) | null = null;

export function startAmbient() {
  const c = audio();
  if (!c || ambient) return;
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, now);
  out.gain.exponentialRampToValueAtTime(1, now + 3);
  out.connect(c.destination);

  const wind = c.createBufferSource();
  wind.buffer = windBuffer(c);
  wind.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  const level = c.createGain();
  level.gain.value = 0.05;
  // The wind rises and falls every 14 seconds or so
  const breeze = c.createOscillator();
  breeze.frequency.value = 0.07;
  const depth = c.createGain();
  depth.gain.value = 0.018;
  breeze.connect(depth).connect(level.gain);
  wind.connect(filter).connect(level).connect(out);
  wind.start();
  breeze.start();

  let timer: ReturnType<typeof setTimeout>;
  const note = () => {
    play(c, { from: NOTES[Math.floor(Math.random() * NOTES.length)], length: 3.2, volume: 0.018, attack: 0.4 }, out);
    timer = setTimeout(note, 4000 + Math.random() * 7000);
  };
  timer = setTimeout(note, 2500);

  ambient = () => {
    clearTimeout(timer);
    const end = c.currentTime + 1;
    out.gain.cancelScheduledValues(c.currentTime);
    out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), c.currentTime);
    out.gain.exponentialRampToValueAtTime(0.0001, end);
    wind.stop(end + 0.05);
    breeze.stop(end + 0.05);
  };
}

export function stopAmbient() {
  ambient?.();
  ambient = null;
}
