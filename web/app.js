(() => {
  "use strict";
  const {keys, byCode, hz} = PKLayout;
  const $ = id => document.getElementById(id);
  const held = new PK.HeldKeys(), caps = new Map(), pointers = new Map();
  let model, current = "KeyA", mode = "simulation", demoId = 0, running = false;
  let speaker, capture, lastLearned, capsLock = false, history = [];
  let audible = false, opening = false, generation = 0;
  const colors = ["#67e8c3", "#ffbe65", "#bba7ff"];
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  function chart(result) {
    const {bins, step} = result.spec;
    const x = f => 12 + f * 775 / 8000;
    const max = Math.max(1e-7, ...bins);
    const y = value => 142 - 103 * Math.min(1, Math.max(0, (20 * Math.log10(value / max) + 68) / 68));
    const paths = [];
    for (const value of [39, 65, 91, 117, 142]) {
      paths.push(`<path d="M12 ${value}H787" stroke="#30454d" stroke-width="1"/>`);
    }
    for (let j = 0; j <= 8; j++) {
      const a = x(j * 1000);
      paths.push(`<path d="M${a} 36V142" stroke="#364b52" stroke-dasharray="3 5"/>
        <text x="${a}" y="166" font-size="14" fill="#afc3c8" text-anchor="${j === 8 ? "end" : "middle"}">${j ? j+"k" : "0"}${j===8?" Hz":""}</text>`);
    }
    let path = "M12 142";
    for (let i = 0; i * step <= 8000; i++) path += "L" + x(step * i).toFixed(2) + " " + y(bins[i]).toFixed(2);
    paths.push(`<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#67e8c3" stop-opacity=".44"/>
      <stop offset="1" stop-color="#67e8c3" stop-opacity=".04"/></linearGradient></defs>
      <path d="${path}L787 142Z" fill="url(#fade)"/><path d="${path}" fill="none" stroke="#82d9c9" stroke-width="1.9"/>`);
    if (result.valid) {
      const positions = result.winners.map(n => x(result.peaks[n]));
      const labels = positions.map(p => Math.min(745, Math.max(44, p)));
      for (let i = 1; i < 3; i++) if (labels[i] - labels[i-1] < 92) {
        labels[i-1] -= 45; labels[i] += 45;
      }
      positions.forEach((p, i) => {
        const n = result.winners[i], height = y(result.amplitudes[n]), c = colors[i];
        paths.push(`<path d="M${p} ${height} L${labels[i]} 26" stroke="${c}" stroke-dasharray="3 3"/>
          <circle cx="${p}" cy="${height}" r="4" fill="${c}"/>
          <text x="${labels[i]}" y="19" text-anchor="middle" fill="${c}" font-size="17" font-weight="600">${result.peaks[n]} Hz</text>`);
      });
    }
    $("chart").innerHTML = '<g font-family="monospace">' + paths.join("") + "</g>";
  }
  function paintKeys() {
    for (const [code, el] of caps) {
      el.classList.toggle("selected", code === current);
      el.classList.toggle("held", held.keys.has(code));
      el.setAttribute("aria-pressed", String(held.keys.has(code)));
    }
  }
  function show(result, rate) {
    chart(result);
    $("specMeta").textContent = (rate / 1000) + " kHz · 32 ms";
    $("source").textContent = mode === "simulation" ? "合成訊號" : "麥克風訊號";
    $("bigKey").textContent = result.key?.label ?? "—";
    $("bigKey").style.fontSize = (result.key?.label.length ?? 0) > 2 ? "15px" : "";
    $("keyCode").textContent = result.key?.code ?? "未輸入";
    $("verdict").textContent = result.accepted ? (result.edge === "down" ? "按下 ↓" : "放開 ↑") : result.reason;
    $("score").textContent = result.valid ? result.score.toFixed(3) : "—";
    for (let i = 0; i < 3; i++) {
      $("tone" + i).textContent = result.valid ? hz(result.winners[i]) : "";
    }
    current = result.key?.code;
    paintKeys();
  }
  function type(key) {
    const has = code => held.keys.has(code + "Left") || held.keys.has(code + "Right");
    const shift = has("Shift");
    const out = $("typing");
    if (has("Control") || has("Meta") || has("Alt")) return;
    if (key.code === "CapsLock") { capsLock = !capsLock; return; }
    if (key.code === "Backspace") { out.textContent = out.textContent.slice(0, -1); return; }
    let char = {Space: " ", Enter: "\n", NumpadEnter: "\n", Tab: "    "}[key.code];
    if (/^Key[A-Z]$/.test(key.code)) char = shift !== capsLock ? key.label : key.label.toLowerCase();
    else if (key.label.length === 1 && !key.code.startsWith("Arrow")) char = (shift && key.shifted) || key.label;
    if (char) out.textContent = (out.textContent + char).slice(-500);
    out.scrollTop = out.scrollHeight;
  }
  function tuneTarget() {
    const key = byCode[$("target").value];
    return hz([...key.down, key.up[2]][Number($("reed").value)]);
  }
  function tune(samples, rate) {
    const r = PK.measureTone(samples, rate);
    chart(r);
    const target = tuneTarget(), delta = Math.round(r.frequency - target);
    $("source").textContent = "單片調音";
    $("specMeta").textContent = (rate / 1000) + " kHz · 32 ms";
    $("bigKey").style.fontSize = "";
    $("bigKey").textContent = "ABDU"[Number($("reed").value)];
    $("keyCode").textContent = $("target").value;
    $("verdict").textContent = r.reason || ("峰值 " + Math.round(r.frequency) + " Hz");
    $("score").textContent = "—";
    for (const id of ["tone0","tone1","tone2"]) $(id).textContent = "";
    $("tuneInfo").textContent = "目標 " + target + " Hz · " + (r.reason ||
      ("偏差 " + (delta > 0 ? "+" : "") + delta + " Hz · " +
        (Math.abs(delta) <= 20 ? "符合初步目標" : delta < 0 ? "音偏低，縮短自由段" : "音偏高，加長自由段")));
  }
  function receive(samples, rate) {
    if (mode === "microphone" && $("task").value === "tune") { tune(samples, rate); return; }
    const result = model.predict(samples, rate);
    const now = performance.now();
    held.expire(now);
    const changed = held.update(result, now);
    if (changed && result.edge === "down") type(result.key);
    const label = result.accepted ? result.key.code + (result.edge === "down" ? " ↓" : " ↑") : "略過 · " + result.reason;
    history = history.slice(-3).concat(label);
    $("eventLog").textContent = history.join("   ·   ");
    show(result, rate);
    if (mode === "microphone") {
      if (result.valid && result.candidate.key.code === $("target").value &&
          result.candidate.edge === $("edge").value) lastLearned = {result, time: now};
      updateTeach();
    }
  }
  function simulate(key, edge) {
    if (!model || mode !== "simulation") return;
    const samples = PK.synth(key, edge);
    receive(samples, 48000);
    if (audible && speaker) {
      const clip = speaker.createBuffer(1, samples.length, 48000);
      clip.copyToChannel(samples, 0);
      const source = speaker.createBufferSource(), gain = speaker.createGain();
      gain.gain.value = 0.10;
      source.buffer = clip;
      source.connect(gain).connect(speaker.destination);
      source.start();
    }
  }
  function releaseAll() {
    held.keys.clear(); pointers.clear(); capsLock = false; paintKeys();
  }
  function endDemo() {
    demoId++;
    if (running) releaseAll();
    running = false;
    $("demo").innerHTML = "<span aria-hidden='true'>▶</span> 播放示範";
  }
  $("demo").onclick = async () => {
    if (running) { endDemo(); return; }
    if (!model || mode !== "simulation") return;
    releaseAll();
    running = true;
    const id = ++demoId;
    $("demo").textContent = "■ 停止示範";
    const sequence = ["+ShiftLeft", "+KeyA", "-KeyA", "-ShiftLeft", "+KeyS", "-KeyS", "+Space", "-Space"];
    for (const item of sequence) {
      if (demoId !== id) return;
      simulate(byCode[item.slice(1)], item[0] === "+" ? "down" : "up");
      await delay(410);
    }
    if (demoId === id) endDemo();
  };
  $("sound").onclick = async () => {
    if (!audible) {
      speaker ??= new AudioContext();
      await speaker.resume();
    }
    audible = !audible;
    $("sound").setAttribute("aria-pressed", String(audible));
    $("sound").textContent = audible ? "關閉試聽" : "開啟試聽";
  };
  for (const key of keys) {
    const el = document.createElement("button");
    el.className = "key" + (key.label.length > 2 ? " long" : "") +
      (key.w > 1 && key.code !== "Space" || key.group === "nav" || key.y === 0 || key.code === "NumLock" ? " muted" : "");
    el.dataset.code = key.code;
    el.title = key.code + "   ↓ " + key.down.map(hz).join(" / ") + " Hz   ↑ " + key.up.map(hz).join(" / ") + " Hz";
    el.setAttribute("aria-label", key.code);
    const pct = (n, base) => 100 * n / base + "%";
    Object.assign(el.style, {left:pct(key.x + 0.35, 23.6), top:pct(key.y + 0.32, 7.1),
      width:pct(key.w - 0.1, 23.6), height:pct(key.h - 0.16, 7.1)});
    if (key.shifted) {
      const shifted = document.createElement("small");
      shifted.textContent = key.shifted;
      el.append(shifted);
    }
    el.append(key.label);
    el.onpointerdown = e => {
      if (mode !== "simulation" || e.button !== 0) return;
      endDemo();
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, key);
      simulate(key, "down");
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = e => {
      if (pointers.delete(e.pointerId)) simulate(key, "up");
    };
    el.onclick = e => {
      if (mode === "microphone") { $("target").value = key.code; lastLearned = null; updateTeach(); }
      else if (e.detail === 0) { endDemo(); simulate(key, "down"); simulate(key, "up"); }
    };
    caps.set(key.code, el);
    $("keyboard").append(el);
    $("target").add(new Option(key.code, key.code));
  }
  $("target").value = "KeyA";
  function updateTeach() {
    const tuning = $("task").value === "tune";
    $("learn").hidden = $("edge").hidden = $("learnInfo").hidden = tuning;
    $("reed").hidden = $("tuneInfo").hidden = !tuning;
    $("tuneInfo").textContent = "請單獨撥動這片，目標 " + tuneTarget() + " Hz";
    const candidate = lastLearned?.result.candidate;
    const can = !!candidate && candidate.key.code === $("target").value && candidate.edge === $("edge").value;
    $("learn").disabled = !can;
    $("learnInfo").textContent = "已校準 " + (model?.learned ?? 0) + " 筆 · " +
      (candidate ? "待確認 " + candidate.key.code + (candidate.edge === "down" ? " ↓" : " ↑") : "選擇目標，再撥動實體簧片。");
  }
  $("task").onchange = () => {
    lastLearned = null; releaseAll(); updateTeach();
    $("source").textContent = $("task").value === "tune" ? "單片調音" : "麥克風";
    $("chart").replaceChildren();
    $("bigKey").textContent = $("score").textContent = "—";
    $("keyCode").textContent = "等待訊號";
    $("verdict").textContent = "實測模式";
    for (const id of ["tone0","tone1","tone2"]) $(id).textContent = "";
  };
  $("target").onchange = $("edge").onchange = $("reed").onchange = () => { lastLearned = null; updateTeach(); };
  $("learn").onclick = () => {
    if (!lastLearned || !capture) return;
    if (model.teach(byCode[$("target").value], $("edge").value, lastLearned.result)) lastLearned = null;
    updateTeach();
  };
  const workletSource = `class Input extends AudioWorkletProcessor {
    process(inputs) {
      if (inputs[0][0]) this.port.postMessage(inputs[0][0]);
      return true;
    }
  }
  registerProcessor("acoustic-input", Input);`;
  function stopMic() {
    generation++;
    if (capture) {
      capture.node.port.onmessage = null;
      capture.stream.getTracks().forEach(track => track.stop());
      capture.context.close();
      capture = null;
    }
    opening = false;
    lastLearned = null;
    updateTeach();
    $("mic").textContent = "啟動麥克風";
    $("micInfo").textContent = "尚未收音。使用預設麥克風，只在本機辨識專用三音碼。";
    releaseAll();
  }
  $("mic").onclick = async () => {
    if (capture || opening) { stopMic(); return; }
    const token = ++generation;
    let stream, context;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error("請使用 localhost 或 HTTPS 的新版瀏覽器");
      opening = true;
      $("mic").textContent = "取消啟動";
      context = new AudioContext({latencyHint:"interactive"});
      await context.resume();
      if (token !== generation) { context.close(); return; }
      stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,
        autoGainControl:false, echoCancellation:false, noiseSuppression:false}});
      const url = URL.createObjectURL(new Blob([workletSource], {type:"text/javascript"}));
      try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      if (token !== generation) { stream.getTracks().forEach(t => t.stop()); context.close(); return; }
      if (context.sampleRate < 20000 || context.sampleRate > 128000) throw new Error("取樣率不支援，請切換為 48 kHz");
      const node = new AudioWorkletNode(context,"acoustic-input", {numberOfOutputs:0});
      const gate = new PK.Gate(context.sampleRate, receive);
      node.port.onmessage = event => { if (token === generation) gate.push(event.data); };
      const source = context.createMediaStreamSource(stream);
      source.connect(node);
      capture = {context, stream, source, node};
      stream.getAudioTracks()[0].onended = () => { if (token === generation) stopMic(); };
      opening = false;
      $("mic").textContent = "停止收音";
      $("micInfo").textContent = "收音中 · " + context.sampleRate + " Hz · 離開分頁自動停止，重新整理將清除校準。";
    } catch (error) {
      stream?.getTracks().forEach(t => t.stop());
      if (context && context.state !== "closed") context.close();
      if (token === generation) {
        stopMic();
        $("micInfo").textContent = "無法啟動收音 · " + error.message;
      }
    }
  };
  function switchMode(next) {
    if (mode === next) return;
    endDemo(); stopMic(); mode = next;
    const mic = next === "microphone";
    $("task").value = "decode"; updateTeach();
    $("micPanel").hidden = !mic;
    $("microphone").setAttribute("aria-pressed", String(mic));
    $("simulation").setAttribute("aria-pressed", String(!mic));
    $("hint").textContent = mic ? "點鍵帽選校準目標，需自製發聲機構。" : "按住可測試組合鍵，放開會產生另一組聲音。";
    $("demo").disabled = $("sound").disabled = mic;
    $("clear").click();
    if (!mic) show(model.predict(PK.synth(byCode.KeyA,"down"),48000),48000);
    else {
      current = null; paintKeys();
      $("chart").replaceChildren();
      for (const id of ["tone0","tone1","tone2","specMeta"]) $(id).textContent = "";
      $("keyCode").textContent = "等待訊號";
      $("verdict").textContent = "實測模式";
      $("bigKey").textContent = $("score").textContent = "—";
      $("source").textContent = "麥克風";
    }
  }
  $("simulation").onclick = () => switchMode("simulation");
  $("microphone").onclick = () => switchMode("microphone");
  $("clear").onclick = () => {
    endDemo(); releaseAll(); history = [];
    $("typing").textContent = "";
    $("eventLog").textContent = "等待測試";
    lastLearned = null; updateTeach();
  };
  setInterval(() => {
    const count = held.keys.size;
    held.expire(performance.now());
    if (count !== held.keys.size) paintKeys();
    if (lastLearned && performance.now() - lastLearned.time > 10000) { lastLearned = null; updateTeach(); }
  }, 150);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { endDemo(); stopMic(); }
  });
  window.addEventListener("pagehide", stopMic);
  model = PK.model();
  show(model.predict(PK.synth(byCode.KeyA, "down"), 48000), 48000);
})();
