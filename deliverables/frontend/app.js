"use strict";

const byId = id => document.getElementById(id);
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit",
  second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23"
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
});

function make(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function seconds(ms) {
  return Number((ms / 1000).toFixed(3)) + " s";
}

function content(value) {
  if (value == null || value === "") return "未记录";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function render(trace) {
  const start = Date.parse(trace.start);
  const duration = Date.parse(trace.end) - start;
  const calls = trace.turns.flatMap(turn => turn.calls);
  byId("title").textContent = trace.title;
  byId("date").textContent = dateFormat.format(start);
  byId("question").textContent = trace.question;
  byId("elapsed").textContent = seconds(duration);
  byId("turn-count").textContent = trace.turns.length;
  byId("call-count").textContent = calls.length;
  byId("source").textContent = trace.source;
  byId("answer").textContent = content(trace.answer);

  const waterfall = byId("waterfall");
  waterfall.replaceChildren();
  const axis = make("div", "axis");
  for (const label of ["调用与摘要", "开始时间", "持续时长"]) axis.append(make("span", "", label));
  const ticks = make("div", "ticks");
  for (let i = 0; i <= 4; i++) {
    const tick = make("span", "", seconds(duration * i / 4));
    tick.style.left = (i * 25) + "%";
    ticks.append(tick);
  }
  axis.append(ticks);
  waterfall.append(axis);
  let selected;
  let first;
  document.querySelector(".detail").hidden = !calls.length;
  trace.turns.forEach((turn, index) => {
    const group = make("div", "turn", "第 " + (index + 1) + " 轮");
    group.append(make("small", "", turn.calls.length + " 次调用"));
    waterfall.append(group);
    const ordered = [...turn.calls].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    ordered.forEach(call => {
      const begin = Date.parse(call.start);
      const time = timeFormat.format(begin);
      const span = call.end == null ? null : Date.parse(call.end) - begin;
      const elapsed = span == null ? "未记录结束" : seconds(span);
      const row = make("button", "call");
      row.type = "button";
      row.setAttribute("aria-pressed", "false");
      row.setAttribute("aria-label", [call.name, time, elapsed, call.summary].join("，"));
      const label = make("span", "label");
      label.append(make("b", "", call.name), make("small", "", call.summary));
      const track = make("span", "track");
      track.setAttribute("aria-hidden", "true");
      const bar = make("span", "bar " + (call.type === "tool" ? "tool" : "model"));
      const position = duration > 0 ? (begin - start) / duration * 100 : 0;
      bar.style.left = Math.max(0, Math.min(100, position)) + "%";
      if (span == null) bar.classList.add("open");
      else bar.style.width = (duration > 0 ? span / duration * 100 : 0) + "%";
      track.append(bar);
      row.append(label, make("span", "clock", time), make("span", "duration", elapsed), track);
      row.addEventListener("click", () => {
        if (selected) selected.setAttribute("aria-pressed", "false");
        selected = row;
        row.setAttribute("aria-pressed", "true");
        const type = call.type === "tool" ? "工具" : "模型";
        byId("detail-position").textContent = "第 " + (index + 1) + " 轮 · " + type + "调用";
        byId("detail-name").textContent = call.name;
        byId("detail-time").textContent = time + " · " + elapsed;
        byId("detail-summary").textContent = call.summary;
        byId("detail-input").textContent = content(call.input);
        byId("detail-output").textContent = content(call.output);
      });
      waterfall.append(row);
      if (!first || (call.type === "tool" && !first.isTool)) first = { row, isTool: call.type === "tool" };
    });
  });
  first?.row.click();
}

const traces = window.TRACES || [];
if (traces.length) {
  const picker = byId("sample");
  traces.forEach((trace, index) => picker.add(new Option(trace.title, index)));
  picker.addEventListener("change", () => render(traces[picker.selectedIndex]));
  byId("workspace").hidden = false;
  render(traces[0]);
} else {
  byId("empty").hidden = false;
  byId("sample").disabled = true;
}
