import { chipNote, musicScore, MUSIC_DURATION, MUSIC_EIGHTH_SECONDS } from './pixel-music.ts';
import { type Instrument, waltz, WALTZ_BPM } from './waltz.ts';

// An uninterrupted run of tosses releases a handful every 0.84–1.08 s.
// Use the spacing between releases, not clicks or individual airborne pellets.
export class ThrowTempo {
  private last?: number;
  private target = 0;
  private pace = 0;
  private updated = 0;

  release(time: number) {
    this.advance(time);
    const gap = time - (this.last ?? -Infinity);
    if (gap <= 0) return;
    this.last = time;
    const speed = Math.max(0, Math.min(1, (3.5 - gap) / 2.5));
    // A single throw gives a small lift. Smooth the alternating windups
    // of a long throw and a short one so they don't tug at the beat.
    this.target = gap >= 3.5 ? .13 : .32 * this.target + .68 * (.13 + .87 * speed);
  }

  reset() {
    this.last = undefined;
    this.target = this.pace = this.updated = 0;
  }

  advance(time: number): number {
    const holdUntil = (this.last ?? 0) + 1.55;
    const held = Math.max(0, Math.min(time, holdUntil) - this.updated);
    const rest = Math.max(0, time - Math.max(this.updated, holdUntil));
    this.pace += (this.target - this.pace) * (1 - Math.exp(-held / .68));
    this.pace *= Math.exp(-rest / 2.1);
    this.updated = time;
    return WALTZ_BPM + 40 * this.pace;
  }
}

// The audio clock advances in eighth notes. Only a short horizon is
// committed, so the very next unscheduled notes can follow a change of pace.
export class MusicClock {
  readonly tempo = new ThrowTempo();
  private index = 0;
  private next = 0;
  private queued?: { index: number; time: number };

  advance(now: number, eighth: number, ticks: number, play: (i: number, at: number, length: number) => void) {
    const interval = eighth * WALTZ_BPM / this.tempo.advance(now);
    // After an unusually long browser stall, skip missed notes silently.
    if (this.next < now - .03) {
      const missed = Math.ceil((now - this.next) / interval);
      this.index = (this.index + missed)%ticks;
      this.next += missed * interval;
    }
    while (this.next < now + .17) {
      this.queued = { index: this.index, time: this.next };
      play(this.index, Math.max(now, this.next), interval);
      this.index = (this.index + 1)%ticks;
      this.next += interval;
    }
  }

  pause(now: number) {
    // At most one future tick is queued (the fastest eighth lasts .197 s).
    // If playback stops before its attack, return it to the score.
    if (this.queued && this.queued.time > now) {
      this.next = this.queued.time;
      this.index = this.queued.index;
    }
    this.queued = undefined;
  }
}

interface Note {
  offset: number;
  rate: number;
  beats: number;
  gain: number;
  attack: number;
  tail: number;
  available: number;
  pan: number;
}
interface Score { buffer: AudioBuffer; ticks: Note[][]; eighth: number; }

// File order, seconds per take, seating and sounding pitches (middle C = 60).
// All recordings are in one mono file. The pitch ratio belongs to the
// instrument, never to the tempo control.
export const instruments: [Instrument, number, number, number[]][] = [
  ['clarinet', 2.35, .1, [58, 62, 65, 70, 74, 77, 82]],
  ['flute', 2.4, .31, [69, 72, 76, 81, 84]],
  ['violin', 2.6, -.33, [66, 69, 72, 76, 79, 83]],
  ['harp', 1.9, -.22, [55, 59, 62, 65, 69, 72, 76]],
  ['viola', .8, .26, [55, 59, 62, 65, 69, 72]],
  ['cello', 1.32, .08, [36, 43, 47, 50, 53, 57]],
];

export function arrange() {
  const starts = new Map<Instrument, number>();
  let cursor = 0;
  for (const [voice, seconds, , keys] of instruments) {
    starts.set(voice, cursor);
    cursor += keys.length * seconds;
  }
  return waltz().map(parts => parts.map(({ voice, midi, length, gain }): Note => {
    const [, seconds, pan, keys] = instruments.find(row => row[0] === voice)!;
    const root = keys.reduce((a, b) => Math.abs(a - midi) <= Math.abs(b - midi) ? a : b);
    const offset = starts.get(voice)! + keys.indexOf(root) * seconds;
    const rate = 2 ** ((midi - root) / 12);
    const pluck = voice === 'harp' || voice === 'viola' || voice === 'cello';
    const bow = voice === 'violin';
    return { offset, rate, pan, beats: length, available: (seconds - .006) / rate,
      gain: gain * (bow ? 1.07 : voice === 'flute' ? .82 : 1),
      attack: pluck ? .002 : bow ? .056 : .027,
      tail: pluck ? (voice === 'harp' ? .48 : .19) : bow ? .16 : .078 };
  }));
}

function chips(context: AudioContext): Score {
  const rate = 22050;
  const ticks: Note[][] = Array.from({ length: MUSIC_DURATION / MUSIC_EIGHTH_SECONDS }, () => []);
  const sounds = new Map<string, { offset: number; samples: Float32Array }>();
  let size = 0;
  for (const note of musicScore()) {
    const key = [note.voice, note.midi, note.duration, note.gain].join('/');
    let sound = sounds.get(key);
    if (!sound) {
      sound = { offset: size / rate, samples: chipNote(note, rate) };
      size += sound.samples.length;
      sounds.set(key, sound);
    }
    ticks[Math.round(note.start / MUSIC_EIGHTH_SECONDS)].push({
      offset: sound.offset, rate: 1, beats: note.duration / MUSIC_EIGHTH_SECONDS, available: note.duration,
      gain: 1, attack: .002, tail: .047, pan: 0,
    });
  }
  const buffer = context.createBuffer(1, size, rate);
  for (const sound of sounds.values()) buffer.getChannelData(0).set(sound.samples, Math.round(sound.offset * rate));
  return { buffer, ticks, eighth: MUSIC_EIGHTH_SECONDS };
}

// A short stereo room for the woodwinds and strings. Shared by the entire
// ensemble, with a dry path to keep the pulse and the game sounds distinct.
function room(context: AudioContext) {
  const rate = context.sampleRate;
  const impulse = context.createBuffer(2, Math.round(rate * 1.35), rate);
  let seed = 1843;
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    let filtered = 0;
    for (let i = Math.round(rate * .023); i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      filtered += .54 * (seed / 2147483648 - 1 - filtered);
      samples[i] = filtered * Math.exp(-5 * i / rate);
    }
  }
  return impulse;
}

export class PondMusic {
  private readonly context: AudioContext;
  private readonly score: Score;
  private readonly clock = new MusicClock();
  private readonly impulse?: AudioBuffer;
  private active?: { timer: number; volume: GainNode; origin: number; voices: Set<AudioBufferSourceNode> };
  private elapsed = 0;

  constructor(context: AudioContext, orchestra?: AudioBuffer) {
    this.context = context;
    if (orchestra) {
      this.score = { buffer: orchestra, ticks: arrange(), eighth: 30 / WALTZ_BPM };
      this.impulse = room(context);
    } else this.score = chips(context);
  }

  release() {
    if (this.active) this.clock.tempo.release(this.context.currentTime - this.active.origin);
  }

  newVisit() { this.clock.tempo.reset(); }

  setPlaying(playing: boolean) {
    if (playing === !!this.active) return;
    const context = this.context, now = context.currentTime;
    if (!playing) {
      const { volume, timer, origin, voices } = this.active!;
      window.clearInterval(timer);
      this.elapsed = now - origin;
      this.clock.pause(this.elapsed);
      const level = volume.gain.value;
      volume.gain.cancelScheduledValues(now);
      volume.gain.setValueAtTime(level, now);
      volume.gain.linearRampToValueAtTime(0, now + .045);
      for (const source of voices) source.stop(now + .05);
      window.setTimeout(() => volume.disconnect(), 65);
      this.active = undefined;
      return;
    }
    const volume = context.createGain();
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(this.impulse ? .126 : .25, now + .15);
    volume.connect(context.destination);
    const input = context.createGain();
    if (this.impulse) {
      const hall = context.createConvolver(), wet = context.createGain();
      hall.buffer = this.impulse;
      wet.gain.value = .29;
      input.connect(hall).connect(wet).connect(volume);
      input.connect(volume);
    } else {
      const filter = context.createBiquadFilter(), echo = context.createDelay(), wet = context.createGain();
      filter.frequency.value = 2200;
      echo.delayTime.value = MUSIC_EIGHTH_SECONDS * 1.5;
      wet.gain.value = .12;
      input.connect(filter).connect(volume);
      filter.connect(echo).connect(wet).connect(volume);
    }
    const { buffer, ticks, eighth } = this.score;
    const voices = new Set<AudioBufferSourceNode>();
    const origin = context.currentTime - this.elapsed;
    const seats = new Map<number, AudioNode>();
    const pump = () => this.clock.advance(context.currentTime - origin, eighth, ticks.length, (index, at, step) => {
      for (const note of ticks[index]) {
        let seat = seats.get(note.pan);
        if (!seat) {
          const pan = context.createStereoPanner();
          pan.pan.value = note.pan;
          pan.connect(input);
          seats.set(note.pan, pan);
          seat = pan;
        }
        const start = origin + at + .012;
        const end = start + Math.min(note.available, note.beats * step + note.tail * .65);
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = buffer;
        source.playbackRate.value = note.rate;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(note.gain, start + note.attack);
        gain.gain.setValueAtTime(note.gain, Math.max(start + note.attack, end - note.tail));
        gain.gain.linearRampToValueAtTime(0, end);
        source.connect(gain).connect(seat);
        voices.add(source);
        source.onended = () => { voices.delete(source); source.disconnect(); gain.disconnect(); };
        source.start(start, note.offset);
        source.stop(end);
      }
    });
    pump();
    this.active = { volume, origin, voices, timer: window.setInterval(pump, 40) };
  }
}
