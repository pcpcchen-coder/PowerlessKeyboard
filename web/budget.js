(function () {
  "use strict";
  function estimate(force, travel, eff, cost) {
    const mechanical = force * travel * 1000; // N × mm → µJ
    const harvest = mechanical * eff / 100, required = 2 * cost;
    return {mechanical, harvest, required, threshold: required / mechanical * 100};
  }
  if (typeof module !== "undefined") { module.exports = estimate; return; }
  const $ = id => document.getElementById(id);
  const ids = ["force", "travel", "eff", "cost"];
  function update() {
    const params = ids.map(id => Number($(id).value));
    const {harvest, required, threshold} = estimate(...params);
    ids.forEach((id, n) => $(id + "Value").textContent = params[n] + [" N"," mm"," %"," µJ"][n]);
    const total = Math.max(harvest, required);
    for (const [id, value] of Object.entries({harvest, required})) {
      $(id).textContent = value.toFixed(1) + " µJ";
      $(id + "Bar").style.width = 100 * value / total + "%";
    }
    const gap = harvest - required;
    $("balance").textContent = (gap < 0 ? "尚缺 " : "估算剩餘 ") + Math.abs(gap).toFixed(1) + " µJ";
    $("threshold").textContent = "收支平衡所需的總效率約 " + threshold.toFixed(2) + "%";
  }
  for (const id of ids) $(id).oninput = update;
  update();
})();
