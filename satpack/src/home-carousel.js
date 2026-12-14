import { marketTrack } from "./home.js";

const pixelsPerSecond = 20;

class HomeMarket extends HTMLElement {
  connectedCallback() {
    if (!this.querySelector(".home-track")) this.innerHTML = marketTrack();
    this.track = this.querySelector(".home-track");
    this.controls = this.querySelector(".carousel-controls");
    this.toggle = this.controls.querySelector("button");
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
    this.animations = [];
    this.layoutKey = null;
    this.cardsHTML = null;
    this.paused = false;
    this.inView = false;
    this.listeners = new AbortController();
    const opts = { signal: this.listeners.signal };
    this.toggle.addEventListener(
      "click",
      () => {
        this.paused = !this.paused;
        this.syncPlayback();
      },
      opts,
    );
    this.track.addEventListener(
      "dragstart",
      (event) => event.preventDefault(),
      opts,
    );
    this.track.addEventListener(
      "focusin",
      (event) => this.revealFocused(event.target),
      opts,
    );
    this.track.addEventListener(
      "focusout",
      () => queueMicrotask(() => this.syncPlayback()),
      opts,
    );
    this.motion.addEventListener("change", () => this.layout(), opts);
    document.addEventListener(
      "visibilitychange",
      () => this.syncPlayback(),
      opts,
    );
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.track);
    this.visibility = new IntersectionObserver(([entry]) => {
      this.inView = entry.isIntersecting;
      this.syncPlayback();
    });
    this.visibility.observe(this.track);
  }
  disconnectedCallback() {
    this.listeners.abort();
    this.resize.disconnect();
    this.visibility.disconnect();
    this.animations.forEach((animation) => animation.cancel());
  }
  setCards(html, preview) {
    this.querySelector(".preview-note").hidden = !preview;
    if (html === this.cardsHTML) return;
    const focused = this.track.contains(document.activeElement)
      ? document.activeElement.hash
      : null;
    if (this.cardsHTML === null && this.track.childElementCount) {
      const template = document.createElement("template");
      template.innerHTML = html;
      if (this.track.innerHTML !== template.innerHTML)
        this.track.replaceChildren(template.content);
    } else {
      this.track.innerHTML = html;
    }
    this.cardsHTML = html;
    this.layout(true);
    if (focused)
      [...this.track.children]
        .find((card) => card.hash === focused)
        ?.focus({ preventScroll: true });
  }
  layout(force = false) {
    const cards = [...this.track.children];
    const style = getComputedStyle(this.track);
    const columns = Number(style.getPropertyValue("--market-columns"));
    const gap = parseFloat(style.columnGap);
    const loop =
      columns > 0 &&
      Number.isFinite(gap) &&
      typeof Element.prototype.animate === "function" &&
      !this.motion.matches &&
      cards.length > columns &&
      this.track.clientWidth > 0;
    const key = [this.track.clientWidth, columns, cards.length, loop].join("/");
    if (!force && key === this.layoutKey) return;
    this.layoutKey = key;
    const phase = this.animations.length
      ? (this.animations[0].currentTime % this.duration) / this.duration
      : 0;
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
    this.track.toggleAttribute("data-loop", loop);
    this.controls.hidden = !loop;
    if (!loop) return;
    const stride = cards[0].getBoundingClientRect().width + gap;
    this.duration = (1000 * cards.length * stride) / pixelsPerSecond;
    // Each card wraps just outside the viewport, so even the seam uses the original clickable card.
    const frames = [
      { transform: "translate3d(" + (cards.length - 1) * stride + "px, 0, 0)" },
      { transform: "translate3d(" + -stride + "px, 0, 0)" },
    ];
    this.animations = cards.map((card, i) => {
      const animation = card.animate(frames, {
        duration: this.duration,
        delay: (-(cards.length - 1 - i) * this.duration) / cards.length,
        iterations: Infinity,
        easing: "linear",
      });
      animation.pause();
      animation.currentTime = phase * this.duration;
      return animation;
    });
    this.syncPlayback();
  }
  syncPlayback() {
    const playing =
      this.inView &&
      !document.hidden &&
      !this.paused &&
      !this.track.querySelector(":focus-visible");
    for (const animation of this.animations) {
      if (playing) animation.play();
      else animation.pause();
    }
    this.toggle.textContent = this.paused ? "Play" : "Pause";
    this.toggle.setAttribute(
      "aria-label",
      this.paused ? "Resume market scrolling" : "Pause market scrolling",
    );
  }
  revealFocused(card) {
    if (!this.animations.length || !card.matches(".market-card:focus-visible"))
      return;
    this.syncPlayback();
    const box = card.getBoundingClientRect();
    const frame = this.track.getBoundingClientRect();
    if (box.left < frame.left - 1 || box.right > frame.right + 1) {
      const index = [...this.track.children].indexOf(card);
      for (const animation of this.animations)
        animation.currentTime =
          (index * this.duration) / this.animations.length;
    }
  }
}
customElements.define("home-market", HomeMarket);
