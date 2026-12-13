class HomeMarket extends HTMLElement {
  connectedCallback() {
    this.innerHTML =
      '<p class="preview-note" hidden><b>Market preview</b> · Simulated projects and prices.</p><div class="home-line"><div class="home-pin"></div><div class="home-track" role="region" aria-label="Markets by descending market cap" tabindex="0"></div></div><div class="carousel-controls" role="group" aria-label="Market carousel" hidden><button type="button" data-step="-1">Previous</button><button type="button" data-toggle></button><button type="button" data-step="1">Next</button></div>';
    this.track = this.querySelector(".home-track");
    this.pin = this.querySelector(".home-pin");
    this.controls = this.querySelector(".carousel-controls");
    this.toggle = this.querySelector("[data-toggle]");
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
    this.listeners = new AbortController();
    const opts = { signal: this.listeners.signal };
    this.setPaused(this.motion.matches);
    this.motion.addEventListener(
      "change",
      () => this.setPaused(this.motion.matches),
      opts,
    );
    this.controls.addEventListener(
      "click",
      (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        if (button === this.toggle) this.setPaused(!this.paused);
        else {
          this.setPaused(true);
          this.step(Number(button.dataset.step));
        }
      },
      opts,
    );
    this.track.addEventListener(
      "pointerdown",
      () => this.setPaused(true),
      opts,
    );
    this.track.addEventListener(
      "wheel",
      (e) => {
        if (e.deltaX || e.shiftKey) this.setPaused(true);
      },
      opts,
    );
    this.track.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        this.setPaused(true);
        this.step(event.key === "ArrowRight" ? 1 : -1);
      },
      opts,
    );
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(this.track);
    this.timer = setInterval(() => {
      const bounds = this.getBoundingClientRect();
      if (
        !this.paused &&
        !this.controls.hidden &&
        !document.hidden &&
        bounds.top < innerHeight &&
        bounds.bottom > 0 &&
        !this.matches(":hover") &&
        !this.track.matches(":focus-within")
      )
        this.step(1);
    }, 4500);
  }
  disconnectedCallback() {
    clearInterval(this.timer);
    this.resize.disconnect();
    this.listeners.abort();
  }
  setPaused(value) {
    this.paused = value;
    this.toggle.textContent = value ? "Play" : "Pause";
    this.toggle.setAttribute(
      "aria-label",
      value ? "Play automatic scrolling" : "Pause automatic scrolling",
    );
  }
  measure() {
    this.controls.hidden = this.track.scrollWidth <= this.track.clientWidth + 2;
    this.track.tabIndex = this.controls.hidden ? -1 : 0;
  }
  step(direction) {
    const first = this.track.firstElementChild;
    if (!first || this.controls.hidden) return;
    const stride =
      first.getBoundingClientRect().width +
      parseFloat(getComputedStyle(this.track).columnGap);
    const max = this.track.scrollWidth - this.track.clientWidth;
    let left =
      (Math.round(this.track.scrollLeft / stride) + direction) * stride;
    if (direction > 0 && this.track.scrollLeft >= max - 2) left = 0;
    if (direction < 0 && this.track.scrollLeft <= 2) left = max;
    this.track.scrollTo({
      left: Math.max(0, Math.min(max, left)),
      behavior: this.motion.matches ? "instant" : "smooth",
    });
  }
  setCards(pinHTML, cardsHTML, preview) {
    this.querySelector(".preview-note").hidden = !preview;
    if (this.pinHTML !== pinHTML) {
      this.pinHTML = pinHTML;
      this.pin.innerHTML = pinHTML;
    }
    if (this.cardsHTML !== cardsHTML) {
      const focused = this.track.contains(document.activeElement)
        ? document.activeElement.closest("a")?.hash
        : null;
      this.cardsHTML = cardsHTML;
      this.track.innerHTML = cardsHTML;
      if (focused)
        [...this.track.children]
          .find((a) => a.hash === focused)
          ?.focus({ preventScroll: true });
    }
    this.measure();
  }
}
customElements.define("home-market", HomeMarket);
