import { liveHistory, previewHistory, intervals, refreshMs } from "./price-history.js";
import previews from "./market-preview.json";
import { esc } from "./ui.js";

const fmt = (n, unit) =>
  (unit === "USD" ? "$" : "") +
  n.toLocaleString("en", { maximumSignificantDigits: 4 }) +
  (unit === "USD" ? "" : " " + unit);
const clock = (t, seconds = false) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
  });

class PriceChart extends HTMLElement {
  connectedCallback() {
    this.range = "1m";
    this.request ??= 0;
    this.series = null;
    this.index = null;
    this.innerHTML =
      '<div class="chart-head"><div><h2>Price chart</h2><b class="chart-price">—</b> <span class="chart-change"></span></div><div class="chart-ranges" role="group" aria-label="Price interval">' +
      Object.keys(intervals)
        .map(
          (k) =>
            '<button type="button" data-range="' +
            k +
            '" aria-pressed="' +
            (k === this.range) +
            '">' +
            k +
            "</button>",
        )
        .join("") +
      '</div></div><div class="chart-plot" tabindex="0" aria-label="Price history. Use left and right arrow keys to inspect prices."></div><div class="chart-caption"><span class="chart-source"></span><span class="chart-time"></span></div>';
    this.plot = this.querySelector(".chart-plot");
    this.source = this.querySelector(".chart-source");
    this.time = this.querySelector(".chart-time");
    this.listeners = new AbortController();
    const opts = { signal: this.listeners.signal };
    this.addEventListener(
      "click",
      (e) => {
        const button = e.target.closest("[data-range]");
        if (!button || button.dataset.range === this.range) return;
        this.range = button.dataset.range;
        this.index = null;
        this.querySelectorAll("[data-range]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b === button)),
        );
        this.series = null;
        this.refresh();
      },
      opts,
    );
    this.plot.addEventListener(
      "pointermove",
      (event) => {
        if (!this.layout || !this.visible.length) return;
        const { start, end, left, right } = this.layout;
        const x = event.clientX - this.plot.getBoundingClientRect().left;
        const t =
          start +
          Math.max(0, Math.min(1, (x - left) / (right - left))) * (end - start);
        let i = 0;
        while (
          i + 1 < this.visible.length &&
          Math.abs(this.visible[i + 1][0] - t) <
            Math.abs(this.visible[i][0] - t)
        )
          i++;
        this.select(i);
      },
      opts,
    );
    this.plot.addEventListener("pointerleave", () => this.select(null), opts);
    this.plot.addEventListener("blur", () => this.select(null), opts);
    this.plot.addEventListener(
      "keydown",
      (event) => {
        if (
          !this.visible?.length ||
          !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
        )
          return;
        event.preventDefault();
        const last = this.visible.length - 1;
        const i =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : (this.index ?? last) + (event.key === "ArrowLeft" ? -1 : 1);
        this.select(Math.max(0, Math.min(i, last)));
      },
      opts,
    );
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(this.plot);
    this.demo = previews.find((r) => r.slug === this.dataset.preview);
    this.refresh();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !this.demo) this.refresh();
    }, opts);
  }
  disconnectedCallback() {
    this.listeners.abort();
    this.observer.disconnect();
    clearTimeout(this.timer);
    this.request++;
  }
  async refresh() {
    const request = ++this.request;
    clearTimeout(this.timer);
    if (this.demo) {
      this.series = previewHistory(this.demo, this.range);
      this.draw();
      return;
    }
    if (!this.dataset.mint || document.hidden) return;
    if (!this.series) this.draw();
    try {
      const series = await liveHistory(this.dataset.mint, this.range);
      if (this.isConnected && this.request === request) {
        this.series = series;
        this.index = null;
        this.draw();
      }
    } finally {
      if (this.isConnected && this.request === request)
        this.timer = setTimeout(() => this.refresh(), refreshMs(this.range));
    }
  }
  select(index) {
    this.index = index;
    const series = this.series,
      points = this.visible;
    if (!points?.length || !this.layout) return;
    const point = points[index ?? points.length - 1];
    this.querySelector(".chart-price").textContent = fmt(point[1], series.unit);
    this.time.textContent =
      new Date(point[0] * 1000).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }) +
      " · " +
      clock(point[0], intervals[this.range] < 60) +
      " UTC";
    const focus = this.plot.querySelector(".chart-focus");
    const { x, y } = this.layout;
    focus.style.display = index === null ? "none" : "";
    focus.setAttribute("transform", "translate(" + x(point[0]) + " 0)");
    focus.querySelector("circle").setAttribute("cy", y(point[1]));
  }
  draw() {
    if (!this.plot) return;
    const s = this.series;
    const points = s?.points ?? [];
    const end = points.at(-1)?.[0] ?? 0;
    const start = points.length > 1 ? points[0][0] : end - intervals[this.range];
    this.visible = points;
    this.source.textContent = s?.source ?? "Checking market prices…";
    this.time.textContent = "";
    this.layout = null;
    const change = this.querySelector(".chart-change");
    change.textContent = "";
    delete change.dataset.direction;
    if (!points.length) {
      this.plot.innerHTML =
        '<p class="chart-empty">' +
        (s
          ? "No confirmed prices in this time range."
          : "Loading price history…") +
        "</p>";
      this.querySelector(".chart-price").textContent = "—";
      return;
    }
    const width = Math.max(200, this.plot.clientWidth),
      height = width < 420 ? 192 : 236;
    const left = 5,
      right = width - (s.unit === "USD" ? 72 : 104),
      top = 11,
      bottom = height - 26;
    const values = points.map((p) => p[1]),
      lo = Math.min(...values),
      hi = Math.max(...values);
    const padding = Math.max((hi - lo) * 0.12, hi * 0.0005, 1e-16),
      min = Math.max(0, lo - padding),
      max = hi + padding;
    const x = (t) => left + ((t - start) / (end - start)) * (right - left),
      y = (v) => top + ((max - v) / (max - min)) * (bottom - top);
    this.layout = { start, end, left, right, x, y };
    const line = points
      .map(
        ([t, v], i) =>
          (i ? "L" : "M") + x(t).toFixed(2) + " " + y(v).toFixed(2),
      )
      .join(" ");
    const last = points[points.length - 1],
      first = points[0];
    const grid = [0, 0.5, 1]
      .map((f) => {
        const pos = top + f * (bottom - top);
        return (
          '<path class="chart-grid" d="M' +
          left +
          " " +
          pos +
          "H" +
          right +
          '"/><text x="' +
          (right + 7) +
          '" y="' +
          (pos + 3) +
          '">' +
          esc(fmt(max - f * (max - min), s.unit)) +
          "</text>"
        );
      })
      .join("");
    const times = [0, 0.5, 1]
      .map(
        (f) =>
          '<text x="' +
          (left + f * (right - left)) +
          '" y="' +
          (height - 4) +
          '" text-anchor="' +
          (f === 0 ? "start" : f === 1 ? "end" : "middle") +
          '">' +
          (end - start >= 86400
            ? new Date((start + f * (end - start)) * 1000).toLocaleDateString("en-GB", { day:"numeric", month:"short", timeZone:"UTC" })
            : clock(start + f * (end - start), intervals[this.range] < 60)) +
          "</text>",
      )
      .join("");
    const area =
      points.length > 1
        ? '<path class="chart-area" d="' +
          line +
          " L" +
          x(last[0]) +
          " " +
          bottom +
          " L" +
          x(first[0]) +
          " " +
          bottom +
          ' Z"/><path class="chart-line" d="' +
          line +
          '"/>'
        : "";
    this.plot.innerHTML =
      '<svg role="img" aria-label="' +
      this.range +
      " " +
      s.unit +
      ' price chart" viewBox="0 0 ' +
      width +
      " " +
      height +
      '"><defs><linearGradient id="price-fill" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#f7931a" stop-opacity=".34"/><stop offset="1" stop-color="#f7931a" stop-opacity=".035"/></linearGradient></defs>' +
      grid +
      times +
      area +
      '<circle cx="' +
      x(last[0]) +
      '" cy="' +
      y(last[1]) +
      '" r="3.2" fill="var(--chart-line, #bd5d0a)"/><g class="chart-focus"><line x1="0" x2="0" y1="' +
      top +
      '" y2="' +
      bottom +
      '"/><circle r="4"/></g></svg>';
    if (points.length > 1) {
      const pc = (last[1] / first[1] - 1) * 100;
      change.textContent = (pc >= 0 ? "+" : "") + pc.toFixed(2) + "%";
      change.dataset.direction = pc < 0 ? "down" : "up";
    } else this.source.textContent += " · first observation";
    this.select(
      this.index === null ? null : Math.min(this.index, points.length - 1),
    );
  }
}
customElements.define("price-chart", PriceChart);
