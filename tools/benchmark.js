// Reproducible engineering stress tests. These do not model a microphone or real steel.
const {keys, byCode} = require("../web/layout");
const {synth, model, Gate} = require("../web/decoder");
const decoder = model();
let seed = 104;
const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2**32;
const vector = (lo, hi) => Array.from({length:3}, () => lo + (hi - lo) * random());
const events = keys.flatMap(key => ["down", "up"].map(edge => ({key, edge})));
function trial(name, deviation, snr, minGain, maxLag) {
  const stats = {correct:0, rejected:0, wrong:0};
  for (let n=0;n<5;n++) for (const {key,edge} of events) {
    const x = synth(key, edge, 48000, {
      drift: vector(-deviation, deviation), gain: vector(minGain, 1),
      phase: vector(0, 2*Math.PI), lag: vector(0, maxLag * 48).map(Math.floor),
      tau: vector(0.012,0.025)[0]
    });
    const rms = Math.sqrt(x.slice(0,1536).reduce((s,v) => s+v*v,0) / 1536);
    const amplitude = rms * Math.sqrt(3) * 10**(-snr/20);
    const pcm = x.map(s => s + (random()*2-1)*amplitude);
    const r = decoder.predict(pcm, 48000);
    if (!r.accepted) stats.rejected++;
    else if (r.key === key && r.edge === edge) stats.correct++;
    else stats.wrong++;
  }
  console.log(name, stats);
}
trial("mild", 15, 20, 0.75, 1);
trial("moderate", 35, 10, 0.55, 3);
trial("severe", 80, 5, 0.3, 6);
for (const ms of [0, 20, 40, 50, 60, 80, 100]) {
  let pair = 0, wrong = 0, missed = 0, rejected = 0;
  for (let i=0;i<100;i++) {
    const stream = new Float32Array(12000);
    const start = 1920+Math.floor(random()*192);
    for (const [key, offset] of [[byCode.KeyA,0],[byCode.KeyS,ms*48]]) {
      synth(key,"down").forEach((v,n) => stream[start+offset+n] += v*0.6);
    }
    const got = [];
    const gate = new Gate(48000, pcm => {
      const r = decoder.predict(pcm,48000);
      if (!r.accepted) rejected++;
      else got.push(r.key.code + "/" + r.edge);
    });
    gate.push(stream);
    if (got.join(" ") === "KeyA/down KeyS/down") pair++;
    else if (got.some(e => !["KeyA/down","KeyS/down"].includes(e))) wrong++;
    else missed++;
  }
  console.log(ms, "ms", {pair, wrong, missed, rejectedFrames:rejected});
}
