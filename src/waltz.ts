// "A Waltz by the Pavilion" – a promenade waltz in G, with a trio in E minor.
// Each row holds one bar. Numbers after the chord are pitch and length in
// eighth notes, with zero for a breath. C4 = 60. The bass leads the two chords.
const chords = {
  G: [43, 59, 62], GB: [47, 62, 67], GD: [50, 59, 67], G7: [43, 59, 65],
  D: [50, 57, 66], D7: [50, 60, 66],
  C: [48, 55, 64], Cm: [48, 55, 63],
  Am: [45, 60, 64], A7: [45, 61, 67], B7: [47, 57, 63],
  Em: [40, 59, 67], EB: [47, 64, 67], E7: [40, 62, 68], Bm: [47, 59, 66],
} as const;
type Bar = readonly [keyof typeof chords, ...number[]];
const refrain: Bar[] = [
  ['G', 71,3,69,1,67,1,71,1], ['GB',74,4,71,2],
  ['C', 76,2,74,1,72,1,71,1,69,1], ['G',71,3,0,1,67,2],
  ['Am',69,3,71,1,72,1,76,1], ['D7',74,2,72,2,66,2],
  ['G', 67,5,0,1], ['D7',0,2,62,1,66,1,69,1,72,1],
];
const answer: Bar[] = [
  ['G',71,3,69,1,67,1,71,1], ['G7',74,3,76,1,77,2],
  ['C',76,3,74,1,72,2], ['Cm',75,3,72,1,67,2],
  ['GD',71,2,74,2,79,2], ['D7',78,1,76,1,74,1,72,1,71,1,69,1],
  ['G',67,5,0,1], ['G',0,4,71,1,74,1],
];
const lanterns: Bar[] = [
  ['G',79,3,78,1,76,1,74,1], ['Bm',78,2,74,4],
  ['Em',76,3,74,1,71,2], ['E7',80,3,76,1,74,2],
  ['Am',72,2,76,1,79,1,81,2], ['A7',79,2,76,2,73,2],
  ['D',74,4,69,2], ['D7',72,2,0,1,74,1,78,1,81,1],
];
const trio: Bar[] = [
  ['Em',67,3,66,1,64,2], ['B7',63,2,66,3,71,1],
  ['Em',64,2,67,2,71,2], ['G7',74,3,72,1,71,2],
  ['C', 72,2,71,1,69,1,67,2], ['Am',64,3,66,1,67,1,69,1],
  ['EB',67,4,64,2], ['B7',66,4,0,2],
];
const bridge: Bar[] = [
  ['Em',71,3,69,1,67,2], ['D',69,2,66,2,62,2],
  ['C', 64,3,67,1,72,2], ['GB',71,3,74,1,79,2],
  ['Am',76,2,72,2,69,2], ['A7',73,2,76,3,79,1],
  ['D',78,4,74,2], ['D7',0,2,66,1,69,1,72,1,74,1],
];

export type Instrument = 'clarinet' | 'flute' | 'violin' | 'harp' | 'viola' | 'cello';
export interface Part {
  voice: Instrument;
  midi: number;
  length: number;
  gain: number;
}
export const WALTZ_BPM = 112;
export const WALTZ_BARS = 64;

// The phrase comes back in a different register and colour. A breath at
// the cadence gives the responding woodwind space to finish the line.
export function waltz(): Part[][] {
  const ticks: Part[][] = Array.from({ length: WALTZ_BARS * 6 }, () => []);
  // The optional fourth part is a bowed counterline under the woodwinds.
  // Its descending semitones follow the turn from C major to C minor.
  const sections: [Bar[], Instrument, number, number[]?][] = [
    [refrain, 'clarinet', 1, [67, 71, 67, 62, 64, 66, 67]],
    [answer, 'violin', 1.04],
    [lanterns, 'flute', .92, [71, 71, 71, 68, 69, 67, 66]],
    [answer, 'clarinet', .94, [67, 65, 64, 63, 62, 66, 67]],
    [trio, 'clarinet', .87],
    [bridge, 'violin', 1],
    [lanterns, 'violin', 1.07],
    [answer, 'clarinet', .96],
  ];
  for (const [section, [bars, solo, dynamic, counterline]] of sections.entries()) {
    for (const [index, [chord, ...line]] of bars.entries()) {
      const first = (section * 8 + index) * 6;
      const [bass, low, high] = chords[chord];
      const closing = section === 7 && index === 7;
      const energy = dynamic * [1.02, .92, 1, .91, 1.05, 1.09, .90, .76][index];
      const put = (at: number, voice: Instrument, midi: number, length: number, gain: number) => {
        ticks[first + at].push({ voice, midi, length, gain: gain * energy });
      };
      // Lift off beat three. In the trio the harp takes the offbeats.
      put(0, 'cello', bass, 2.85, .94);
      const pluck = section === 4 ? 'harp' : 'viola';
      if (closing) {
        put(0, 'harp', 67, 5, .64);
        put(0, 'violin', 71, 3.8, .43);
        put(2, 'harp', 74, 3, .54);
        put(5, 'clarinet', 62, .88, .68);
        continue;
      }
      put(2, pluck, low, 1.28, .49);
      put(2, pluck, high, 1.35, .41);
      if (index !== 7) {
        put(4, pluck, high, 1.14, .42);
        if (section !== 4) put(4, pluck, low, 1.07, .31);
      }
      let at = 0;
      for (let i = 0; i < line.length; i += 2) {
        const midi = line[i], n = line[i + 1];
        if (midi) {
          const accent = at === 0 ? 1 : n === 1 ? .78 : .90;
          put(at, solo, midi, n * (n === 1 ? .88 : .96), accent);
          if (section === 6 && n >= 2) put(at, 'clarinet', midi - 12, n * .88, .50);
          if (section === 7 && index < 6 && n >= 2) put(at, 'violin', midi, n * .95, .44);
        }
        at += n;
      }
      if (counterline?.[index]) put(0, 'violin', counterline[index], 5.48, .29);
      if (index === 0 || index === 4 || section === 5) {
        put(0, 'harp', low, 3.7, .54);
        put(1, 'harp', high, 3.2, .46);
        put(2, 'harp', low + 12, 3, .38);
      }
      if ((section === 0 || section === 3 || section === 4) && index === 6) {
        put(3, 'flute', section === 4 ? 76 : 79, 1.7, .51);
        put(5, 'flute', section === 4 ? 79 : 83, 1.8, .44);
      }
      if (section === 1 && index === 7) {
        put(0, 'flute', 79, 2.4, .63);
        put(3, 'flute', 74, .86, .54);
      }
    }
  }
  return ticks;
}
