// Physical positions in 19.05 mm units, independent of the host's input language.
(function (host) {
  "use strict";
  const keys = [];
  function row(x, y, specs, group = "main") {
    for (const item of specs) {
      const [code, label, w = 1, h = 1, shifted] =
        typeof item === "string" ? [item, item] : item;
      keys.push({code, label, x, y, w, h, group, shifted});
      x += w;
    }
  }
  const letters = s => [...s].map(c => ["Key" + c, c]);
  const symbol = (code, label, shifted) => [code, label, 1, 1, shifted];
  row(0, 0, [["Escape", "Esc"]]);
  for (let n = 0; n < 3; n++) {
    row(2 + n * 4.5, 0, Array.from({length: 4}, (_, i) => "F" + (n * 4 + i + 1)));
  }
  row(15.5, 0, [["PrintScreen", "Prt Sc"], ["ScrollLock", "Scr Lk"], "Pause"], "nav");
  row(0, 1.5, [
    symbol("Backquote", "`", "~"),
    ...[..."1234567890"].map((c, i) => symbol("Digit" + c, c, "!@#$%^&*()"[i])),
    symbol("Minus", "-", "_"), symbol("Equal", "=", "+"), ["Backspace", "Backspace", 2]
  ]);
  row(0, 2.5, [["Tab", "Tab", 1.5], ...letters("QWERTYUIOP"),
    symbol("BracketLeft", "[", "{"), symbol("BracketRight", "]", "}"),
    ["Backslash", "\\", 1.5, 1, "|"]]);
  row(0, 3.5, [["CapsLock", "Caps Lock", 1.75], ...letters("ASDFGHJKL"),
    symbol("Semicolon", ";", ":"), symbol("Quote", "'", '"'), ["Enter", "Enter", 2.25]]);
  row(0, 4.5, [["ShiftLeft", "Shift", 2.25], ...letters("ZXCVBNM"),
    symbol("Comma", ",", "<"), symbol("Period", ".", ">"), symbol("Slash", "/", "?"),
    ["ShiftRight", "Shift", 2.75]]);
  row(0, 5.5, [["ControlLeft", "Ctrl", 1.25], ["MetaLeft", "Win", 1.25],
    ["AltLeft", "Alt", 1.25], ["Space", "Space", 6.25], ["AltRight", "Alt", 1.25],
    ["MetaRight", "Win", 1.25], ["ContextMenu", "Menu", 1.25], ["ControlRight", "Ctrl", 1.25]]);
  row(15.5, 1.5, [["Insert", "Ins"], "Home", ["PageUp", "PgUp"]], "nav");
  row(15.5, 2.5, [["Delete", "Del"], "End", ["PageDown", "PgDn"]], "nav");
  row(16.5, 4.5, [["ArrowUp", "↑"]], "nav");
  row(15.5, 5.5, [["ArrowLeft", "←"], ["ArrowDown", "↓"], ["ArrowRight", "→"]], "nav");
  row(19, 1.5, [["NumLock", "Num"], ["NumpadDivide", "/"],
    ["NumpadMultiply", "*"], ["NumpadSubtract", "-"]], "pad");
  const digits = str => [...str].map(c => ["Numpad" + c, c]);
  row(19, 2.5, [...digits("789"), ["NumpadAdd", "+", 1, 2]], "pad");
  row(19, 3.5, digits("456"), "pad");
  row(19, 4.5, [...digits("123"), ["NumpadEnter", "Enter", 1, 2]], "pad");
  row(19, 5.5, [["Numpad0", "0", 2], ["NumpadDecimal", "."]], "pad");

  // Put the pilot keys at the corners of a 2 x 2 subset of the acoustic code.
  const pilot = {KeyA: 0, KeyS: 1, ShiftLeft: 13, Space: 14};
  const reserved = new Set(Object.values(pilot));
  const byCode = {};
  let next = 0;
  for (const key of keys) {
    while (reserved.has(next)) next++;
    const id = pilot[key.code] ?? next++;
    const a = Math.floor(id / 13), b = id % 13, check = (a + 2 * b) % 5;
    Object.assign(key, {id, a, b, check, down: [a, 8 + b, 21 + check], up: [a, 8 + b, 26 + check]});
    byCode[key.code] = key;
  }
  const hz = i => 1600 + 200 * i;
  const lengthMM = i => 1000 * Math.sqrt(1.8751 ** 2 * 0.00015 *
    Math.sqrt(200e9 / (12 * 7850)) / (2 * Math.PI * hz(i)));
  const layout = {keys, byCode, pilot, hz, lengthMM};
  if (typeof module !== "undefined") module.exports = layout;
  else host.PKLayout = layout;
})(globalThis);
