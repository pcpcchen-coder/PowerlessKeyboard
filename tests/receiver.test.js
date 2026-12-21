const assert = require("node:assert/strict");
const {test} = require("node:test");
const {keys, byCode, hz} = require("../web/layout");
const {synth, measureTone, model, HeldKeys, Gate} = require("../web/decoder");
const estimate = require("../web/budget");
const decoder = model();
const A = byCode.KeyA, S = byCode.KeyS;
const down = key => synth(key, "down");
const classify = pcm => decoder.predict(pcm, 48000);

test("ANSI 104 independent physical keys and 208 unique acoustic words", () => {
  assert.equal(keys.length, 104);
  assert.equal(Object.keys(byCode).length, 104);
  assert.equal(new Set(keys.map(k => k.id)).size, 104);
  assert.equal(new Set(keys.flatMap(k => [String(k.down), String(k.up)])).size, 208);
  for (const k of keys) {
    assert.ok(k.id >= 0 && k.id < 104);
    assert.ok(k.x + k.w <= 23 && k.y + k.h <= 6.5);
    for (const other of keys) {
      if (k === other) continue;
      assert.ok(k.x >= other.x + other.w || k.y >= other.y + other.h ||
        other.x >= k.x + k.w || other.y >= k.y + k.h, k.code + " / " + other.code);
    }
  }
  assert.deepEqual(A.down.map(hz), [1600, 3200, 5800]);
  assert.deepEqual(A.up.map(hz), [1600, 3200, 6800]);
});

test("all events at 44.1, 48 and 96 kHz decode from PCM", () => {
  for (const rate of [44100, 48000, 96000]) for (const key of keys) for (const edge of ["down","up"]) {
    const event = decoder.predict(synth(key,edge,rate), rate);
    assert.ok(event.accepted, key.code + " " + event.reason);
    assert.equal(event.key, key);
    assert.equal(event.edge, edge);
  }
});

test("reject silence, non-finite data, clipped audio, missing tones and wrong checksum", () => {
  assert.throws(() => decoder.predict(down(A), 16000), RangeError);
  assert.throws(() => decoder.predict(new Float32Array(50), 48000), RangeError);
  assert.equal(classify(new Float32Array(1800)).accepted, false);
  assert.equal(classify(new Float32Array(1800).fill(NaN)).accepted, false);
  assert.equal(classify(down(A).map(x => 4*x)).reason, "訊號削波");
  assert.equal(classify(synth(A, "down", 48000, {gain:[1,1,0]})).accepted, false);
  assert.equal(classify(down({down:[0,8,22]})).reason, "校驗音不符");
  assert.equal(classify(synth(A, "down", 48000, {drift:[0,0,85]})).accepted, false);
});

test("two equally loud pilot keys do not turn into a different accepted key", () => {
  const a = down(A), s = down(S);
  assert.equal(classify(a.map((v,i) => (v+s[i])/2)).reason, "多重音峰");
});

test("supervised calibration only admits verified labels and changes the score", () => {
  const sample = synth(A, "down", 48000, {drift:[31,-32,20]});
  const event = classify(sample);
  assert.equal(event.valid, true);
  assert.equal(decoder.teach(S, "down", event), false);
  assert.equal(decoder.teach(A, "up", event), false);
  assert.equal(decoder.teach(A, "down", classify(new Float32Array(2000))), false);
  for (let i=0; i<3; i++) assert.ok(decoder.teach(A,"down",event));
  assert.equal(decoder.learned, 3);
  assert.ok(classify(sample).score > event.score);
});

test("orphan ups, duplicates, Shift hold, rejection and stuck modifier expiration", () => {
  const state = new HeldKeys();
  const up = classify(synth(A, "up")), press = classify(down(A));
  assert.equal(state.update(up, 0), false);
  assert.equal(state.update(classify(down(byCode.ShiftLeft)), 10), true);
  assert.ok(state.update(press, 100));
  assert.equal(state.update(press, 120), false);
  assert.equal(state.update({accepted:false}, 150), false);
  assert.equal(state.keys.size, 2);
  assert.ok(state.update(up, 200));
  state.expire(3009);
  assert.equal(state.keys.size, 1);
  state.expire(3010);
  assert.equal(state.keys.size, 0);
});

test("streaming onset detector accepts non-aligned 128-sample blocks", () => {
  for (const rate of [44100,48000,96000]) {
    const out = [];
    const gate = new Gate(rate, (pcm, fs) => {
      const event = decoder.predict(pcm, fs);
      out.push(event.key?.code + "/" + event.edge);
    });
    const signals = [[S,"down"], [S,"up"], [byCode.ShiftRight,"down"], [byCode.ShiftRight,"up"]];
    const stream = new Float32Array(rate);
    signals.forEach(([key,edge],i) => stream.set(synth(key,edge,rate), 821 + i * rate / 8));
    for (let i=0;i<stream.length;i+=128) gate.push(stream.subarray(i,i+128));
    assert.deepEqual(out, signals.map(([k,e]) => k.code + "/" + e));
  }
});

test("energy budget counts the return stroke only once", () => {
  const result = estimate(0.5, 3, 2, 24.75);
  assert.equal(result.mechanical, 1500);
  assert.equal(result.harvest, 30);
  assert.equal(result.required, 49.5);
  assert.ok(Math.abs(result.threshold - 3.3) < 1e-9);
});

test("isolated reed tuner rejects triads and measures detuned single peaks", () => {
  for (const rate of [44100,48000,96000]) {
    for (let i=0; i<31; i++) {
      const pcm = synth({down:[i]}, "down", rate, {drift:[-37]});
      const measured = measureTone(pcm,rate);
      assert.ok(Math.abs(measured.frequency - (hz(i)-37)) < 2);
    }
    assert.equal(measureTone(synth(A,"down",rate),rate).frequency,undefined);
  }
});
