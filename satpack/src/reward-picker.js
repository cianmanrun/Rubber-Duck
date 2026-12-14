// The native select owns the form value and validation. Its visible control
// opens an in-page list below the field, including on mobile browsers.
export function rewardPicker(select) {
  const label = select.labels[0];
  const wrap = document.createElement("div");
  wrap.className = "reward-picker";
  const button = document.createElement("button");
  button.type = "button";
  button.id = select.id + "-picker";
  button.setAttribute("role", "combobox");
  button.setAttribute("aria-required", String(select.required));
  button.setAttribute("aria-expanded", "false");
  const list = document.createElement("ul");
  list.id = select.id + "-options";
  list.hidden = true;
  list.setAttribute("role", "listbox");
  button.setAttribute("aria-controls", list.id);
  label.id = select.id + "-label";
  label.htmlFor = button.id;
  button.setAttribute("aria-labelledby", label.id);
  list.setAttribute("aria-labelledby", label.id);
  select.after(wrap);
  wrap.append(button, list);
  select.hidden = true;
  let active = -1, prefix = "", lastTyped = 0;

  function sync() {
    button.textContent = select.selectedOptions[0]?.textContent || "";
    button.disabled = select.disabled;
    if (select.validity.valid) button.removeAttribute("aria-invalid");
    close();
  }
  function outside(event) {
    if (!wrap.contains(event.target)) close();
  }
  function close() {
    if (list.hidden) return;
    list.hidden = true;
    prefix = "";
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("hashchange", close);
  }
  function highlight(index) {
    list.children[active]?.removeAttribute("data-active");
    active = Math.max(0, Math.min(index, list.children.length - 1));
    const item = list.children[active];
    if (!item) return;
    item.setAttribute("data-active", "");
    button.setAttribute("aria-activedescendant", item.id);
    const top = item.offsetTop, bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }
  function open() {
    if (button.disabled || !list.hidden) return;
    list.replaceChildren(...Array.from(select.options, (option, index) => {
      const item = document.createElement("li");
      item.id = list.id + "-" + index;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(option.selected));
      item.textContent = option.text;
      return item;
    }));
    list.hidden = false;
    button.setAttribute("aria-expanded", "true");
    button.focus({ preventScroll: true });
    highlight(select.selectedIndex);
    if (list.getBoundingClientRect().top > window.innerHeight - 80)
      list.scrollIntoView({ block: "nearest", behavior: "instant" });
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("hashchange", close);
  }
  function choose(index) {
    close();
    if (index === select.selectedIndex) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  button.onclick = () => list.hidden ? open() : close();
  list.onmousedown = (event) => event.preventDefault();
  list.onclick = (event) => {
    const item = event.target.closest('[role="option"]');
    if (item) choose(Array.prototype.indexOf.call(list.children, item));
  };
  wrap.onfocusout = (event) => {
    if (!wrap.contains(event.relatedTarget)) close();
  };
  button.onkeydown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === "Tab") { close(); return; }
    if (key === "Escape" && !list.hidden) close();
    else if (key === "Enter" || key === " ") {
      if (list.hidden) open(); else choose(active);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      open();
      if (key === "Home") highlight(0);
      else if (key === "End") highlight(list.children.length - 1);
      else highlight(active + (key === "ArrowDown" ? 1 : -1));
    } else if (key.length === 1) {
      open();
      const now = Date.now();
      prefix = (now - lastTyped < 700 ? prefix : "") + key.toLowerCase();
      lastTyped = now;
      const match = Array.from(select.options).findIndex((o) => o.text.toLowerCase().startsWith(prefix));
      if (match >= 0) highlight(match);
    } else return;
    event.preventDefault();
  };
  select.addEventListener("change", sync);
  select.addEventListener("invalid", (event) => {
    event.preventDefault();
    button.setAttribute("aria-invalid", "true");
    if (select.form.querySelector(":invalid") === select) {
      button.focus();
      open();
    }
  });
  sync();
  return sync;
}
