// Write every synthesised wood sound variant to WAV so they can be listened to / archived.
// Usage: node scripts/export-sounds.mjs [outDir]   (Node >= 22.6 runs the .ts module directly)
import fs from 'fs';
import path from 'path';
const { synthWood, toWav, variantCount } = await import('../src/audio/synth.ts');
const out = process.argv[2] || 'sounds-out';
fs.mkdirSync(out, { recursive: true });
for (const kind of ['clack', 'knock', 'pop']) {
  for (let v = 0; v < variantCount(kind); v++) {
    const f = path.join(out, `${kind}_${v}.wav`);
    fs.writeFileSync(f, toWav(synthWood(kind, v, 44100), 44100));
    console.log(f, fs.statSync(f).size);
  }
}
