import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrange, instruments, MusicClock, ThrowTempo } from '../src/music.ts';
import { chipNote, MUSIC_DURATION, MUSIC_EIGHTH_SECONDS, musicScore } from '../src/pixel-music.ts';
import { waltz, WALTZ_BPM } from '../src/waltz.ts';

test('the 64-bar pavilion waltz stays within the recorded takes at both tempo extremes', () => {
  const pcm = readFileSync(new URL('../src/audio/pavilion.wav', import.meta.url));
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF');
  assert.equal(pcm.readUInt16LE(22), 1);
  assert.equal(pcm.readUInt32LE(24), 24000);
  assert.equal(pcm.readUInt16LE(34), 16);
  let length = 0;
  const ranges = new Map<number, number>();
  for (const [, seconds,, roots] of instruments) for (const root of roots) {
    const start = length;
    length += Math.round(seconds * 24000);
    ranges.set(start, length);
    let peak = 0;
    for (let i = start; i < length; i++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(44 + 2*i)));
    assert.ok(peak > 1500 && peak < 32767, 'Missing or clipped take for MIDI ' + root);
  }
  assert.equal(pcm.length, 44 + 2*length);
  const score = waltz(), notes = arrange();
  assert.equal(score.length, 64*6);
  assert.deepEqual(new Set(score.flat().map(n => n.voice)), new Set(instruments.map(row => row[0])));
  for (const [i, parts] of score.entries()) {
    assert.equal(parts.filter(p => p.voice === 'cello').length, i%6 === 0 ? 1 : 0);
    for (const note of notes[i]) {
      const start = Math.round(note.offset * 24000), end = ranges.get(start);
      assert.ok(end && note.gain > 0 && Math.abs(12*Math.log2(note.rate)) < 4.01);
      for (const bpm of [112, 152]) {
        const duration = Math.min(note.available, note.beats * 30/bpm + note.tail*.65);
        assert.ok(duration > note.attack);
        assert.ok(start + duration*note.rate*24000 < end, 'A note would play into the next sample');
      }
    }
  }
});

test('tempo follows the spacing of throws, eases both ways and resets between visits', () => {
  const tempo = new ThrowTempo();
  assert.equal(tempo.advance(1), WALTZ_BPM);
  tempo.release(2);
  assert.equal(tempo.advance(2), WALTZ_BPM);
  const single = tempo.advance(3);
  assert.ok(single > 112 && single < 118);
  for (const t of [3, 3.84, 4.92, 5.88, 6.72]) tempo.release(t);
  const fast = tempo.advance(7.5);
  assert.ok(fast > 149 && fast <= 152);
  const recovering = tempo.advance(10);
  assert.ok(recovering < fast && recovering > 112);
  assert.ok(tempo.advance(23) < 112.1);
  tempo.release(24);
  tempo.release(25);
  tempo.reset();
  assert.equal(tempo.advance(26), WALTZ_BPM);
});

test('a steady stream of handfuls beats sporadic throws regardless of pump frequency', () => {
  const pace = (gap: number, hz: number) => {
    const tempo = new ThrowTempo();
    for (let i = 0; i < 13*hz; i++) {
      if (i % (gap*hz) === 0) tempo.release(i/hz);
      tempo.advance(i/hz);
    }
    return tempo.advance(13);
  };
  assert.ok(pace(1, 25) > pace(2, 25));
  assert.ok(pace(2, 25) > pace(4, 25));
  assert.ok(Math.abs(pace(2, 25) - pace(2, 144)) < .00001);
});

test('the music clock resumes pending attacks, wraps on the beat and skips missed notes after stalls', () => {
  const clock = new MusicClock();
  const notes: number[] = [];
  const pump = (now: number) => clock.advance(now, .25, 3, (i, time) => {
    assert.ok(time >= now && time < now + .17);
    notes.push(i);
  });
  pump(0);
  pump(.12);
  assert.deepEqual(notes, [0, 1]);
  clock.pause(.14);
  notes.pop(); // The scheduled second attack was silenced before its start.
  pump(.14);
  pump(.34);
  pump(.6);
  assert.deepEqual(notes, [0, 1, 2, 0]);
  pump(60);
  assert.deepEqual(notes, [0, 1, 2, 0, 0]);
});

test('all 48 bars of the original 90-second chip score have sound and the notes fade cleanly', () => {
  assert.equal(MUSIC_DURATION, 90);
  const bar = 6*MUSIC_EIGHTH_SECONDS;
  const energy = new Float64Array(48);
  for (const note of musicScore()) {
    const samples = chipNote(note);
    assert.ok(Math.abs(samples[0]) < .00001 && Math.abs(samples.at(-1)!) < .0001);
    const index = Math.floor(note.start/bar);
    for (const sample of samples) {
      assert.ok(Math.abs(sample) < .1);
      energy[index] += sample*sample;
    }
  }
  assert.ok(energy.every(sum => Math.sqrt(sum/(bar*22050)) > .001));
});

test('all three chiptune voices fit the loop and the melody develops across its quieter middle section', () => {
  const score = musicScore();
  assert.deepEqual([...new Set(score.map(note => note.voice))].sort(), ['bass', 'bell', 'lead']);
  assert.ok(score.every(note => note.start >= 0 && note.duration > 0 && note.start + note.duration <= MUSIC_DURATION));
  const lead = score.filter(note => note.voice === 'lead');
  assert.ok(new Set(lead.map(note => note.midi)).size >= 8);
  assert.ok(lead.some(note => note.start > 45 && note.start < 60 && note.midi < 69));
  assert.ok(lead.every(note => note.midi >= 57 && note.midi <= 84));
});
