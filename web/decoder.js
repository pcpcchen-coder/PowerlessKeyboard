// The decoder's only input is mono PCM and its sample rate. No target code is passed in.
(function (host) {
  "use strict";
  const {keys, hz} = typeof module !== "undefined" ? require("./layout.js") : host.PKLayout;
  const FFT_SIZE = 4096, FRAME_MS = 32, BANDS = [[0, 8], [8, 21], [21, 31]];
  const count = (rate, ms) => Math.round(rate * ms / 1000);
  function synth(key, edge, rate = 48000, options = {}) {
    const {gain = [1, 0.88, 0.81], drift = [0, 0, 0], tau = 0.018,
      phase = [0, 0, 0], lag = [0, 0, 0]} = options;
    const samples = new Float32Array(count(rate, 78));
    key[edge].forEach((bin, voice) => {
      const omega = 2 * Math.PI * (hz(bin) + drift[voice]);
      for (let n = lag[voice]; n < samples.length; n++) {
        const t = (n - lag[voice]) / rate;
        samples[n] += 0.22 * gain[voice] * (1 - Math.exp(-t * 3600)) *
          Math.exp(-t / tau) * Math.sin(omega * t + phase[voice]);
      }
    });
    return samples;
  }

  function spectrum(pcm, rate) {
    const len = count(rate, FRAME_MS);
    if (!(rate >= 20000 && len <= FFT_SIZE) || pcm.length < len) {
      throw new RangeError("需至少 32 ms 的單聲道音訊，取樣率 20–128 kHz");
    }
    const real = new Float64Array(FFT_SIZE), imag = new Float64Array(FFT_SIZE);
    let power = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const x = pcm[i];
      power += x * x;
      peak = Math.max(peak, Math.abs(x));
      real[i] = x * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (len - 1)));
    }
    // Radix-2 FFT, zero padded so the displayed peak frequency has a finer grid.
    for (let i = 1, j = 0; i < FFT_SIZE; i++) {
      let bit = FFT_SIZE >> 1;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j ^= bit;
      if (i < j) [real[i], real[j]] = [real[j], real[i]];
    }
    for (let size = 2; size <= FFT_SIZE; size *= 2) {
      const half = size >> 1;
      for (let j = 0; j < half; j++) {
        const cos = Math.cos(-2 * Math.PI * j / size), sin = Math.sin(-2 * Math.PI * j / size);
        for (let a = j; a < FFT_SIZE; a += size) {
          const b = a + half;
          const x = real[b] * cos - imag[b] * sin, y = real[b] * sin + imag[b] * cos;
          real[b] = real[a] - x; imag[b] = imag[a] - y;
          real[a] += x; imag[a] += y;
        }
      }
    }
    const bins = new Float32Array(FFT_SIZE / 2);
    for (let i = 0; i < bins.length; i++) bins[i] = 4 * Math.hypot(real[i], imag[i]) / len;
    return {bins, step: rate / FFT_SIZE, rms: Math.sqrt(power / len), peak};
  }

  function measureTone(pcm, rate) {
    const spec = spectrum(pcm, rate);
    const {bins, step, rms, peak} = spec;
    if (!Number.isFinite(rms) || rms < 0.0008 || peak >= 0.999)
      return {spec, reason: "音量太小或削波"};
    let best = Math.ceil(1100 / step);
    for (let n = best; n * step <= 8200; n++) if (bins[n] > bins[best]) best = n;
    let second = 0;
    for (let n = Math.ceil(1100 / step); n * step <= 8200; n++)
      if (Math.abs(n - best) * step > 100) second = Math.max(second, bins[n]);
    if (bins[best] < Math.max(second * 1.8, 0.0005)) return {spec, reason:"請只撥一片"};
    const [a,b,c] = [best-1,best,best+1].map(i => Math.log(bins[i] + 1e-10));
    const delta = 0.5 * (a - c) / (a - 2*b + c || 1);
    return {spec, frequency: (best + Math.max(-0.5, Math.min(0.5, delta))) * step};
  }

  function features(spec) {
    const {bins, step} = spec;
    const amplitudes = [], peaks = [], vector = [];
    // Each slot retains the peak and both shoulders, so calibration can model detuning.
    for (let i = 0; i < 31; i++) {
      const f = hz(i);
      let best = Math.round(f / step);
      for (let k = Math.ceil((f - 100) / step); k * step < f + 100; k++) {
        if (bins[k] > bins[best]) best = k;
      }
      amplitudes.push(bins[best]);
      peaks.push(Math.round(best * step));
      vector.push(...[-50, 0, 50].map(delta => bins[Math.round((f + delta) / step)]));
    }
    const norm = Math.hypot(...vector) || 1;
    for (let i = 0; i < vector.length; i++) vector[i] /= norm;
    const winners = [], runners = [];
    for (const [lo, hi] of BANDS) {
      const rank = Array.from({length: hi - lo}, (_, j) => j + lo)
        .sort((a, b) => amplitudes[b] - amplitudes[a]);
      winners.push(rank[0]);
      runners.push(rank[1]);
    }
    const noise = [...amplitudes].sort((a, b) => a - b)[15];
    return {vector, amplitudes, winners, runners, noise, peaks};
  }

  const labels = keys.flatMap(key => ["down", "up"].map(edge => ({key, edge})));
  const identity = (key, edge) => key.code + "/" + edge;
  function model() {
    const bank = new Map();
    const defaults = [
      {}, {gain: [0.7, 1, 0.9]}, {gain: [0.95, 0.71, 1.02]},
      {gain: [0.95, 1.02, 0.73]}, {drift: [-24, -24, -24]}, {drift: [24, 24, 24]}
    ];
    for (const {key, edge} of labels) {
      const samples = defaults.map(opts => features(spectrum(synth(key, edge, 48000, opts), 48000)).vector);
      bank.set(identity(key, edge), samples);
    }
    let learned = 0;
    function teach(key, edge, result) {
      // Never let a user's label bypass the on-wire code / quality gates.
      if (!result.valid || key.code !== result.candidate.key.code || edge !== result.candidate.edge) return false;
      const examples = bank.get(identity(key, edge));
      if (examples.length >= defaults.length + 12) examples.splice(defaults.length, 1);
      examples.push(result.vector.slice());
      learned++;
      return true;
    }
    function predict(pcm, rate) {
      const spec = spectrum(pcm, rate);
      const data = features(spec);
      const {amplitudes, winners, runners, vector, noise, peaks} = data;
      const result = {spec, ...data, valid: false, accepted: false, score: 0, margin: 0};
      const reject = reason => ({...result, reason});
      if (!Number.isFinite(spec.rms) || spec.rms < 0.0008) return reject("訊號太弱");
      if (spec.peak >= 0.999) return reject("訊號削波");
      const levels = winners.map(i => amplitudes[i]);
      if (Math.min(...levels) < Math.max(0.0005, noise * 6, Math.max(...levels) * 0.22)) {
        return reject("缺音或雜訊過大");
      }
      if (winners.some((w, n) => amplitudes[runners[n]] > amplitudes[w] * 0.39)) {
        return reject("多重音峰");
      }
      if (winners.some(w => Math.abs(peaks[w] - hz(w)) > 65)) return reject("音高偏移");
      const [a, b, marker] = winners;
      if ((a + 2 * (b - 8)) % 5 !== (marker - 21) % 5) return reject("校驗音不符");
      result.candidate = labels.find(({key, edge}) => key[edge].every((s, i) => s === winners[i]));
      result.valid = true;
      // Per-class k-nearest reference spectra, using cosine similarity (k=3).
      const ranking = labels.map(({key, edge}) => {
        const scores = bank.get(identity(key, edge)).map(sample => {
          let dot = 0;
          for (let i = 0; i < vector.length; i++) dot += vector[i] * sample[i];
          return dot;
        }).sort((a, b) => b - a);
        return {key, edge, score: (scores[0] + scores[1] + scores[2]) / 3};
      }).sort((a, b) => b.score - a.score);
      const first = ranking[0];
      result.score = Math.min(1, first.score);
      result.margin = first.score - ranking[1].score;
      if (first.key !== result.candidate.key || first.edge !== result.candidate.edge ||
          result.score < 0.74 || result.margin < 0.07) return reject("分類不確定");
      return {...result, accepted: true, key: first.key, edge: first.edge};
    }
    return {predict, teach, get learned() { return learned; }};
  }

  // No recording. Keep one 4 ms block of history and a single active analysis frame.
  class Gate {
    constructor(rate, consume) {
      this.rate = rate;
      this.consume = consume;
      this.block = new Float32Array(count(rate, 4));
      this.previous = this.block.slice();
      this.frame = new Float32Array(count(rate, FRAME_MS));
      this.index = this.offset = this.lock = 0;
      this.floor = 0.0005;
      this.last = 0;
    }
    push(samples) {
      for (const sample of samples) {
        this.block[this.index++] = sample;
        if (this.index < this.block.length) continue;
        this.index = 0;
        let energy = 0;
        for (const s of this.block) energy += s * s;
        const rms = Math.sqrt(energy / this.block.length);
        if (this.lock > 0) this.lock--;
        if (!this.lock && rms > Math.max(0.002, this.floor * 3.5, this.last * 1.7)) {
          this.frame.set(this.previous);
          this.offset = this.previous.length;
          this.lock = 12;
        }
        if (this.offset) {
          const n = Math.min(this.block.length, this.frame.length - this.offset);
          this.frame.set(this.block.subarray(0, n), this.offset);
          this.offset += n;
          if (this.offset === this.frame.length) {
            this.offset = 0;
            this.consume(this.frame.slice(), this.rate);
          }
        }
        if (!this.lock) this.floor += 0.04 * (rms - this.floor);
        this.last = rms;
        this.previous.set(this.block);
      }
    }
  }

  class HeldKeys {
    constructor() { this.keys = new Map(); }
    update(event, now) {
      if (!event.accepted) return false;
      const code = event.key.code;
      if (event.edge === "up") return this.keys.delete(code);
      if (this.keys.has(code)) return false;
      this.keys.set(code, now);
      return true;
    }
    expire(now) {
      for (const [code, started] of this.keys) if (now - started >= 3000) this.keys.delete(code);
    }
  }
  const api = {synth, spectrum, measureTone, model, Gate, HeldKeys, BANDS};
  if (typeof module !== "undefined") module.exports = api;
  else host.PK = api;
})(globalThis);
