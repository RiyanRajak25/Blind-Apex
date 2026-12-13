// Development only. Install @echogarden/espeak-ng-emscripten@0.3.5 in
// ../.rea-local/voice-tools, then run this module from any working directory.
import { mkdir, writeFile } from 'node:fs/promises';
import engine from '../../.rea-local/voice-tools/node_modules/@echogarden/espeak-ng-emscripten/espeak-ng.js';
const mod = await engine();
const speaker = new mod.eSpeakNGWorker();
speaker.set_voice('en-gb');
speaker.set_rate(178);
speaker.set_pitch(39);
speaker.set_range(42);
const rate = speaker.get_samplerate();
const words = ('left right one two three four five six seven eight nine ten twenty thirty forty fifty sixty seventy eighty ninety hundred metres hairpin sharp tight medium fast easy slight opens tightens long crest jump finish caution into straight start go then over brake').split(' ');
const numbers = ['one','two','three','four','five','six'];
const extraPhrases = [
  'left hairpin',
  'right hairpin',
  'over crest',
  'over the crest',
  'gets tighter',
  'opens up',
  'long one',
  'to finish',
  'brake brake',
  'one twenty',
  'one fifty',
  'one eighty',
  'two hundred',
  'two fifty',
  'three hundred',
  'three fifty',
  'four hundred',
  'five hundred',
];
const calls = [...words, ...extraPhrases];
for (const dir of ['left','right']) {
  for (const n of numbers) calls.push(dir+' '+n);
  for (const grade of ['hairpin','sharp','tight','medium','fast','easy','slight']) calls.push(grade+' '+dir);
}
const index = {};
const chunks = [];
let frames = 0;
for (const call of calls) {
  const parts = [];
  speaker.synthesize(call, samples => {
    parts.push(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    return false;
  });
  const raw = Buffer.concat(parts);
  const pcm = new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2);
  let first=0,last=pcm.length-1;
  while(first<last && Math.abs(pcm[first])<48) first++;
  while(last>first && Math.abs(pcm[last])<48) last--;
  first=Math.max(0,first-90); last=Math.min(pcm.length,last+160);
  const clip=raw.subarray(first*2,last*2);
  index[call]=[frames/rate,(last-first)/rate];
  chunks.push(clip);frames+=last-first;
}
const header=Buffer.alloc(44);
header.write('RIFF'); header.writeUInt32LE(36+frames*2,4); header.write('WAVEfmt ',8);
header.writeUInt32LE(16,16); header.writeUInt16LE(1,20); header.writeUInt16LE(1,22);
header.writeUInt32LE(rate,24); header.writeUInt32LE(rate*2,28); header.writeUInt16LE(2,32);
header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(frames*2,40);
const dest=new URL('../src/voice-assets/',import.meta.url);
await mkdir(dest,{recursive:true});
await writeFile(new URL('calls.wav',dest),Buffer.concat([header,...chunks]));
await writeFile(new URL('cues.ts',dest),'// Seconds into the generated mono voice atlas.\nexport const cues: Record<string, readonly [number,number]> = '+JSON.stringify(index,null,2)+';\n');
