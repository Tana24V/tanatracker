const THEME_KEY = "tanatracker-theme";
const PROFILE_KEY = "tanatracker-username";
const LEGACY_MIGRATION_KEY = "tanatracker-legacy-migrated";
const supabaseSettingsProvided = typeof SUPABASE_URL === "string"
  && typeof SUPABASE_ANON_KEY === "string"
  && !SUPABASE_URL.startsWith("ISI_")
  && !SUPABASE_ANON_KEY.startsWith("ISI_");
const supabaseConfigured = supabaseSettingsProvided && Boolean(window.supabase?.createClient);
const supabaseClient = supabaseConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let currentSupabaseUser = null;
const themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
let themeMode = "system";
let profileUsername = "";
try {
  const storedTheme = localStorage.getItem(THEME_KEY);
  if (["dark", "light", "system"].includes(storedTheme)) themeMode = storedTheme;
  else if (storedTheme === "auto") themeMode = "system";
  const storedUsername = localStorage.getItem(PROFILE_KEY);
  if (typeof storedUsername === "string") profileUsername = storedUsername.slice(0, 40);
} catch (e) {}
let themeTransitionTimer = null;
function syncThemeChart() {
  if (typeof performanceChartInstance !== "undefined" && performanceChartInstance) renderPerformance();
  else if (document.getElementById("panelPerformance").classList.contains("active")) renderPerformance();
}
function applyTheme(mode, persist = false, refreshChart = true) {
  if (mode === "auto") mode = "system";
  if (!["dark", "light", "system"].includes(mode)) mode = "system";
  themeMode = mode;
  const effectiveTheme = mode === "system" ? (themeMedia.matches ? "dark" : "light") : mode;
  const root = document.documentElement;
  const previousEffective = root.dataset.theme;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (previousEffective && previousEffective !== effectiveTheme && !reducedMotion) {
    root.classList.add("theme-transitioning");
    void root.offsetWidth;
    window.clearTimeout(themeTransitionTimer);
    themeTransitionTimer = window.setTimeout(() => root.classList.remove("theme-transitioning"), 320);
  }
  root.dataset.theme = effectiveTheme;
  root.dataset.themeMode = mode;
  document.body.dataset.theme = effectiveTheme;
  document.body.dataset.themeMode = mode;
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.setAttribute("content", effectiveTheme === "dark" ? "#0b0c0f" : "#f3f4f6");
  const labels = { light: "Terang", dark: "Gelap", system: "Otomatis" };
  const status = document.getElementById("themeStatusLabel");
  if (status) status.textContent = mode === "system" ? `Otomatis · ${labels[effectiveTheme]}` : labels[mode];
  const slider = document.getElementById("themeSlider");
  if (slider) {
    slider.setAttribute("aria-checked", String(effectiveTheme === "dark"));
    slider.setAttribute("aria-label", effectiveTheme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap");
  }
  const autoToggle = document.getElementById("themeAutoToggle");
  if (autoToggle) {
    const isAuto = mode === "system";
    autoToggle.setAttribute("aria-checked", String(isAuto));
    autoToggle.setAttribute("aria-pressed", String(isAuto));
  }
  if (persist) {
    try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
  }
  if (refreshChart) syncThemeChart();
}
applyTheme(themeMode, false, false);
const themeSlider = document.getElementById("themeSlider");
if (themeSlider) {
  themeSlider.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
  });
}
const themeAutoToggle = document.getElementById("themeAutoToggle");
if (themeAutoToggle) {
  themeAutoToggle.addEventListener("click", () => {
    if (themeMode === "system") applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light", true);
    else applyTheme("system", true);
  });
}
const handleSystemThemeChange = () => {
  if (themeMode === "system") applyTheme("system");
};
if (themeMedia.addEventListener) themeMedia.addEventListener("change", handleSystemThemeChange);
else themeMedia.addListener(handleSystemThemeChange);
if (window.isSecureContext && window.location.protocol !== "file:" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker tidak berhasil didaftarkan.", error);
    });
  }, { once: true });
}
const KEY = "tanatracker-tx";
let tx = [];
try {
  const parsed = JSON.parse(localStorage.getItem(KEY));
  tx = Array.isArray(parsed) ? parsed.map((item) => ({
    ...item,
    id: isUuid(item?.id) ? item.id : createUuid(),
    name: typeof item?.name === "string" ? item.name.toLocaleUpperCase("id-ID") : item?.name,
  })) : [];
} catch (e) {
  tx = [];
}
const legacyTransactions = tx.map((item) => ({ ...item }));
const legacyProfileUsername = profileUsername;
if (supabaseConfigured) {
  tx = [];
  profileUsername = "";
}
let mode = "buy";
let eMode = "buy";
let editingIndex = null;
let pendingDelete = null;
let txFilterType = "all";
let txSearchQuery = "";
let isDataLoading = false;
const COLORS = [
  "#1f2329", "#3a3f47", "#565d68", "#6b7280", "#858c97",
  "#9aa1ab", "#4b515b", "#737a85", "#2f343c", "#a7adb6",
];
const SUPPORTED_CATEGORIES = ["Saham", "Emas", "Crypto", "Reksadana", "Obligasi"];
const CATEGORY_COLORS = {
  saham: "#1f2329",
  emas: "#6b7280",
  crypto: "#3a3f47",
  reksadana: "#9aa1ab",
  obligasi: "#565d68",
};
function normalizeCategory(value) {
  const raw = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const matched = SUPPORTED_CATEGORIES.find((category) => category.toLowerCase() === raw.toLowerCase());
  return matched || raw;
}
function categoryColor(category) {
  const key = String(category || "").trim().toLowerCase();
  if (CATEGORY_COLORS[key]) return CATEGORY_COLORS[key];
  let hash = 0;
  for (let index = 0; index < key.length; index++) hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  return COLORS[hash % COLORS.length];
}
const MONTH_ABBR = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
const MONTH_FULL = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
const categoryPickers = new Map();
function setupCategoryPicker(wrapper) {
  const select = wrapper.querySelector("select");
  const trigger = wrapper.querySelector(".category-trigger");
  const menu = wrapper.querySelector('[role="listbox"]');
  const label = wrapper.querySelector("[data-category-label]");
  if (!select || !trigger || !menu || !label) return null;
  const optionId = `${select.id}-option-`;
  let closeTimer = null;
  let focusedIndex = 0;
  function options() {
    return Array.from(menu.querySelectorAll('[role="option"]'));
  }
  function syncFromSelect() {
    const selected = select.options[select.selectedIndex];
    const selectedText = selected?.textContent || "Pilih kategori";
    label.textContent = selectedText;
    trigger.setAttribute("aria-label", `Kategori: ${selectedText}`);
    options().forEach((option) => {
      const isSelected = option.dataset.value === select.value;
      option.setAttribute("aria-selected", String(isSelected));
      option.classList.toggle("is-selected", isSelected);
    });
  }
  function rebuildOptions() {
    menu.replaceChildren();
    Array.from(select.options).forEach((sourceOption, index) => {
      if (sourceOption.disabled || !sourceOption.value) return;
      const option = document.createElement("div");
      option.id = `${optionId}${index}`;
      option.className = "category-option";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(sourceOption.value === select.value));
      option.dataset.value = sourceOption.value;
      option.textContent = sourceOption.textContent;
      option.tabIndex = -1;
      option.addEventListener("click", () => chooseOption(option));
      option.addEventListener("pointermove", () => focusOption(options().indexOf(option), false));
      menu.appendChild(option);
    });
    syncFromSelect();
  }
  function focusOption(index) {
    const items = options();
    if (!items.length) return;
    focusedIndex = Math.max(0, Math.min(index, items.length - 1));
    items.forEach((item, itemIndex) => item.classList.toggle("is-focused", itemIndex === focusedIndex));
    trigger.setAttribute("aria-activedescendant", items[focusedIndex].id);
    items[focusedIndex].scrollIntoView({ block: "nearest" });
  }
  function close(restoreFocus = false) {
    if (menu.hidden) return;
    wrapper.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
    menu.classList.add("is-closing");
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      if (trigger.getAttribute("aria-expanded") === "false") {
        menu.hidden = true;
        menu.classList.remove("is-closing");
      }
    }, 180);
    trigger.removeAttribute("aria-activedescendant");
    if (restoreFocus) trigger.focus();
  }
  function open() {
    window.clearTimeout(closeTimer);
    rebuildOptions();
    if (!options().length) return;
    menu.hidden = false;
    menu.classList.remove("is-closing");
    wrapper.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    const selectedIndex = options().findIndex((option) => option.dataset.value === select.value);
    trigger.focus({ preventScroll: true });
    focusOption(selectedIndex >= 0 ? selectedIndex : 0);
  }
  function chooseOption(option) {
    select.value = option.dataset.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    syncFromSelect();
    close(true);
  }
  trigger.addEventListener("click", () => {
    if (trigger.getAttribute("aria-expanded") === "true") close();
    else open();
  });
  trigger.addEventListener("keydown", (event) => {
    const isOpen = trigger.getAttribute("aria-expanded") === "true";
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) open();
      else focusOption(focusedIndex + (event.key === "ArrowDown" ? 1 : -1));
    } else if (!isOpen) return;
    else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(options().length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      chooseOption(options()[focusedIndex]);
    } else if (event.key === "Tab") {
      close();
    }
  });
  select.addEventListener("change", syncFromSelect);
  select.form?.addEventListener("reset", () => queueMicrotask(syncFromSelect));
  document.addEventListener("pointerdown", (event) => {
    if (!wrapper.contains(event.target)) close();
  });
  select.classList.add("category-native");
  select.removeAttribute("required");
  select.setAttribute("aria-hidden", "true");
  select.tabIndex = -1;
  trigger.setAttribute("aria-controls", menu.id || `${select.id}-listbox`);
  if (!menu.id) menu.id = `${select.id}-listbox`;
  syncFromSelect();
  return { refresh: syncFromSelect, rebuild: rebuildOptions, close };
}
function fmt(n) {
  const num = Number.isFinite(n) ? n : 0;
  const s = num < 0 ? "-" : "";
  return s + "Rp " + Math.round(Math.abs(num)).toLocaleString("id-ID");
}
function showToast(message, kind = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${kind}`;
  toast.setAttribute("role", kind === "error" ? "alert" : "status");
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  window.setTimeout(() => {
    toast.classList.remove("show");
    window.setTimeout(() => toast.remove(), 220);
  }, 3200);
}
function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}
const morphButtonMeta = new WeakMap();
function initMorphButton(button) {
  if (!button || morphButtonMeta.has(button)) return;
  morphButtonMeta.set(button, { html: button.innerHTML });
  button.classList.add("morph-button");
}
function setMorphButtonState(button, state = "idle", loadingLabel = "Memproses...") {
  if (!button) return;
  initMorphButton(button);
  const meta = morphButtonMeta.get(button);
  button.classList.remove("is-morph-loading", "is-morph-success", "is-morph-error", "is-morph-shake", "is-loading", "is-success", "is-error");
  button.removeAttribute("aria-busy");
  if (state === "idle") {
    button.disabled = false;
    button.innerHTML = meta.html;
    return;
  }
  button.disabled = true;
  if (state === "loading") {
    button.setAttribute("aria-busy", "true");
    button.classList.add("is-morph-loading", "is-loading");
    button.innerHTML = `<span class="morph-spinner btn-spinner" aria-hidden="true"></span><span class="sr-only">${escapeHtml(loadingLabel)}</span>`;
  } else if (state === "success") {
    button.classList.add("is-morph-success", "is-success");
    button.innerHTML = '<svg class="morph-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.3 4.3L19 7"/></svg><span class="sr-only">Berhasil</span>';
  } else if (state === "error") {
    button.classList.add("is-morph-error", "is-morph-shake", "is-error");
    button.innerHTML = '<svg class="morph-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg><span class="sr-only">Gagal</span>';
  }
}
const rollingNumberStates = new WeakMap();
function animateFormattedNumber(element, targetValue, formatter) {
  if (!element) return;
  const target = Number(targetValue) || 0;
  const previous = rollingNumberStates.get(element);
  if (previous?.target === target) return;
  const textNumber = Number((element.textContent.match(/-?\d[\d.]*/)?.[0] || "0").replace(/\./g, "")) || 0;
  const start = previous ? previous.current : textNumber;
  const state = { target, current: start, frame: 0 };
  if (previous?.frame) cancelAnimationFrame(previous.frame);
  rollingNumberStates.set(element, state);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || Math.abs(target - start) < 0.5) {
    state.current = target;
    element.textContent = formatter(target);
    return;
  }
  const duration = 440;
  const startedAt = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    state.current = start + (target - start) * eased;
    element.textContent = formatter(state.current);
    if (progress < 1) state.frame = requestAnimationFrame(step);
    else {
      state.frame = 0;
      state.current = target;
      element.textContent = formatter(target);
    }
  };
  state.frame = requestAnimationFrame(step);
}
function animateCurrency(id, value) {
  animateFormattedNumber(document.getElementById(id), value, fmt);
}
function animateMonthCount(id, value) {
  animateFormattedNumber(document.getElementById(id), value, (count) => `${Math.round(count)} Bulan`);
}
const overlayExitStates = new WeakMap();
function cancelOverlayExit(overlay) {
  const state = overlayExitStates.get(overlay);
  if (!state) return;
  clearTimeout(state.timer);
  overlayExitStates.delete(overlay);
  state.resolve();
}
function closeOverlayAnimated(overlay) {
  if (!overlay) return Promise.resolve();
  const existing = overlayExitStates.get(overlay);
  if (existing) return existing.promise;
  if (!overlay.classList.contains("show")) return Promise.resolve();
  overlay.classList.add("is-leaving");
  overlay.setAttribute("aria-hidden", "true");
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 190;
  let resolveExit;
  const promise = new Promise((resolve) => { resolveExit = resolve; });
  const state = { promise, resolve: resolveExit, timer: 0 };
  state.timer = window.setTimeout(() => {
    if (overlay.classList.contains("is-leaving")) {
      overlay.classList.remove("show", "is-leaving", "has-shared-transition");
    }
    overlayExitStates.delete(overlay);
    resolveExit();
  }, duration);
  overlayExitStates.set(overlay, state);
  return promise;
}
function motionDelay(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : milliseconds));
}
function runSharedTransition(source, target, update) {
  const startTransition = document.startViewTransition;
  if (!source || !target || typeof startTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return false;
  }
  const name = "tanatracker-shared-surface";
  const cleanNames = () => {
    source.style.viewTransitionName = "";
    target.style.viewTransitionName = "";
  };
  try {
    source.style.viewTransitionName = name;
    void getComputedStyle(source).viewTransitionName;
    const transition = startTransition.call(document, () => {
      source.style.viewTransitionName = "none";
      target.style.viewTransitionName = name;
      update();
    });
    transition.finished.then(cleanNames, cleanNames);
    return true;
  } catch (error) {
    cleanNames();
    update();
    return false;
  }
}
const CATEGORY_TRANSITION_KEYS = ["dot", "name", "value"];
const CATEGORY_TRANSITION_NAMES = {
  dot: "tanatracker-cat-dot",
  name: "tanatracker-cat-name",
  value: "tanatracker-cat-value",
};
let activeCategoryTransitionCleanup = null;
function clearCategoryTransitionNames(elements) {
  CATEGORY_TRANSITION_KEYS.forEach((key) => {
    const element = elements?.[key];
    if (element && element.style.viewTransitionName === CATEGORY_TRANSITION_NAMES[key]) {
      element.style.viewTransitionName = "";
    }
  });
}
function applyCategoryTransitionNames(elements) {
  CATEGORY_TRANSITION_KEYS.forEach((key) => {
    const element = elements?.[key];
    if (element) element.style.viewTransitionName = CATEGORY_TRANSITION_NAMES[key];
  });
}
function runCategoryFlipFallback(fromEls, updateAndGetTo) {
  const root = document.documentElement;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fromRects = {};
  CATEGORY_TRANSITION_KEYS.forEach((key) => {
    const element = fromEls?.[key];
    if (element?.isConnected) fromRects[key] = element.getBoundingClientRect();
  });
  clearCategoryTransitionNames(fromEls);
  root.classList.add("is-category-transitioning");
  const toEls = updateAndGetTo() || {};
  clearCategoryTransitionNames(toEls);
  if (reduced) {
    root.classList.remove("is-category-transitioning");
    return toEls;
  }
  CATEGORY_TRANSITION_KEYS.forEach((key) => {
    const fromRect = fromRects[key];
    const target = toEls[key];
    if (!fromRect || !target || typeof target.animate !== "function") return;
    const toRect = target.getBoundingClientRect();
    if (!fromRect.width || !fromRect.height || !toRect.width || !toRect.height) return;
    const deltaX = fromRect.left - toRect.left;
    const deltaY = fromRect.top - toRect.top;
    const scaleX = fromRect.width / toRect.width;
    const scaleY = fromRect.height / toRect.height;
    const animation = target.animate([
      { transformOrigin: "top left", transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})`, opacity: 0.75 },
      { transformOrigin: "top left", transform: "translate(0, 0) scale(1, 1)", opacity: 1 },
    ], { duration: 360, easing: "cubic-bezier(.22,1,.36,1)", fill: "both" });
    animation.finished.then(() => animation.cancel(), () => animation.cancel());
  });
  window.setTimeout(() => root.classList.remove("is-category-transitioning"), 420);
  return toEls;
}
function runCategorySharedTransition(fromEls, updateAndGetTo) {
  const startTransition = document.startViewTransition;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof startTransition !== "function") {
    runCategoryFlipFallback(fromEls, updateAndGetTo);
    return false;
  }
  const root = document.documentElement;
  if (activeCategoryTransitionCleanup) activeCategoryTransitionCleanup();
  if (document.activeViewTransition?.skipTransition) {
    try { document.activeViewTransition.skipTransition(); } catch (error) {}
  }
  let didUpdate = false;
  let toEls = {};
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (activeCategoryTransitionCleanup === cleanup) activeCategoryTransitionCleanup = null;
    root.classList.remove("is-category-transitioning");
    clearCategoryTransitionNames(fromEls);
    clearCategoryTransitionNames(toEls);
  };
  root.classList.add("is-category-transitioning");
  applyCategoryTransitionNames(fromEls);
  try {
    const transition = startTransition.call(document, () => {
      clearCategoryTransitionNames(fromEls);
      toEls = updateAndGetTo() || {};
      didUpdate = true;
      applyCategoryTransitionNames(toEls);
    });
    activeCategoryTransitionCleanup = cleanup;
    transition.finished.then(cleanup, cleanup);
    return true;
  } catch (error) {
    cleanup();
    if (!didUpdate) runCategoryFlipFallback(fromEls, updateAndGetTo);
    return false;
  }
}
function openOverlayAnimated(overlay, trigger = null) {
  cancelOverlayExit(overlay);
  overlay.classList.remove("is-leaving");
  overlay.setAttribute("aria-hidden", "false");
  const sheet = overlay.querySelector(".sheet");
  const update = () => overlay.classList.add("show");
  if (!sheet || !trigger) {
    update();
    return;
  }
  overlay.classList.add("has-shared-transition");
  const shared = runSharedTransition(trigger, sheet, update);
  if (shared) window.setTimeout(() => overlay.classList.remove("has-shared-transition"), 430);
  else overlay.classList.remove("has-shared-transition");
}
function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function createUuid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function scopedStorageKey(base, userId = currentSupabaseUser?.id) {
  return userId ? `${base}:${userId}` : base;
}
function setCloudStatus(message = "", kind = "") {
  const status = document.getElementById("cloudSyncStatus");
  if (!status) return;
  status.textContent = message;
  if (kind) status.dataset.kind = kind;
  else delete status.dataset.kind;
}
function transactionToRow(item) {
  return {
    id: isUuid(item.id) ? item.id : createUuid(),
    user_id: currentSupabaseUser.id,
    cat: String(item.cat || "").trim(),
    name: String(item.name || "").trim().toLocaleUpperCase("id-ID"),
    type: item.type,
    date: item.date || todayStr(),
    amount: Number(item.amount),
  };
}
function transactionFromRow(row) {
  return { id: row.id, cat: row.cat, name: row.name, type: row.type, date: row.date, amount: Number(row.amount) };
}
async function persistTransactionsToCloud(throwOnError = false) {
  if (!supabaseClient || !currentSupabaseUser) return;
  const rows = tx.map(transactionToRow);
  tx = rows.map(transactionFromRow);
  try {
    if (rows.length) {
      const { error } = await supabaseClient.from("transactions").upsert(rows, { onConflict: "id" });
      if (error) throw error;
    }
    setCloudStatus("Transaksi tersinkron ke akun ini.", "success");
  } catch (error) {
    setCloudStatus(`Sinkronisasi transaksi gagal: ${error.message || "periksa koneksi dan policy RLS"}`, "error");
    if (throwOnError) throw error;
  }
}
async function deleteTransactionFromCloud(id) {
  if (!supabaseClient || !currentSupabaseUser || !isUuid(id)) return;
  try {
    const { error } = await supabaseClient.from("transactions").delete().eq("id", id).eq("user_id", currentSupabaseUser.id);
    if (error) setCloudStatus(`Penghapusan cloud gagal: ${error.message}`, "error");
  } catch (error) { setCloudStatus(`Penghapusan cloud gagal: ${error.message}`, "error"); }
}
async function replaceCloudTransactions() {
  if (!supabaseClient || !currentSupabaseUser) return;
  const { data: existingRows, error: selectError } = await supabaseClient.from("transactions").select("id").eq("user_id", currentSupabaseUser.id);
  if (selectError) throw selectError;
  const rows = tx.map(transactionToRow);
  if (rows.length) {
    const { error } = await supabaseClient.from("transactions").upsert(rows, { onConflict: "id" });
    if (error) throw error;
  }
  const retainedIds = new Set(rows.map((row) => row.id));
  const staleIds = (existingRows || []).map((row) => row.id).filter((id) => !retainedIds.has(id));
  if (staleIds.length) {
    const { error } = await supabaseClient.from("transactions").delete().in("id", staleIds).eq("user_id", currentSupabaseUser.id);
    if (error) throw error;
  }
  tx = rows.map(transactionFromRow);
  setCloudStatus("Data akun berhasil diperbarui di Supabase.", "success");
}
function persistTransactionsLocally() {
  tx = tx.map((item) => ({
    ...item,
    id: isUuid(item.id) ? item.id : createUuid(),
    name: typeof item.name === "string" ? item.name.toLocaleUpperCase("id-ID") : item.name,
  }));
  localStorage.setItem(scopedStorageKey(KEY), JSON.stringify(tx));
}
function save() {
  try {
    persistTransactionsLocally();
  } catch (e) {}
  void persistTransactionsToCloud();
}
async function saveNewTransaction(item) {
  tx.push(item);
  try {
    persistTransactionsLocally();
    if (supabaseClient && currentSupabaseUser) await persistTransactionsToCloud(true);
  } catch (error) {
    tx = tx.filter((entry) => entry.id !== item.id);
    try {
      persistTransactionsLocally();
    } catch (e) {}
    throw error;
  }
}
function normalizeAssetNameInput(input) {
  input.addEventListener("input", (event) => {
    if (event.isComposing) return;
    const value = input.value;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const upper = value.toLocaleUpperCase("id-ID");
    if (upper === value) return;
    input.value = upper;
    if (start !== null && end !== null) {
      input.setSelectionRange(
        value.slice(0, start).toLocaleUpperCase("id-ID").length,
        value.slice(0, end).toLocaleUpperCase("id-ID").length,
      );
    }
  });
  input.addEventListener("compositionend", () => {
    const upper = input.value.toLocaleUpperCase("id-ID");
    if (upper !== input.value) input.value = upper;
  });
}
normalizeAssetNameInput(document.getElementById("name"));
normalizeAssetNameInput(document.getElementById("eName"));
function updateProfileIdentity() {
  const displayName = profileUsername.trim() || "Investor";
  const initial = Array.from(displayName)[0]?.toLocaleUpperCase("id-ID") || "I";
  const greetingEl = document.getElementById("greetingText");
  if (greetingEl) greetingEl.textContent = `Hai, ${displayName}`;
  const profileNameEl = document.getElementById("profileDisplayName");
  if (profileNameEl) profileNameEl.textContent = displayName;
  const profileAvatarEl = document.getElementById("profileAvatar");
  if (profileAvatarEl) profileAvatarEl.textContent = initial;
  const headerAvatarEl = document.getElementById("headerAvatar");
  if (headerAvatarEl) headerAvatarEl.textContent = initial;
}
function updateProfileSummary(streak, held) {
  const categories = new Set(held.map((item) => String(item.cat || "").toLowerCase()));
  document.getElementById("profileTxTotal").textContent = String(tx.length);
  document.getElementById("profileStreakTotal").textContent = `${streak} bulan`;
  document.getElementById("profileCategoryTotal").textContent = String(categories.size);
}
function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function validateTxInput(cat, name, amount) {
  if (!cat || !name) {
    return "Kategori dan nama aset wajib diisi.";
  }
  if (String(cat).length > 80 || String(name).length > 120) {
    return "Kategori atau nama aset terlalu panjang.";
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Nominal transaksi harus berupa angka lebih dari 0.";
  }
  return null;
}
function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return MONTH_ABBR[m] + " " + String(y).slice(2);
}

let reportYear = new Date().getFullYear();
function buildReport() {
  document.getElementById("reportYear").textContent = reportYear;
  document.getElementById("reportTitle").textContent = `Ringkasan transaksi investasi · ${reportYear}`;
  const monthData = Array.from({ length: 12 }, () => ({ buyCount: 0, buyTotal: 0, sellCount: 0, sellTotal: 0 }));
  tx.forEach((t) => {
    if (!t.date) return;
    const [y, m] = t.date.split("-").map(Number);
    if (y !== reportYear || m < 1 || m > 12) return;
    const d = monthData[m - 1];
    if (t.type === "buy") { d.buyCount++; d.buyTotal += Number(t.amount) || 0; }
    else { d.sellCount++; d.sellTotal += Number(t.amount) || 0; }
  });
  const totals = monthData.reduce((a, d) => ({ buyCount: a.buyCount + d.buyCount, buyTotal: a.buyTotal + d.buyTotal, sellCount: a.sellCount + d.sellCount, sellTotal: a.sellTotal + d.sellTotal }), { buyCount: 0, buyTotal: 0, sellCount: 0, sellTotal: 0 });
  const rows = monthData.map((d, i) => `<tr class="report-row" data-month="${i}"><td>${MONTH_FULL[i + 1]}</td><td>${d.buyCount}x</td><td>${fmt(d.buyTotal)}</td><td>${d.sellCount}x</td><td>${fmt(d.sellTotal)}</td></tr>`).join("");
  const mobileHead = document.getElementById("reportMobileHead");
  if (mobileHead) {
    mobileHead.innerHTML = `<div class="report-mobile-month report-mobile-card" role="columnheader">Bulan</div><div class="report-mobile-buy report-mobile-card" role="columnheader">Beli</div><div class="report-mobile-sell report-mobile-card" role="columnheader">Jual</div>`;
  } else {
    console.error("Elemen #reportMobileHead tidak ditemukan; header kartu laporan mobile tidak dapat dirender.");
  }
  document.getElementById("reportTable").innerHTML = `<colgroup><col class="report-col-month"><col class="report-col-buy-count"><col class="report-col-buy-total"><col class="report-col-sell-count"><col class="report-col-sell-total"></colgroup><thead><tr><th rowspan="2">Bulan</th><th colspan="2">Beli</th><th colspan="2">Jual</th></tr><tr><th>Jumlah</th><th>Total</th><th>Jumlah</th><th>Total</th></tr></thead><tbody>${rows}<tr class="report-total"><td>Total ${reportYear}</td><td>${totals.buyCount}x</td><td>${fmt(totals.buyTotal)}</td><td>${totals.sellCount}x</td><td>${fmt(totals.sellTotal)}</td></tr></tbody>`;
  document.querySelectorAll(".report-row").forEach((row) => row.addEventListener("click", () => openMonthDetail(parseInt(row.dataset.month, 10), reportYear)));
  buildPrintDetail(monthData, totals);
}
function buildPrintDetail(monthData, totals) {
  const container = document.getElementById("printReportDetail");
  if (!container) return;
  const activeMonths = monthData.filter((d) => d.buyCount + d.sellCount > 0).length;
  const monthlyBlocks = [];
  for (let m = 0; m < 12; m++) {
    const key = `${reportYear}-${String(m + 1).padStart(2, "0")}`;
    const items = tx.filter((t) => t.date && t.date.slice(0, 7) === key);
    const buys = items.filter((t) => t.type === "buy");
    const sells = items.filter((t) => t.type === "sell");
    const buyTotal = buys.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const sellTotal = sells.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const rowsHtml = items.map((t) => `<tr><td>${escapeHtml(t.date)}</td><td><span class="tag ${t.type === "buy" ? "tag-buy" : "tag-sell"}">${t.type === "buy" ? "BELI" : "JUAL"}</span></td><td>${escapeHtml(t.name)}</td><td><span class="report-cat" style="--category-color:${categoryColor(t.cat)}"><i class="category-dot" aria-hidden="true"></i>${escapeHtml(t.cat)}</span></td><td class="num">${fmt(t.amount)}</td></tr>`).join("");
    monthlyBlocks.push(`<div class="print-month-block"><div class="print-month-title">${MONTH_FULL[m + 1]} ${reportYear}</div><div class="print-month-totals"><span>Beli: ${buys.length} transaksi · ${fmt(buyTotal)}</span><span>Jual: ${sells.length} transaksi · ${fmt(sellTotal)}</span></div>${items.length ? `<table class="print-detail-table"><thead><tr><th>Tanggal</th><th>Tipe</th><th>Aset</th><th>Kategori</th><th class="num">Nominal</th></tr></thead><tbody>${rowsHtml}</tbody></table>` : `<p class="print-empty">Tidak ada transaksi.</p>`}</div>`);
  }
  container.innerHTML = `<div class="print-summary"><div><strong>Total Beli:</strong> ${fmt(totals.buyTotal)} (${totals.buyCount} transaksi)</div><div><strong>Total Jual:</strong> ${fmt(totals.sellTotal)} (${totals.sellCount} transaksi)</div><div><strong>Bulan Aktif:</strong> ${activeMonths} bulan</div><div><strong>Dicetak:</strong> ${todayStr()}</div></div><h3>Rincian Januari–Desember ${reportYear}</h3>${monthlyBlocks.join("")}`;
}
function exportAnnualPdf() {
  buildReport();
  const prevTitle = document.title;
  document.title = `Laporan-Tahunan-TanaTracker-${reportYear}`;
  const restore = () => {
    document.title = prevTitle;
  };
  window.addEventListener("afterprint", restore, { once: true });
  window.print();
}
document.getElementById("yearPrev").addEventListener("click", () => {
  reportYear--;
  buildReport();
});
document.getElementById("yearNext").addEventListener("click", () => {
  reportYear++;
  buildReport();
});
document
  .getElementById("exportPdfBtn")
  .addEventListener("click", exportAnnualPdf);
document.getElementById("reportSummaryTab").addEventListener("click", () => {
  document.getElementById("reportSummaryTab").classList.add("active");
  document.getElementById("reportMonthlyTab").classList.remove("active");
  document.getElementById("reportSummaryView").hidden = false;
  document.getElementById("reportMonthlyView").hidden = true;
});
document.getElementById("reportMonthlyTab").addEventListener("click", () => {
  document.getElementById("reportMonthlyTab").classList.add("active");
  document.getElementById("reportSummaryTab").classList.remove("active");
  document.getElementById("reportSummaryView").hidden = true;
  document.getElementById("reportMonthlyView").hidden = false;
  buildReport();
});

function openMonthDetail(monthIdx, year) {
  if (!beginPanelTransition()) return;
  const key = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  const matches = tx
    .map((t, i) => i)
    .filter((i) => tx[i].date && tx[i].date.slice(0, 7) === key);
  document.getElementById("mdTitle").textContent =
    `${MONTH_FULL[monthIdx + 1]} ${year}`;
  document.getElementById("mdSub").textContent = matches.length + " transaksi";
  const mdList = document.getElementById("mdList");
  if (!matches.length) {
    mdList.innerHTML =
      '<div class="empty">Nggak ada transaksi di bulan ini.</div>';
  } else {
    mdList.innerHTML = matches
      .slice()
      .reverse()
      .map((i) => {
        const t = tx[i];
        const tagClass = t.type === "buy" ? "tag-buy" : "tag-sell";
        const tagText = t.type === "buy" ? "BELI" : "JUAL";
        return `<div class="tx-row month-detail-row">
        <span class="tag ${tagClass}">${tagText}</span>
        <span class="month-detail-amount">${fmt(t.amount)}</span>
        <span class="month-detail-name">${escapeHtml(t.name)} (<span class="month-detail-cat" style="--category-color:${categoryColor(t.cat)}"><i class="category-dot" aria-hidden="true"></i>${escapeHtml(t.cat)}</span>)</span>
        <time class="txdate month-detail-date">${escapeHtml(t.date || "-")}</time>
      </div>`;
      })
      .join("");
  }
  document
    .querySelectorAll(".panel")
    .forEach((p) => p.classList.remove("active"));
  document.getElementById("panelMonthDetail").classList.add("active");
  markPanelEntering(document.getElementById("panelMonthDetail"));
  setActiveNav(3);
  document.querySelector(".bottom-nav").style.display = "none";
}
document
  .getElementById("backFromMonth")
  .addEventListener("click", () => showTab("report", true));

function compute() {
  const holdings = {};
  tx.forEach((t) => {
    const key = t.cat.toLowerCase() + "|" + t.name.toLowerCase();
    if (!holdings[key])
      holdings[key] = { cat: t.cat, name: t.name, netCost: 0, buyCount: 0 };
    const h = holdings[key];
    if (t.type === "buy") {
      h.netCost += Number(t.amount) || 0;
      h.buyCount++;
    } else {
      h.netCost -= Number(t.amount) || 0;
    }
  });
  return Object.values(holdings);
}

function computeStreakInfo(refDateStr = todayStr()) {
  const buyMonths = new Set();
  tx.forEach((t) => {
    if (t.type === "buy" && t.date) {
      const ym = t.date.slice(0, 7);
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) buyMonths.add(ym);
    }
  });
  if (!buyMonths.size) return { streak: 0, months: [], hasAnyBuy: false, isGrace: false };
  const currentYm = refDateStr.slice(0, 7);
  const shiftMonth = (year, month, delta) => {
    const total = year * 12 + (month - 1) + delta;
    return { year: Math.floor(total / 12), month: (total % 12) + 1 };
  };
  let [y, m] = currentYm.split("-").map(Number);
  let isGrace = false;
  if (!buyMonths.has(currentYm)) {
    const previous = shiftMonth(y, m, -1);
    const previousYm = `${previous.year}-${String(previous.month).padStart(2, "0")}`;
    if (!buyMonths.has(previousYm)) {
      return { streak: 0, months: [], hasAnyBuy: true, isGrace: false };
    }
    y = previous.year;
    m = previous.month;
    isGrace = true;
  }
  const months = [];
  while (true) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (buyMonths.has(key)) {
      months.unshift(key);
      const previous = shiftMonth(y, m, -1);
      y = previous.year;
      m = previous.month;
    } else break;
  }
  return { streak: months.length, months, hasAnyBuy: true, isGrace };
}
function setStreakFlameState(streak) {
  const isLit = streak > 0;
  const headerFlame = document.getElementById("flameIcon");
  if (headerFlame) headerFlame.classList.toggle("lit", isLit);
  const sheetFlame = document.querySelector(".streak-sheet-flame");
  if (sheetFlame) sheetFlame.classList.toggle("lit", isLit);
}
let streakCalendarYear = new Date().getFullYear();
function getLongestMonthlyStreak() {
  const activeMonthOrdinals = new Set();
  tx.forEach((item) => {
    if (item.type !== "buy" || !/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(item.date || "")) return;
    const [year, month] = item.date.split("-").map(Number);
    activeMonthOrdinals.add(year * 12 + month - 1);
  });
  const ordinals = [...activeMonthOrdinals].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let previous = null;
  ordinals.forEach((ordinal) => {
    run = previous !== null && ordinal === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = ordinal;
  });
  return longest;
}
function renderStreakSheet() {
  const streakInfo = computeStreakInfo();
  const currentStreak = streakInfo.streak;
  setStreakFlameState(currentStreak);
  document.getElementById("streakSheetCurrent").textContent = String(currentStreak);
  document.getElementById("longestStreakValue").textContent = String(getLongestMonthlyStreak());
  document.getElementById("streakCalendarYear").textContent = String(streakCalendarYear);
  const counts = Array.from({ length: 12 }, () => 0);
  tx.forEach((item) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(item.date || "")) return;
    const [year, month] = item.date.split("-").map(Number);
    if (year === streakCalendarYear) counts[month - 1]++;
  });
  const activeCount = counts.filter((count) => count > 0).length;
  document.getElementById("streakMonthGrid").innerHTML = MONTH_ABBR.slice(1).map((month, index) => {
    const isActive = counts[index] > 0;
    const flameGradientId = `streakFlameMonth${index}`;
    const icon = isActive
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${flameGradientId}" x1="12" y1="2.5" x2="12" y2="21.5" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#facc15"/><stop offset="0.55" stop-color="#f97316"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs><path fill="url(#${flameGradientId})" d="M12.2 2.5c.5 3.4-2.8 4.8-2.4 7.6.2 1.2 1.1 1.8 2 1.9-.2-1.7 1.2-3.2 2.3-4.1 2.7 2.3 4.5 5.2 3.9 8.2-.6 3.1-3.2 5.4-6.3 5.4-3.8 0-6.7-2.7-6.7-6.4 0-3 1.7-5.6 4-7.6-.2 2.2.2 3.2 1 3.7C9.7 8 12.2 6.4 12.2 2.5Z"/></svg>`
      : '<span class="streak-month-empty" aria-hidden="true"></span>';
    return `<div class="streak-month${isActive ? " is-active" : ""}" role="listitem" aria-label="${month} ${streakCalendarYear}, ${counts[index]} transaksi"><span class="streak-month-name">${month}</span><span class="streak-month-icon">${icon}</span><small>${counts[index] ? `${counts[index]} transaksi` : "Belum ada"}</small></div>`;
  }).join("");
  const banner = document.getElementById("streakStatusBanner");
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthName = MONTH_ABBR[now.getMonth() + 1];
  const showGraceBanner = streakInfo.isGrace && currentStreak > 0 && streakCalendarYear === currentYear;
  banner.classList.toggle("is-perfect", activeCount === 12);
  banner.textContent = activeCount === 12
    ? `Perfect streak! Semua 12 bulan pada ${streakCalendarYear} tercatat.`
    : showGraceBanner
      ? `Streak ${currentStreak} bulan masih aktif hingga akhir ${currentMonthName} ${currentYear}. Catat transaksi untuk melanjutkan.`
      : activeCount === 0
        ? `Belum ada transaksi pada ${streakCalendarYear}. Catat transaksi untuk memulai.`
        : `${activeCount} bulan aktif · ${12 - activeCount} bulan lagi menuju perfect streak.`;
  document.getElementById("streakYearNext").disabled = streakCalendarYear >= currentYear;
}
function openStreakSheet() {
  renderStreakSheet();
  const overlay = document.getElementById("streakOverlay");
  openOverlayAnimated(overlay, document.getElementById("streakOpenBtn"));
  document.getElementById("streakOpenBtn").setAttribute("aria-expanded", "true");
  document.getElementById("closeStreakSheet").focus();
}
function closeStreakSheet(restoreFocus = false) {
  const exit = closeOverlayAnimated(document.getElementById("streakOverlay"));
  document.getElementById("streakOpenBtn").setAttribute("aria-expanded", "false");
  if (restoreFocus) exit.then(() => document.getElementById("streakOpenBtn").focus());
}

function renderCategoryList(held, total) {
  const list = document.getElementById("list");
  const groupsByName = new Map();
  held.filter((h) => h.netCost > 0).forEach((h) => {
    const key = h.cat.toLowerCase();
    const group = groupsByName.get(key) || { cat: h.cat, total: 0, assets: [] };
    group.total += h.netCost;
    group.assets.push(h);
    groupsByName.set(key, group);
  });
  const groups = [...groupsByName.values()].sort((a, b) => b.total - a.total);
  document.getElementById("categoryCount").textContent = `${groups.length} kategori`;
  list.innerHTML = groups.length ? groups.map((group) => {
    const percent = total ? group.total / total * 100 : 0;
    const color = categoryColor(group.cat);
    const key = String(group.cat || "").trim().toLowerCase();
    return `<button type="button" class="composition-card cat-row" data-category-key="${escapeHtml(key)}" style="--category-color:${color}"><span class="composition-top"><span class="composition-name"><i class="category-dot" aria-hidden="true"></i><span class="category-name-text">${escapeHtml(group.cat)}</span></span><span class="composition-percent">${percent.toFixed(0)}%</span></span><strong>${fmt(group.total)}</strong><span class="composition-progress" aria-hidden="true"><i style="width:${percent}%"></i></span></button>`;
  }).join("") : '<div class="empty composition-empty">Belum ada kategori aktif. Catat transaksi pertama untuk melihat komposisi portofolio.</div>';
  list.querySelectorAll(".cat-row").forEach((row, index) => row.addEventListener("click", () => openCategoryDetail(groups[index], total, row)));
}
let categoryDetailOrigin = "portfolio";
let categoryDetailKey = "";
function getCategoryCardElements(card) {
  if (!card) return {};
  const value = card.classList.contains("performance-asset")
    ? card.querySelector(".performance-asset-total")
    : card.querySelector(":scope > strong");
  return {
    dot: card.querySelector(".category-dot"),
    name: card.querySelector(".category-name-text"),
    value,
  };
}
function getCategoryDetailElements() {
  return {
    dot: document.getElementById("cdDot"),
    name: document.getElementById("cdTitle"),
    value: document.getElementById("cdValue"),
  };
}
function findCategoryCard(scopeId, key) {
  return Array.from(document.querySelectorAll(`#${scopeId} [data-category-key]`))
    .find((element) => element.dataset.categoryKey === key) || null;
}
function openCategoryDetail(g, total, sourceCard = null) {
  if (!beginPanelTransition()) return;
  const pct = total ? (g.total / total) * 100 : 0;
  const sourcePanel = sourceCard?.closest(".panel");
  categoryDetailOrigin = sourcePanel?.id === "panelPerformance" ? "performance" : "portfolio";
  categoryDetailKey = String(g.cat || "").trim().toLowerCase();
  const updateDetail = () => {
    document.getElementById("cdTitle").textContent = g.cat;
    const detailDot = document.getElementById("cdDot");
    detailDot.style.setProperty("--category-color", categoryColor(g.cat));
    detailDot.style.visibility = "visible";
    document.getElementById("cdSub").textContent = `${g.assets.length} aset · ${pct.toFixed(1)}% dari total portofolio`;
    document.getElementById("cdValue").textContent = fmt(g.total);
    document.getElementById("cdAssets").innerHTML = g.assets.slice().sort((a, b) => b.netCost - a.netCost).map((asset) => {
      const categoryPct = g.total ? asset.netCost / g.total * 100 : 0;
      const totalPct = total ? asset.netCost / total * 100 : 0;
      return `<div class="asset"><div class="asset-detail-name">${escapeHtml(asset.name)}</div><div class="asset-detail-values"><strong>${fmt(asset.netCost)}</strong><span>${categoryPct.toFixed(1)}% kategori · ${totalPct.toFixed(1)}% portofolio</span></div></div>`;
    }).join("");
    document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active", "is-shared-revealed"));
    const detailPanel = document.getElementById("panelCatDetail");
    detailPanel.dataset.categoryKey = categoryDetailKey;
    detailPanel.classList.add("active", "is-shared-revealed");
    markPanelEntering(detailPanel);
    setActiveNav(0);
    document.querySelector(".bottom-nav").style.display = "grid";
    return getCategoryDetailElements();
  };
  if (sourceCard) {
    const fromEls = getCategoryCardElements(sourceCard);
    runCategorySharedTransition(fromEls, updateDetail);
  } else {
    updateDetail();
  }
}
function closeCategoryDetail() {
  if (!beginPanelTransition(true)) return;
  const fromEls = getCategoryDetailElements();
  const origin = categoryDetailOrigin;
  const key = categoryDetailKey || document.getElementById("panelCatDetail").dataset.categoryKey || "";
  const updateOrigin = () => {
    let targetCard = null;
    if (origin === "performance") {
      document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active", "is-shared-revealed", "is-entering"));
      const performancePanel = document.getElementById("panelPerformance");
      performancePanel.classList.add("active", "is-shared-revealed");
      document.querySelector(".bottom-nav").style.display = "grid";
      setActiveNav(0);
      document.getElementById("tabBtnPortfolio").classList.add("active");
      ["tabBtnTx", "tabBtnAdd", "tabBtnReport"].forEach((id) => document.getElementById(id).classList.remove("active"));
      renderPerformance();
      targetCard = findCategoryCard("performanceAssets", key);
    } else {
      showTab("portfolio", true);
      const portfolioPanel = document.getElementById("panelPortfolio");
      portfolioPanel.classList.remove("is-entering");
      portfolioPanel.classList.add("is-shared-revealed");
      targetCard = findCategoryCard("list", key);
    }
    return getCategoryCardElements(targetCard);
  };
  runCategorySharedTransition(fromEls, updateOrigin);
}
document
  .getElementById("backFromCat")
  .addEventListener("click", closeCategoryDetail);

const PERF_NS = "http://www.w3.org/2000/svg";
let performanceRange = "All";
function performanceSeries() {
  const dated = tx.filter((t) => t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number(t.amount) > 0).slice().sort((a, b) => a.date.localeCompare(b.date));
  const state = new Map();
  const points = [];
  let cursor = 0;
  while (cursor < dated.length) {
    const date = dated[cursor].date;
    while (cursor < dated.length && dated[cursor].date === date) {
      const t = dated[cursor++];
      const key = `${String(t.cat || "").toLowerCase()}|${String(t.name || "").toLowerCase()}`;
      const item = state.get(key) || { value: 0 };
      item.value += (t.type === "buy" ? 1 : -1) * (Number(t.amount) || 0);
      state.set(key, item);
    }
    const value = [...state.values()].reduce((sum, item) => sum + Math.max(0, item.value), 0);
    points.push({ date, value });
  }
  return points;
}
function filterPerformancePoints(points, range) {
  if (range === "All" || !points.length) return points;
  const today = todayStr();
  let cutoff;
  if (range === "YTD") cutoff = `${today.slice(0, 4)}-01-01`;
  else {
    const days = { "1D": 0, "1W": 6, "1M": 29, "3M": 89, "1Y": 364 }[range];
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - days);
    cutoff = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return points.filter((point) => point.date >= cutoff && point.date <= today);
}
let performanceChartInstance = null;
function drawPerformanceChart(points) {
  const canvas = document.getElementById("performanceChart");
  const empty = document.getElementById("performanceEmpty");
  if (points.length < 2) {
    if (performanceChartInstance) { performanceChartInstance.destroy(); performanceChartInstance = null; }
    canvas.hidden = true;
    empty.hidden = false;
    return;
  }
  if (typeof Chart === "undefined") {
    canvas.hidden = true;
    empty.hidden = false;
    empty.querySelector("strong").textContent = "Grafik tidak tersedia";
    empty.querySelector("span:last-child").textContent = "Chart.js gagal dimuat. Coba muat ulang halaman.";
    return;
  }
  empty.hidden = true;
  canvas.hidden = false;
  const styles = getComputedStyle(document.documentElement);
  const lineColor = styles.getPropertyValue("--chart-line").trim() || "#14161a";
  const fillColor = styles.getPropertyValue("--chart-fill").trim() || lineColor;
  const gridColor = styles.getPropertyValue("--perf-grid").trim() || "rgba(255,255,255,0.1)";
  const textColor = styles.getPropertyValue("--muted").trim() || "#9da4ad";
  const surfaceColor = styles.getPropertyValue("--surface").trim() || "#111317";
  const bodyColor = styles.getPropertyValue("--text").trim() || "#f3f5f6";
  const borderColor = styles.getPropertyValue("--border").trim() || "rgba(255,255,255,0.12)";
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, 260);
  gradient.addColorStop(0, fillColor + "22");
  gradient.addColorStop(1, fillColor + "00");
  const data = {
    labels: points.map((point) => point.date),
    datasets: [
      {
        data: points.map((point) => point.value),
        borderColor: lineColor,
        backgroundColor: gradient,
        pointBackgroundColor: lineColor,
        pointBorderColor: lineColor,
        pointHoverBackgroundColor: lineColor,
        fill: true,
        tension: 0.34,
        borderWidth: 3,
        pointRadius: points.length > 22 ? 0 : 2.5,
        pointHoverRadius: 5,
      },
    ],
  };
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        displayColors: false,
        backgroundColor: surfaceColor,
        titleColor: bodyColor,
        bodyColor: bodyColor,
        borderColor: borderColor,
        borderWidth: 1,
        callbacks: { label: (item) => fmt(item.parsed.y) },
      },
    },
    scales: {
      x: { display: false, grid: { display: false } },
      y: {
        ticks: { color: textColor, maxTicksLimit: 4, callback: (value) => fmt(value) },
        grid: { color: gridColor, borderDash: [5, 7], drawTicks: false },
        border: { display: false },
      },
    },
  };
  if (performanceChartInstance) { performanceChartInstance.data = data; performanceChartInstance.options = options; performanceChartInstance.update(); }
  else performanceChartInstance = new Chart(context, { type: "line", data, options });
}function renderPerformanceAssetsList() {
  const holdings = compute().filter((item) => item.netCost > 0.0000001);
  const total = holdings.reduce((sum, item) => sum + item.netCost, 0);
  const groups = new Map();
  holdings.forEach((item) => {
    const key = item.cat.toLowerCase();
    const group = groups.get(key) || { cat: item.cat, total: 0, assets: [] };
    group.total += item.netCost;
    group.assets.push(item);
    groups.set(key, group);
  });
  const sorted = [...groups.values()].sort((a, b) => b.total - a.total);
  const container = document.getElementById("performanceAssets");
  container.innerHTML = sorted.length ? sorted.map((group, index) => {
    const percent = total ? group.total / total * 100 : 0;
    const key = String(group.cat || "").trim().toLowerCase();
    return `<button type="button" class="performance-asset" data-performance-category="${index}" data-category-key="${escapeHtml(key)}" style="--category-color:${categoryColor(group.cat)}"><span class="allocation-badge">${percent.toFixed(0)}%</span><span class="performance-asset-info"><strong class="performance-asset-name"><i class="category-dot" aria-hidden="true"></i><span class="category-name-text">${escapeHtml(group.cat)}</span></strong><span class="performance-asset-count">${group.assets.length} aset</span></span><strong class="performance-asset-total">${fmt(group.total)}</strong></button>`;
  }).join("") : '<div class="performance-assets-empty">Belum ada aset yang dimiliki.</div>';
  container.querySelectorAll("[data-performance-category]").forEach((button) => button.addEventListener("click", () => openCategoryDetail(sorted[Number(button.dataset.performanceCategory)], total, button)));
}
function renderPerformance() {
  if (isDataLoading) {
    renderPerformanceAssetsSkeleton();
    return;
  }
  const holdings = compute().filter((item) => item.netCost > 0.0000001);
  const total = holdings.reduce((sum, item) => sum + item.netCost, 0);
  animateCurrency("performanceValue", total);
  drawPerformanceChart(filterPerformancePoints(performanceSeries(), performanceRange));
  renderPerformanceAssetsList();
}document.querySelectorAll("#performanceFilters [data-range]").forEach((button) => {
  button.addEventListener("click", () => {
    performanceRange = button.dataset.range;
    document.querySelectorAll("#performanceFilters [data-range]").forEach((item) => item.classList.toggle("active", item === button));
    renderPerformance();
  });
});
function buildReportSummary(held, total) {
  const invested = tx.filter((item) => item.type === "buy").reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const withdrawn = tx.filter((item) => item.type === "sell").reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const activeMonths = new Set(tx.filter((item) => item.date).map((item) => item.date.slice(0, 7))).size;
  animateCurrency("reportInvested", invested);
  animateCurrency("reportWithdrawn", withdrawn);
  animateCurrency("portfolioInvested", invested);
  animateCurrency("portfolioWithdrawn", withdrawn);
  animateMonthCount("reportMonths", activeMonths);
  animateCurrency("reportPortfolioTotal", total);
  const groups = new Map();
  held.forEach((item) => {
    const key = item.cat.toLowerCase();
    const group = groups.get(key) || { cat: item.cat, value: 0 };
    group.value += item.netCost;
    groups.set(key, group);
  });
  const rows = [...groups.values()].sort((a, b) => b.value - a.value);
  document.getElementById("reportProportions").innerHTML = rows.length ? rows.map((group) => {
    const pct = total ? group.value / total * 100 : 0;
    return `<div class="proportion-row" style="--category-color:${categoryColor(group.cat)}"><div><strong><i class="category-dot" aria-hidden="true"></i>${escapeHtml(group.cat)}</strong><span>${pct.toFixed(0)}% · ${fmt(group.value)}</span></div><div class="proportion-track"><i style="width:${pct}%"></i></div></div>`;
  }).join("") : '<div class="empty">Belum ada kategori aktif.</div>';
}
function animateTransactionLayout(container, previousRects, shouldAnimate) {
  if (!shouldAnimate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cards = Array.from(container.querySelectorAll(".transaction-card"));
  cards.forEach((card) => {
    if (typeof card.animate !== "function") return;
    const previous = previousRects.get(card.dataset.txId);
    if (previous) {
      const current = card.getBoundingClientRect();
      const deltaX = previous.left - current.left;
      const deltaY = previous.top - current.top;
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return;
      card.animate([
        { transform: `translate3d(${deltaX}px,${deltaY}px,0)`, opacity: .78 },
        { transform: "translate3d(0,0,0)", opacity: 1 },
      ], { duration: 250, easing: "cubic-bezier(.22,1,.36,1)" });
    } else {
      card.animate([
        { transform: "translate3d(0,6px,0)", opacity: 0 },
        { transform: "translate3d(0,0,0)", opacity: 1 },
      ], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
    }
  });
}
function makeTransactionExitGhosts(container, oldCards, nextIds) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return [];
  const containerRect = container.getBoundingClientRect();
  return oldCards.filter((card) => !nextIds.has(card.dataset.txId) && !card.classList.contains("is-leaving")).map((card) => {
    const rect = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.classList.add("transaction-flip-exit");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.left = `${rect.left - containerRect.left + container.scrollLeft}px`;
    ghost.style.top = `${rect.top - containerRect.top + container.scrollTop}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.querySelectorAll("button").forEach((button) => { button.tabIndex = -1; });
    return ghost;
  });
}
function skeletonCompositionMarkup(count = 4) {
  return Array.from({ length: count }, () => '<div class="composition-card skeleton-card" aria-hidden="true"><div class="skeleton-card-row"><span class="skeleton-block skeleton-pill"></span><span class="skeleton-block skeleton-line skeleton-w-25"></span></div><span class="skeleton-block skeleton-line skeleton-line-lg skeleton-w-65"></span><span class="skeleton-block skeleton-line skeleton-line-xs skeleton-w-100"></span></div>').join("");
}
function skeletonTransactionMarkup(count = 4) {
  return Array.from({ length: count }, () => '<div class="transaction-card skeleton-card" aria-hidden="true"><div class="transaction-main"><div class="transaction-meta"><span class="skeleton-block skeleton-pill skeleton-pill-sm"></span><span class="skeleton-block skeleton-line skeleton-w-30"></span></div><span class="skeleton-block skeleton-line skeleton-line-lg skeleton-w-60"></span><span class="skeleton-block skeleton-line skeleton-w-42"></span></div><div class="transaction-side"><span class="skeleton-block skeleton-line skeleton-line-lg skeleton-w-60"></span><span class="skeleton-block skeleton-line skeleton-w-48"></span></div></div>').join("");
}
function skeletonPerformanceMarkup(count = 4) {
  return Array.from({ length: count }, () => '<div class="performance-asset skeleton-card" aria-hidden="true"><span class="skeleton-block skeleton-circle"></span><div class="performance-asset-info"><span class="skeleton-block skeleton-line skeleton-w-55"></span><span class="skeleton-block skeleton-line skeleton-line-xs skeleton-w-35"></span></div><span class="skeleton-block skeleton-line skeleton-line-lg skeleton-w-30"></span></div>').join("");
}
function renderPerformanceAssetsSkeleton() {
  const container = document.getElementById("performanceAssets");
  if (!container) return;
  container.innerHTML = skeletonPerformanceMarkup();
}
function setPortfolioHeroSkeleton(loading) {
  const hero = document.querySelector(".portfolio-hero");
  const skeleton = document.getElementById("heroSkeleton");
  if (hero) hero.classList.toggle("is-loading", loading);
  if (skeleton) skeleton.hidden = !loading;
}
function renderLoadingSkeletons() {
  setPortfolioHeroSkeleton(true);
  const categoryCount = document.getElementById("categoryCount");
  if (categoryCount) categoryCount.textContent = "Memuat…";
  const list = document.getElementById("list");
  if (list) list.innerHTML = skeletonCompositionMarkup();
  const txCount = document.getElementById("txCount");
  if (txCount) txCount.textContent = "…";
  const txlist = document.getElementById("txlist");
  if (txlist) txlist.innerHTML = skeletonTransactionMarkup();
  const performanceAssets = document.getElementById("performanceAssets");
  if (performanceAssets) performanceAssets.innerHTML = skeletonPerformanceMarkup();
  const reportTable = document.getElementById("reportTable");
  if (reportTable) {
    reportTable.innerHTML = `<tbody>${Array.from({ length: 6 }, () => '<tr class="skeleton-table-row" aria-hidden="true"><td><span class="skeleton-block skeleton-line skeleton-w-70"></span></td><td><span class="skeleton-block skeleton-line skeleton-w-50"></span></td><td><span class="skeleton-block skeleton-line skeleton-w-80"></span></td><td><span class="skeleton-block skeleton-line skeleton-w-50"></span></td><td><span class="skeleton-block skeleton-line skeleton-w-80"></span></td></tr>').join("")}</tbody>`;
  }
  const proportions = document.getElementById("reportProportions");
  if (proportions) {
    proportions.innerHTML = Array.from({ length: 3 }, () => '<div class="proportion-row skeleton-card" aria-hidden="true"><div><span class="skeleton-block skeleton-line skeleton-w-35"></span><span class="skeleton-block skeleton-line skeleton-w-25"></span></div><span class="skeleton-block skeleton-line skeleton-line-xs skeleton-w-100"></span></div>').join("");
  }
}
function fadeInLoadedContent() {
  const targets = ["list", "txlist", "performanceAssets", "reportTable"].map((id) => document.getElementById(id));
  const hero = document.querySelector(".portfolio-hero");
  if (hero) targets.push(hero);
  targets.forEach((element) => {
    if (!element) return;
    element.classList.remove("content-fade-in");
    void element.offsetWidth;
    element.classList.add("content-fade-in");
  });
}
function setDataLoading(loading) {
  const next = Boolean(loading);
  const changed = next !== isDataLoading;
  isDataLoading = next;
  document.documentElement.classList.toggle("is-data-loading", next);
  if (next) {
    renderLoadingSkeletons();
    return;
  }
  render();
  if (changed) fadeInLoadedContent();
}
function render() {
  if (isDataLoading) {
    renderLoadingSkeletons();
    return;
  }
  setPortfolioHeroSkeleton(false);
  const held = compute().filter((item) => item.netCost > 0.0000001).sort((a, b) => b.netCost - a.netCost);
  const total = held.reduce((sum, item) => sum + item.netCost, 0);
  animateCurrency("dcValue", total);
  document.getElementById("portfolioTxCount").textContent = `${tx.length} transaksi tercatat`;
  const currentMonth = todayStr().slice(0, 7);
  const monthChange = tx.filter((item) => (item.date || "").slice(0, 7) === currentMonth)
    .reduce((sum, item) => sum + (item.type === "buy" ? 1 : -1) * (Number(item.amount) || 0), 0);
  const monthChangeEl = document.getElementById("portfolioMonthChange");
  monthChangeEl.textContent = `${monthChange === 0 ? "Rp 0" : (monthChange < 0 ? "−" : "+") + fmt(Math.abs(monthChange))} (Bulan ini)`;
  monthChangeEl.classList.toggle("is-negative", monthChange < 0);
  renderCategoryList(held, total);
  const { streak } = computeStreakInfo();
  document.getElementById("streakNum").textContent = streak;
  updateProfileSummary(streak, held);
  setStreakFlameState(streak);
  const txlist = document.getElementById("txlist");
  document.getElementById("txCount").textContent = tx.length;
  const query = txSearchQuery.toLowerCase();
  const indexes = tx.map((item, index) => index).filter((index) => {
    const item = tx[index];
    return (txFilterType === "all" || item.type === txFilterType) && (!query || `${item.name} ${item.cat}`.toLowerCase().includes(query));
  }).reverse();
  const visibleSignature = indexes.map((index) => tx[index].id).join("|");
  const oldCards = Array.from(txlist.querySelectorAll(".transaction-card"));
  const previousRects = new Map(oldCards.map((card) => [card.dataset.txId, card.getBoundingClientRect()]));
  const shouldAnimateTxLayout = txlist.dataset.visibleSignature !== undefined
    && txlist.dataset.visibleSignature !== visibleSignature
    && !txlist.closest(".panel")?.classList.contains("is-entering");
  const nextIds = new Set(indexes.map((index) => tx[index].id));
  const exitGhosts = shouldAnimateTxLayout ? makeTransactionExitGhosts(txlist, oldCards, nextIds) : [];
  txlist.dataset.visibleSignature = visibleSignature;
  txlist.innerHTML = indexes.length ? indexes.map((index) => {
    const item = tx[index];
    const isBuy = item.type === "buy";
    const date = item.date ? new Date(`${item.date}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";
    return `<article class="transaction-card" data-tx-id="${escapeHtml(item.id)}"><div class="transaction-main"><div class="transaction-meta"><span class="tag ${isBuy ? "tag-buy" : "tag-sell"}">${isBuy ? "Beli" : "Jual"}</span><span class="transaction-category" style="--category-color:${categoryColor(item.cat)}"><i class="category-dot" aria-hidden="true"></i>${escapeHtml(item.cat)}</span></div><strong class="transaction-name">${escapeHtml(item.name)}</strong><time class="transaction-date">${escapeHtml(date)}</time></div><div class="transaction-side"><strong class="transaction-amount ${isBuy ? "amount-buy" : "amount-sell"}">${isBuy ? "+" : "−"}${fmt(Number(item.amount) || 0)}</strong><div class="transaction-actions"><button type="button" class="edit-btn" data-i="${index}">Edit</button><button type="button" class="delete-btn" data-i="${index}">Hapus</button></div></div></article>`;
  }).join("") : '<div class="empty">Belum ada transaksi yang cocok.</div>';
  exitGhosts.forEach((ghost) => {
    txlist.appendChild(ghost);
    const animation = ghost.animate?.([
      { opacity: .85, transform: "translate3d(0,0,0) scale(1)" },
      { opacity: 0, transform: "translate3d(0,-4px,0) scale(.985)" },
    ], { duration:180, easing:"cubic-bezier(.22,1,.36,1)" });
    if (animation) animation.finished.then(() => ghost.remove(), () => ghost.remove());
    else ghost.remove();
  });
  animateTransactionLayout(txlist, previousRects, shouldAnimateTxLayout);
  txlist.querySelectorAll(".edit-btn").forEach((button) => button.addEventListener("click", () => openEdit(Number(button.dataset.i), button)));
  txlist.querySelectorAll(".delete-btn").forEach((button) => button.addEventListener("click", () => {
    const index = Number(button.dataset.i);
    if (!Number.isInteger(index) || !tx[index]) return;
    openDeleteConfirmation(index, "list", button);
  }));
  buildReport();
  buildReportSummary(held, total);
  if (document.getElementById("panelPerformance").classList.contains("active")) renderPerformance();
  else renderPerformanceAssetsList();
}
function openDetail(h, total) {
  const pct = total ? (h.netCost / total) * 100 : 0;
  document.getElementById("dName").textContent = h.name;
  document.getElementById("dCat").textContent = h.cat;
  document.getElementById("dCost").textContent = fmt(h.netCost);
  document.getElementById("dCount").textContent = h.buyCount + "x";
  document.getElementById("dPct").textContent = pct.toFixed(1) + "%";
  openOverlayAnimated(document.getElementById("overlay"));
}
document
  .getElementById("closeSheet")
  .addEventListener("click", () => { void closeOverlayAnimated(document.getElementById("overlay")); });
document.getElementById("overlay").addEventListener("click", (e) => {
  if (e.target.id === "overlay") void closeOverlayAnimated(e.currentTarget);
});

function setMode(m) {
  mode = m;
  document.getElementById("btnBuy").classList.toggle("active-buy", m === "buy");
  document
    .getElementById("btnSell")
    .classList.toggle("active-sell", m === "sell");
  document.getElementById("amountLabel").textContent =
    "Total Uang (Rp)";
}
document
  .getElementById("btnBuy")
  .addEventListener("click", () => setMode("buy"));
document
  .getElementById("btnSell")
  .addEventListener("click", () => setMode("sell"));

let isSavingTransaction = false;
const transactionForm = document.getElementById("form");
const transactionSubmitButton = transactionForm.querySelector('button[type="submit"]');
const transactionFormMessage = document.getElementById("txFormMessage");
function setTransactionFormMessage(message = "") {
  if (!transactionFormMessage) return;
  transactionFormMessage.textContent = message;
  transactionFormMessage.hidden = !message;
}
transactionForm.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && isSavingTransaction) event.preventDefault();
});
initMorphButton(transactionSubmitButton);
transactionForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (isSavingTransaction) return;
  isSavingTransaction = true;
  setTransactionFormMessage();
  setMorphButtonState(transactionSubmitButton, "loading", "Menyimpan...");
  const catInput = document.getElementById("cat");
  const nameInput = document.getElementById("name");
  const amountInput = document.getElementById("amount");
  const dateInput = document.getElementById("txdate");
  try {
    const cat = normalizeCategory(catInput.value);
    const name = nameInput.value.trim().toLocaleUpperCase("id-ID");
    const amount = parseFloat(amountInput.value);
    const err = validateTxInput(cat, name, amount);
    if (err) throw new Error(err);
    const item = {
      id: createUuid(),
      cat,
      name,
      type: mode,
      date: dateInput.value || todayStr(),
      amount,
    };
    await wait(220);
    await saveNewTransaction(item);
    transactionForm.reset();
    setMode("buy");
    dateInput.value = todayStr();
    categoryPickers.get("cat")?.refresh();
    setMorphButtonState(transactionSubmitButton, "success");
    render();
    showToast("Berhasil dicatat", "success");
    await wait(1250);
    setMorphButtonState(transactionSubmitButton, "idle");
    showTab("portfolio", true);
  } catch (error) {
    const message = error?.message ? `Gagal menyimpan transaksi: ${error.message}` : "Gagal menyimpan transaksi. Silakan coba lagi.";
    setMorphButtonState(transactionSubmitButton, "error");
    setTransactionFormMessage(message);
    showToast(message, "error");
    await wait(1250);
    setMorphButtonState(transactionSubmitButton, "idle");
  } finally {
    isSavingTransaction = false;
    if (transactionSubmitButton.disabled) setMorphButtonState(transactionSubmitButton, "idle");
  }
});

function setEMode(m) {
  eMode = m;
  document
    .getElementById("eBtnBuy")
    .classList.toggle("active-buy", m === "buy");
  document
    .getElementById("eBtnSell")
    .classList.toggle("active-sell", m === "sell");
  document.getElementById("eAmountLabel").textContent =
    "Total Uang (Rp)";
}
document
  .getElementById("eBtnBuy")
  .addEventListener("click", () => setEMode("buy"));
document
  .getElementById("eBtnSell")
  .addEventListener("click", () => setEMode("sell"));

function openEdit(i, trigger = null) {
  editingIndex = i;
  const t = tx[i];
  const eCatEl = document.getElementById("eCat");
  const rawCat = String(t.cat || "").trim();
  const matchedOption = Array.from(eCatEl.options || []).find(
    (opt) => opt.value && opt.value.toLowerCase() === rawCat.toLowerCase(),
  );
  if (matchedOption) {
    eCatEl.value = matchedOption.value;
  } else if (rawCat) {
    const customOpt = document.createElement("option");
    customOpt.value = rawCat;
    customOpt.textContent = rawCat;
    eCatEl.appendChild(customOpt);
    eCatEl.value = rawCat;
  } else {
    eCatEl.value = "";
  }
  categoryPickers.get("eCat")?.refresh();
  document.getElementById("eName").value = t.name;
  document.getElementById("eDate").value = t.date || todayStr();
  document.getElementById("eAmount").value = t.amount;
  setEMode(t.type);
  openOverlayAnimated(document.getElementById("editOverlay"), trigger);
}
function openDeleteConfirmation(index, source, returnFocus) {
  if (!Number.isInteger(index) || !tx[index]) return;
  pendingDelete = { index, source, returnFocus };
  document.getElementById("deleteConfirmMessage").textContent = `Hapus transaksi “${tx[index].name}”? Catatan ini tidak dapat dipulihkan.`;
  const overlay = document.getElementById("deleteConfirmOverlay");
  openOverlayAnimated(overlay, returnFocus);
  document.getElementById("cancelDeleteConfirm").focus();
}
function closeDeleteConfirmation(restoreFocus = false) {
  const opener = pendingDelete?.returnFocus;
  const exit = closeOverlayAnimated(document.getElementById("deleteConfirmOverlay"));
  pendingDelete = null;
  if (restoreFocus && opener?.isConnected) exit.then(() => opener.focus());
  return exit;
}
async function confirmDeleteTransaction() {
  if (!pendingDelete || !tx[pendingDelete.index]) {
    closeDeleteConfirmation();
    return;
  }
  const { index, source } = pendingDelete;
  const deletedId = tx[index].id;
  const txlist = document.getElementById("txlist");
  const card = txlist.querySelector(`.transaction-card[data-tx-id="${deletedId}"]`);
  if (card) card.classList.add("is-leaving");
  txlist.classList.add("is-exit-pending");
  const confirmExit = closeDeleteConfirmation();
  const editExit = source === "edit" ? closeOverlayAnimated(document.getElementById("editOverlay")) : Promise.resolve();
  await Promise.all([confirmExit, editExit, motionDelay(180)]);
  txlist.classList.remove("is-exit-pending");
  const currentIndex = tx.findIndex((item) => item.id === deletedId);
  if (currentIndex < 0) return;
  tx.splice(currentIndex, 1);
  render();
  await deleteTransactionFromCloud(deletedId);
  save();
  if (source === "edit") {
    editingIndex = null;
  }
  document.getElementById("txSearch").focus();
}
document.getElementById("saveEdit").addEventListener("click", () => {
  if (editingIndex === null) return;
  const cat = document.getElementById("eCat").value.trim();
  const name = document.getElementById("eName").value.trim().toLocaleUpperCase("id-ID");
  const amount = parseFloat(document.getElementById("eAmount").value);
  const err = validateTxInput(cat, name, amount);
  if (err) {
    alert(err);
    return;
  }
  tx[editingIndex] = {
    id: tx[editingIndex].id || createUuid(),
    cat,
    name,
    type: eMode,
    date: document.getElementById("eDate").value || todayStr(),
    amount,
  };
  save();
  render();
  void closeOverlayAnimated(document.getElementById("editOverlay"));
  editingIndex = null;
});
document.getElementById("deleteEdit").addEventListener("click", (event) => {
  if (editingIndex === null) return;
  openDeleteConfirmation(editingIndex, "edit", event.currentTarget);
});
document.getElementById("cancelEdit").addEventListener("click", () => {
  void closeOverlayAnimated(document.getElementById("editOverlay"));
  editingIndex = null;
});
document.getElementById("editOverlay").addEventListener("click", (e) => {
  if (e.target.id === "editOverlay") {
    void closeOverlayAnimated(e.currentTarget);
    editingIndex = null;
  }
});

function showPerformanceView() {
  if (!beginPanelTransition()) return;
  const updateView = () => {
    document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active", "is-shared-revealed"));
    document.getElementById("panelPerformance").classList.add("active");
    document.querySelector(".bottom-nav").style.display = "grid";
    setActiveNav(0);
    ["tabBtnPortfolio"].forEach((id) => document.getElementById(id).classList.add("active"));
    ["tabBtnTx", "tabBtnAdd", "tabBtnReport"].forEach((id) => document.getElementById(id).classList.remove("active"));
    renderPerformance();
    markPanelEntering(document.getElementById("panelPerformance"));
  };
  runSharedTransition(document.getElementById("openPerformanceBtn"), document.querySelector("#panelPerformance .performance-card"), updateView);
}
function setActiveNav(index) {
  const nav = document.querySelector(".bottom-nav");
  nav.dataset.activeNav = ["portfolio", "tx", "add", "report"][index] || "profile";
  const activeButton = nav.querySelectorAll(".nav-item")[index];
  if (!activeButton) return;
  const navRect = nav.getBoundingClientRect();
  const buttonRect = activeButton.getBoundingClientRect();
  nav.style.setProperty("--nav-x", `${buttonRect.left - navRect.left - nav.clientLeft}px`);
  nav.style.setProperty("--nav-width", `${buttonRect.width}px`);
}
let navMeasureFrame = 0;
window.addEventListener("resize", () => {
  if (navMeasureFrame) cancelAnimationFrame(navMeasureFrame);
  navMeasureFrame = requestAnimationFrame(() => {
    navMeasureFrame = 0;
    const active = document.querySelector(".bottom-nav")?.dataset.activeNav;
    setActiveNav(["portfolio", "tx", "add", "report"].indexOf(active));
  });
});
const panelStaggerTimers = new WeakMap();
function markPanelEntering(panel) {
  const oldTimer = panelStaggerTimers.get(panel);
  if (oldTimer) clearTimeout(oldTimer);
  const items = Array.from(panel.querySelectorAll(".report-stat,.composition-card,.transaction-card,.performance-asset"));
  items.forEach((item, index) => item.style.setProperty("--enter-delay", `${Math.min(index * 32, 240)}ms`));
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    panel.classList.remove("is-entering");
    return;
  }
  panel.classList.remove("is-entering");
  void panel.offsetWidth;
  panel.classList.add("is-entering");
  panelStaggerTimers.set(panel, window.setTimeout(() => panel.classList.remove("is-entering"), 560));
}
let panelTransitionLocked = false;
let panelTransitionTimer = null;
function beginPanelTransition(force = false) {
  if (panelTransitionLocked && !force) return false;
  panelTransitionLocked = true;
  window.clearTimeout(panelTransitionTimer);
  document.querySelectorAll(".bottom-nav .nav-item").forEach((button) => { button.disabled = true; });
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 390;
  panelTransitionTimer = window.setTimeout(() => {
    panelTransitionLocked = false;
    document.querySelectorAll(".bottom-nav .nav-item").forEach((button) => { button.disabled = false; });
  }, duration);
  return true;
}
function showTab(name, forceTransition = false) {
  if (!beginPanelTransition(forceTransition)) return;
  document.querySelector(".bottom-nav").style.display = "grid";
  const ids = { portfolio: "panelPortfolio", tx: "panelTx", add: "panelAdd", report: "panelReport", profile: "panelProfile" };
  const btns = { portfolio: "tabBtnPortfolio", tx: "tabBtnTx", add: "tabBtnAdd", report: "tabBtnReport" };
  document.querySelectorAll(".panel.is-shared-revealed").forEach((panel) => panel.classList.remove("is-shared-revealed"));
  Object.keys(ids).forEach((key) => {
    document.getElementById(ids[key]).classList.toggle("active", key === name);
    if (btns[key]) document.getElementById(btns[key]).classList.toggle("active", key === name);
  });
  if (ids[name]) markPanelEntering(document.getElementById(ids[name]));
  const navIndex = { portfolio: 0, tx: 1, add: 2, report: 3 }[name];
  setActiveNav(navIndex === undefined ? 4 : navIndex);
  if (name === "profile") Object.values(btns).forEach((id) => document.getElementById(id).classList.remove("active"));
  ["panelCatDetail", "panelMonthDetail", "panelPerformance"].forEach((id) => document.getElementById(id).classList.remove("active"));
}
document.getElementById("tabBtnPortfolio").addEventListener("click", () => showTab("portfolio"));
document.getElementById("tabBtnTx").addEventListener("click", () => showTab("tx"));
document.getElementById("tabBtnAdd").addEventListener("click", () => showTab("add"));
document.getElementById("tabBtnReport").addEventListener("click", () => showTab("report"));
document.getElementById("headerAvatar").addEventListener("click", () => showTab("profile"));

document.getElementById("openPerformanceBtn").addEventListener("click", showPerformanceView);
document.getElementById("backFromPerformance").addEventListener("click", () => showTab("portfolio", true));document.getElementById("txSearch").addEventListener("input", (e) => {
  txSearchQuery = e.target.value;
  render();
});
document.querySelectorAll(".tx-filter button").forEach((btn) => {
  btn.addEventListener("click", () => {
    txFilterType = btn.dataset.f;
    document
      .querySelectorAll(".tx-filter button")
      .forEach((b) => b.classList.toggle("active", b === btn));
    render();
  });
});

function updateProfileNameInput() {
  document.getElementById("usernameInput").value = profileUsername;
}
function cleanImportedTransactions(value) {
  if (!Array.isArray(value) || value.length > 100000) throw new Error("Daftar transaksi tidak valid.");
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`Transaksi ke-${index + 1} tidak valid.`);
    const cat = normalizeCategory(typeof item.cat === "string" ? item.cat.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80) : "");
    const name = typeof item.name === "string" ? item.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120).toLocaleUpperCase("id-ID") : "";
    const amount = Number(item.amount);
    const date = typeof item.date === "string" ? item.date : "";
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T00:00:00`).getTime()) && new Date(`${date}T00:00:00`).toISOString().slice(0, 10) === date;
    if (!cat || !name || !["buy", "sell"].includes(item.type) || !validDate || !Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Data transaksi ke-${index + 1} tidak lengkap atau formatnya keliru.`);
    }
    return { id: isUuid(item.id) ? item.id : createUuid(), cat, name, type: item.type, date, amount };
  });
}
async function commitImportedState(nextTransactions, nextUsername, nextTheme) {
  const txKey = scopedStorageKey(KEY);
  const profileKey = scopedStorageKey(PROFILE_KEY);
  const keys = [txKey, profileKey, THEME_KEY];
  const oldValues = keys.map((key) => {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  });
  try {
    localStorage.setItem(txKey, JSON.stringify(nextTransactions));
    localStorage.setItem(profileKey, nextUsername);
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch (error) {
    keys.forEach((key, index) => {
      try {
        if (oldValues[index] === null) localStorage.removeItem(key);
        else localStorage.setItem(key, oldValues[index]);
      } catch (e) {}
    });
    throw error;
  }
  tx = nextTransactions;
  profileUsername = nextUsername;
  themeMode = nextTheme;
  applyTheme(themeMode);
  updateProfileNameInput();
  updateProfileIdentity();
  render();
  let cloudUpdated = true;
  if (supabaseClient && currentSupabaseUser) {
    try {
      await replaceCloudTransactions();
      const { error } = await supabaseClient.from("profiles").upsert({ id: currentSupabaseUser.id, username: nextUsername });
      if (error) throw error;
    } catch (error) {
      cloudUpdated = false;
      setCloudStatus(`Backup lokal dipulihkan, tetapi sinkronisasi cloud gagal: ${error.message}`, "error");
    }
  }
  showTab("profile", true);
  return cloudUpdated;
}
document.getElementById("profileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const nextUsername = document.getElementById("usernameInput").value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  try {
    if (supabaseClient && !currentSupabaseUser) throw new Error("Sesi Supabase tidak ditemukan. Masuk kembali sebelum menyimpan username.");
    if (supabaseClient) {
      const { error: profileError } = await supabaseClient.from("profiles").upsert({
        id: currentSupabaseUser.id,
        username: nextUsername,
        updated_at: new Date().toISOString(),
      });
      if (profileError) throw profileError;
      const { error: authError } = await supabaseClient.auth.updateUser({ data: { username: nextUsername } });
      if (authError) throw authError;
    }
    profileUsername = nextUsername;
    document.getElementById("usernameInput").value = nextUsername;
    updateProfileIdentity();
    localStorage.setItem(scopedStorageKey(PROFILE_KEY), nextUsername);
    setCloudStatus(supabaseClient ? "Username profil tersimpan." : "Username profil tersimpan di perangkat ini.", "success");
  } catch (error) {
    console.error("Gagal menyimpan username profil:", error);
    setCloudStatus(error?.message || String(error), "error");
  }
});
document.getElementById("exportJsonBtn").addEventListener("click", () => {
  const backup = { version: 1, exportedAt: new Date().toISOString(), transactions: tx, username: profileUsername, theme: themeMode };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tanatracker-backup-${todayStr()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
document.getElementById("importJsonInput").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran file backup melebihi batas 10 MB.");
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || parsed.version !== 1) throw new Error("File bukan backup TanaTracker versi 1.");
    if (typeof parsed.username !== "string" || !["dark", "light", "system", "auto"].includes(parsed.theme)) throw new Error("Username atau preferensi tema tidak valid.");
    const nextUsername = parsed.username.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
    const nextTransactions = cleanImportedTransactions(parsed.transactions);
    if (!window.confirm(`Impor akan mengganti ${tx.length} transaksi lokal dengan ${nextTransactions.length} transaksi dari file. Lanjutkan?`)) return;
    const cloudUpdated = await commitImportedState(nextTransactions, nextUsername, parsed.theme === "auto" ? "system" : parsed.theme);
    alert(cloudUpdated ? "Backup berhasil diimpor." : "Backup dipulihkan di perangkat ini, tetapi sinkronisasi Supabase gagal. Periksa status sinkronisasi di Profil.");
  } catch (error) {
    alert(`Backup tidak diterapkan: ${error.message || "file tidak dapat dibaca"}`);
  } finally {
    event.target.value = "";
  }
});
document.getElementById("resetDataBtn").addEventListener("click", async () => {
  if (!window.confirm("Reset akan menghapus transaksi, nama panggilan, dan preferensi tema di perangkat ini.")) return;
  if (window.prompt('Ketik HAPUS untuk mengonfirmasi reset data.') !== "HAPUS") return;
  try {
    localStorage.removeItem(scopedStorageKey(KEY));
    localStorage.removeItem(scopedStorageKey(PROFILE_KEY));
    localStorage.removeItem(THEME_KEY);
  } catch (e) {
    alert("Data belum bisa dihapus dari penyimpanan browser.");
    return;
  }
  tx = [];
  profileUsername = "";
  applyTheme("system");
  updateProfileNameInput();
  updateProfileIdentity();
  render();
  if (supabaseClient && currentSupabaseUser) {
    try {
      await replaceCloudTransactions();
      const { error } = await supabaseClient.from("profiles").upsert({ id: currentSupabaseUser.id, username: "" });
      if (error) throw error;
    } catch (error) { setCloudStatus(`Data lokal direset, tetapi reset cloud gagal: ${error.message}`, "error"); }
  }
  showTab("profile", true);
});

document.querySelectorAll("[data-category-picker]").forEach((wrapper) => {
  const picker = setupCategoryPicker(wrapper);
  if (picker) categoryPickers.set(wrapper.querySelector("select").id, picker);
});
document.documentElement.classList.add("category-picker-ready");
document.getElementById("streakOpenBtn").addEventListener("click", openStreakSheet);
document.getElementById("closeStreakSheet").addEventListener("click", () => closeStreakSheet(true));
document.getElementById("streakOverlay").addEventListener("click", (event) => {
  if (event.target.id === "streakOverlay") closeStreakSheet(true);
});
document.getElementById("streakYearPrev").addEventListener("click", () => {
  streakCalendarYear--;
  renderStreakSheet();
});
document.getElementById("streakYearNext").addEventListener("click", () => {
  if (streakCalendarYear < new Date().getFullYear()) streakCalendarYear++;
  renderStreakSheet();
});
document.getElementById("cancelDeleteConfirm").addEventListener("click", () => closeDeleteConfirmation(true));
document.getElementById("confirmDeleteTransaction").addEventListener("click", confirmDeleteTransaction);
document.getElementById("deleteConfirmOverlay").addEventListener("click", (event) => {
  if (event.target.id === "deleteConfirmOverlay") closeDeleteConfirmation(true);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.getElementById("streakOverlay").classList.contains("show")) closeStreakSheet(true);
  if (event.key === "Escape" && document.getElementById("deleteConfirmOverlay").classList.contains("show")) closeDeleteConfirmation(true);
});
document.getElementById("txdate").value = todayStr();
updateProfileNameInput();
updateProfileIdentity();
setActiveNav(0);
render();

// Local demo auth adapter. Replace these handlers with Supabase Auth calls when configured.
const AUTH_ACCOUNT_KEY = "tanatracker-demo-account";
const AUTH_EMAIL_KEY = "tanatracker-remembered-email";
const AUTH_SESSION_UNLOCK_KEY = "tanatracker-auth-session-unlocked";
const AUTH_LOCAL_SESSION_KEY = "tanatracker-demo-session";
const PIN_STORAGE_PREFIX = "tanatracker-pin:";
const PIN_LENGTH = 6;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30000;
const PIN_HASH_ITERATIONS = 120000;
let appSessionUnlocked = false;
let authMode = "";
let authModeTransitionLocked = false;
let authModeTransitionTimer = null;
let isLoggingIn = false;
let pendingPinIdentity = "";
let pendingPinSupabaseUser = null;
let pendingPinLocalAccount = null;
let isPinSettingUp = false;
let isPinUnlocking = false;
let pinCooldownTimer = null;
const authOverlay = document.getElementById("authOverlay");
const appShell = document.querySelector(".app-shell");
const loginForm = document.getElementById("loginForm");
const loginEmailInput = document.getElementById("loginEmail");
const loginPasswordInput = document.getElementById("loginPassword");
const signupEmailInput = document.getElementById("signupEmail");
const signupPasswordInput = document.getElementById("signupPassword");
const signupNameInput = document.getElementById("signupName");
const forgotEmailInput = document.getElementById("forgotEmail");
const loginSubmitButton = loginForm.querySelector('button[type="submit"]');
const authModeTabs = document.querySelector(".auth-mode-tabs");
const pinSetupForm = document.getElementById("pinSetupForm");
const pinSetupInput = document.getElementById("pinSetupInput");
const pinConfirmInput = document.getElementById("pinConfirmInput");
const pinSetupSubmit = document.getElementById("pinSetupSubmit");
const pinUnlockForm = document.getElementById("pinUnlockForm");
const pinUnlockInput = document.getElementById("pinUnlockInput");
const pinUnlockSubmit = document.getElementById("pinUnlockSubmit");
const pinCooldownText = document.getElementById("pinCooldownText");
const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;
function setAuthFieldInvalid(input, invalid) {
  if (!input) return;
  if (invalid) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}
function setPinInputInvalid(input, invalid) {
  if (!input) return;
  setAuthFieldInvalid(input, invalid);
  input.closest("[data-pin-wrap]")?.classList.toggle("is-invalid", Boolean(invalid));
}
function syncPinDots(input) {
  if (!input) return;
  const digits = input.value.replace(/\D/g, "").slice(0, PIN_LENGTH);
  if (input.value !== digits) input.value = digits;
  const wrap = input.closest("[data-pin-wrap]");
  if (!wrap) return;
  wrap.querySelectorAll(".pin-dots span").forEach((dot, index) => {
    dot.classList.toggle("is-filled", index < digits.length);
  });
}
function shakePinForm(form) {
  if (!form) return;
  form.classList.remove("is-shake");
  void form.offsetWidth;
  form.classList.add("is-shake");
  window.setTimeout(() => form.classList.remove("is-shake"), 460);
}
function setAuthGateLock(locked) {
  if (!appShell) return;
  if (locked && appShell.contains(document.activeElement) && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  if ("inert" in appShell) appShell.inert = Boolean(locked);
  if (locked) appShell.setAttribute("aria-hidden", "true");
  else appShell.removeAttribute("aria-hidden");
}
function markAuthSessionUnlocked() {
  appSessionUnlocked = true;
  try { sessionStorage.setItem(AUTH_SESSION_UNLOCK_KEY, "1"); } catch (error) {}
}
function isAuthSessionUnlocked() {
  return appSessionUnlocked;
}
function clearAuthSessionUnlocked() {
  appSessionUnlocked = false;
  try { sessionStorage.removeItem(AUTH_SESSION_UNLOCK_KEY); } catch (error) {}
}
function resetAuthGateForm() {
  if (loginPasswordInput) loginPasswordInput.value = "";
  [loginEmailInput, loginPasswordInput, signupNameInput, signupEmailInput, signupPasswordInput, forgotEmailInput]
    .forEach((input) => setAuthFieldInvalid(input, false));
  setMorphButtonState(loginSubmitButton, "idle");
}
async function hashDemoPassword(password) {
  const payload = `tanatracker-demo:${password}`;
  try {
    if (window.crypto?.subtle && typeof TextEncoder !== "undefined") {
      const bytes = new TextEncoder().encode(payload);
      const digest = await window.crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
  } catch (error) {}
  let hash = 2166136261;
  for (let index = 0; index < payload.length; index++) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fallback-${(hash >>> 0).toString(16)}`;
}
function showAuthMessage(message, kind = "info") {
  const box = document.getElementById("authMessage");
  box.textContent = message;
  box.dataset.kind = kind;
  box.hidden = false;
}
function clearAuthMessage() {
  const box = document.getElementById("authMessage");
  box.hidden = true;
  box.textContent = "";
  delete box.dataset.kind;
}
function supabaseIdentity(user) {
  return user?.id ? `sb:${user.id}` : "";
}
function localIdentity(email) {
  const normalized = String(email || "").trim().toLowerCase();
  return normalized ? `local:${normalized}` : "";
}
function readLocalSession() {
  try {
    const stored = JSON.parse(localStorage.getItem(AUTH_LOCAL_SESSION_KEY) || "null");
    const email = typeof stored?.email === "string" ? stored.email.trim().toLowerCase() : "";
    if (!email) return null;
    const account = readDemoAccount();
    if (!account || String(account.email || "").trim().toLowerCase() !== email) return null;
    return { email, account };
  } catch (error) {
    return null;
  }
}
function writeLocalSession(account) {
  try { localStorage.setItem(AUTH_LOCAL_SESSION_KEY, JSON.stringify({ email: account.email })); } catch (error) {}
}
function clearLocalSession() {
  try { localStorage.removeItem(AUTH_LOCAL_SESSION_KEY); } catch (error) {}
}
function pinStorageKey(identity) {
  return `${PIN_STORAGE_PREFIX}${identity}`;
}
function readPinRecord(identity) {
  if (!identity) return null;
  try {
    const record = JSON.parse(localStorage.getItem(pinStorageKey(identity)) || "null");
    if (!record || typeof record.hash !== "string" || typeof record.salt !== "string") return null;
    return {
      ...record,
      failedAttempts: Number(record.failedAttempts) || 0,
      lockedUntil: Number(record.lockedUntil) || 0,
    };
  } catch (error) {
    return null;
  }
}
function savePinRecord(identity, record) {
  if (!identity) return false;
  try {
    localStorage.setItem(pinStorageKey(identity), JSON.stringify(record));
    return true;
  } catch (error) {
    return false;
  }
}
function removePinRecord(identity) {
  if (!identity) return;
  try { localStorage.removeItem(pinStorageKey(identity)); } catch (error) {}
}
function generatePinSalt() {
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function fallbackPinHash(pin, salt, iterations) {
  const payload = `${salt}:${pin}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let round = 0; round < iterations; round++) {
    for (let index = 0; index < payload.length; index++) {
      const code = payload.charCodeAt(index) ^ (round & 0xff);
      h1 ^= code;
      h1 = Math.imul(h1, 16777619);
      h2 = Math.imul(h2 ^ code, 2246822519);
    }
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}
async function derivePinHash(pin, salt, algorithm = "PBKDF2-SHA256", iterations = PIN_HASH_ITERATIONS) {
  const rounds = Number(iterations) || PIN_HASH_ITERATIONS;
  if (algorithm === "FNV1A-ITER") {
    return { algorithm, iterations: rounds, hash: fallbackPinHash(pin, salt, rounds) };
  }
  if (!window.crypto?.subtle || typeof TextEncoder === "undefined") {
    throw new Error("Verifikasi PIN membutuhkan koneksi aman (HTTPS) di browser ini.");
  }
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: rounds, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return {
    algorithm: "PBKDF2-SHA256",
    iterations: rounds,
    hash: Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  };
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}
async function createPinRecord(pin) {
  const salt = generatePinSalt();
  let derived;
  if (window.crypto?.subtle && typeof TextEncoder !== "undefined") {
    derived = await derivePinHash(pin, salt, "PBKDF2-SHA256", PIN_HASH_ITERATIONS);
  } else {
    derived = { algorithm: "FNV1A-ITER", iterations: 20000, hash: fallbackPinHash(pin, salt, 20000) };
  }
  return {
    version: 1,
    algorithm: derived.algorithm,
    iterations: derived.iterations,
    salt,
    hash: derived.hash,
    createdAt: new Date().toISOString(),
    failedAttempts: 0,
    lockedUntil: 0,
  };
}
async function verifyPinRecord(record, pin) {
  if (!record || typeof record.salt !== "string" || typeof record.hash !== "string") return false;
  const algorithm = record.algorithm === "FNV1A-ITER" ? "FNV1A-ITER" : "PBKDF2-SHA256";
  const derived = await derivePinHash(pin, record.salt, algorithm, record.iterations);
  return safeEqual(derived.hash, record.hash);
}
function setAuthMode(nextMode) {
  if (nextMode === authMode || authModeTransitionLocked) return;
  authMode = nextMode;
  authModeTransitionLocked = true;
  window.clearTimeout(authModeTransitionTimer);
  const transitionDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 340;
  authModeTransitionTimer = window.setTimeout(() => { authModeTransitionLocked = false; }, transitionDuration);
  clearAuthMessage();
  document.getElementById("loginForm").hidden = nextMode !== "login";
  document.getElementById("signupForm").hidden = nextMode !== "signup";
  document.getElementById("forgotForm").hidden = nextMode !== "forgot";
  pinSetupForm.hidden = nextMode !== "pin-setup";
  pinUnlockForm.hidden = nextMode !== "pin-unlock";
  const isPinView = nextMode === "pin-setup" || nextMode === "pin-unlock";
  if (authModeTabs) {
    authModeTabs.hidden = isPinView;
    authModeTabs.dataset.activeMode = ["login", "signup"].includes(nextMode) ? nextMode : "none";
  }
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    const selected = button.dataset.authMode === nextMode;
    if (button.getAttribute("role") === "tab") {
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
    }
  });
  const titles = {
    login: ["Selamat datang kembali", "Masuk untuk melanjutkan perjalanan investasimu."],
    signup: ["Mulai bersama TanaTracker", "Buat akun demo untuk mencatat perjalanan investasimu."],
    forgot: ["Atur ulang password", "Masukkan email untuk menerima tautan reset."],
    "pin-setup": ["Buat PIN 6 digit", "Buat PIN baru untuk membuka TanaTracker di perangkat ini."],
    "pin-unlock": ["Masukkan PIN 6 digit", "Masukkan PIN untuk membuka kembali portofoliomu."],
  };
  document.getElementById("authTitle").textContent = titles[nextMode][0];
  document.getElementById("authSubtitle").textContent = titles[nextMode][1];
}
function closeAuthOverlay() {
  return setAuthOverlayOpen(false);
}
function readDemoAccount() {
  try { return JSON.parse(localStorage.getItem(AUTH_ACCOUNT_KEY) || "null"); }
  catch (error) { return null; }
}
function setAuthOverlayOpen(isOpen) {
  if (isOpen) {
    cancelOverlayExit(authOverlay);
    authOverlay.classList.remove("is-leaving");
    authOverlay.classList.add("show");
    authOverlay.setAttribute("aria-hidden", "false");
    setAuthGateLock(true);
    return Promise.resolve();
  }
  // Guard: app-shell tidak boleh terbuka tanpa flag login eksplisit di sesi ini.
  if (!isAuthSessionUnlocked()) {
    cancelOverlayExit(authOverlay);
    authOverlay.classList.remove("is-leaving");
    authOverlay.classList.add("show");
    authOverlay.setAttribute("aria-hidden", "false");
    setAuthGateLock(true);
    return Promise.resolve();
  }
  return closeOverlayAnimated(authOverlay).then(() => {
    if (!authOverlay.classList.contains("show")) setAuthGateLock(false);
  });
}
async function activateSupabaseUser(user, options = {}) {
  const { closeAuth = true } = options;
  setDataLoading(true);
  try {
  if (!user?.id) throw new Error("Sesi Supabase tidak memiliki ID user.");
  currentSupabaseUser = user;
  setCloudStatus("Memuat data akun…");
  const { data: remoteRows, error: transactionsError } = await supabaseClient
    .from("transactions")
    .select("id,user_id,cat,name,type,date,amount")
    .eq("user_id", user.id)
    .order("date", { ascending: true });
  if (transactionsError) throw transactionsError;
  let shouldMigrateLegacy = false;
  let migratedTransactionCount = 0;
  if (remoteRows?.length) {
    tx = remoteRows.map(transactionFromRow);
  } else {
    let canMigrateLegacy = false;
    try { canMigrateLegacy = !localStorage.getItem(LEGACY_MIGRATION_KEY) && (legacyTransactions.length > 0 || Boolean(legacyProfileUsername)); } catch (error) {}
    shouldMigrateLegacy = canMigrateLegacy;
    tx = canMigrateLegacy ? legacyTransactions.map((item) => ({ ...item, id: isUuid(item.id) ? item.id : createUuid() })) : [];
    if (canMigrateLegacy && tx.length) {
      const rows = tx.map(transactionToRow);
      const { error } = await supabaseClient.from("transactions").insert(rows);
      if (error) throw error;
      migratedTransactionCount = tx.length;
    }
  }
  const { data: profile, error: profileError } = await supabaseClient
    .from("profiles")
    .select("id,username,updated_at")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  let canMigrateLegacyProfile = false;
  canMigrateLegacyProfile = shouldMigrateLegacy && Boolean(legacyProfileUsername);
  profileUsername = String(profile?.username || user.user_metadata?.username || (canMigrateLegacyProfile ? legacyProfileUsername : "")).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  if (!profile || (canMigrateLegacyProfile && !profile.username)) {
    const { error } = await supabaseClient.from("profiles").upsert({ id: user.id, username: profileUsername });
    if (error) throw error;
  }
  let wasLegacyMigrated = false;
  try { wasLegacyMigrated = Boolean(localStorage.getItem(LEGACY_MIGRATION_KEY)); } catch (error) {}
  if (!wasLegacyMigrated && shouldMigrateLegacy) {
    try {
      localStorage.setItem(LEGACY_MIGRATION_KEY, user.id);
      localStorage.removeItem(KEY);
      localStorage.removeItem(PROFILE_KEY);
    } catch (error) {}
  }
  try {
    localStorage.setItem(scopedStorageKey(KEY, user.id), JSON.stringify(tx));
    localStorage.setItem(scopedStorageKey(PROFILE_KEY, user.id), profileUsername);
  } catch (error) {}
  updateProfileNameInput();
  updateProfileIdentity();
  if (closeAuth) setAuthOverlayOpen(false);
  if (migratedTransactionCount) {
    setCloudStatus(`${migratedTransactionCount} transaksi lokal lama dimigrasikan ke akun ini.`, "success");
  } else {
    setCloudStatus("");
  }
  } finally {
    setDataLoading(false);
  }
}
function setPendingPinContext(identity, context = {}) {
  pendingPinIdentity = identity;
  pendingPinSupabaseUser = context.supabaseUser || null;
  pendingPinLocalAccount = context.localAccount || null;
}
function clearPendingPinContext() {
  pendingPinIdentity = "";
  pendingPinSupabaseUser = null;
  pendingPinLocalAccount = null;
}
function stopPinCooldownTimer() {
  if (pinCooldownTimer) {
    window.clearInterval(pinCooldownTimer);
    pinCooldownTimer = null;
  }
}
function resetPinSetupForm() {
  if (!pinSetupForm) return;
  pinSetupInput.value = "";
  pinConfirmInput.value = "";
  pinSetupInput.disabled = false;
  pinConfirmInput.disabled = false;
  syncPinDots(pinSetupInput);
  syncPinDots(pinConfirmInput);
  setPinInputInvalid(pinSetupInput, false);
  setPinInputInvalid(pinConfirmInput, false);
  pinSetupForm.classList.remove("is-shake");
  setMorphButtonState(pinSetupSubmit, "idle");
}
function resetPinUnlockForm() {
  if (!pinUnlockForm) return;
  stopPinCooldownTimer();
  pinUnlockInput.value = "";
  pinUnlockInput.disabled = false;
  syncPinDots(pinUnlockInput);
  setPinInputInvalid(pinUnlockInput, false);
  pinUnlockForm.classList.remove("is-shake", "is-locked");
  if (pinCooldownText) {
    pinCooldownText.hidden = true;
    pinCooldownText.textContent = "";
  }
  setMorphButtonState(pinUnlockSubmit, "idle");
}
function refreshPinCooldownUI() {
  if (!pinUnlockForm || !pinCooldownText) return;
  const record = pendingPinIdentity ? readPinRecord(pendingPinIdentity) : null;
  const remaining = Math.max(0, (record?.lockedUntil || 0) - Date.now());
  if (remaining > 0) {
    pinCooldownText.hidden = false;
    pinCooldownText.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(remaining / 1000)} detik.`;
    pinUnlockForm.classList.add("is-locked");
    pinUnlockInput.disabled = true;
    if (!isPinUnlocking) pinUnlockSubmit.disabled = true;
    if (!pinCooldownTimer) pinCooldownTimer = window.setInterval(refreshPinCooldownUI, 250);
    return;
  }
  stopPinCooldownTimer();
  pinCooldownText.hidden = true;
  pinCooldownText.textContent = "";
  pinUnlockForm.classList.remove("is-locked");
  if (!isPinUnlocking) {
    pinUnlockInput.disabled = false;
    if (!pinUnlockSubmit?.classList.contains("is-morph-loading")
      && !pinUnlockSubmit?.classList.contains("is-morph-success")
      && !pinUnlockSubmit?.classList.contains("is-morph-error")) {
      pinUnlockSubmit.disabled = false;
    }
  }
}
function showPinSetup(identity, context = {}) {
  setPendingPinContext(identity, context);
  authModeTransitionLocked = false;
  setAuthMode("pin-setup");
  setAuthOverlayOpen(true);
  resetPinUnlockForm();
  resetPinSetupForm();
  clearAuthMessage();
  window.setTimeout(() => pinSetupInput?.focus(), 80);
}
function showPinUnlock(identity, context = {}) {
  setPendingPinContext(identity, context);
  authModeTransitionLocked = false;
  setAuthMode("pin-unlock");
  setAuthOverlayOpen(true);
  resetPinSetupForm();
  resetPinUnlockForm();
  clearAuthMessage();
  refreshPinCooldownUI();
  window.setTimeout(() => { if (!pinUnlockInput.disabled) pinUnlockInput.focus(); }, 80);
}
function applyLocalAccountProfile(account) {
  if (!account) return;
  if (account.name) {
    profileUsername = String(account.name).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
    try { localStorage.setItem(PROFILE_KEY, profileUsername); } catch (error) {}
  }
  updateProfileNameInput();
  updateProfileIdentity();
  const greetingEl = document.getElementById("greetingText");
  if (greetingEl) greetingEl.textContent = `Hai, ${profileUsername || "Investor"}`;
}
async function finishPinSuccess(button, toastMessage) {
  setMorphButtonState(button, "success");
  showToast(toastMessage, "success");
  await wait(650);
  markAuthSessionUnlocked();
  clearAuthMessage();
  await closeAuthOverlay();
  resetPinSetupForm();
  resetPinUnlockForm();
  clearPendingPinContext();
  showTab("portfolio", true);
}
async function handlePinReauthenticate(message = "Masukkan email dan password untuk masuk ulang.") {
  if (isPinUnlocking || isPinSettingUp) return;
  const identity = pendingPinIdentity;
  if (identity) removePinRecord(identity);
  stopPinCooldownTimer();
  clearLocalSession();
  clearAuthSessionUnlocked();
  const hadCloudUser = Boolean(currentSupabaseUser);
  currentSupabaseUser = null;
  if (supabaseClient && (hadCloudUser || pendingPinSupabaseUser)) {
    try { await supabaseClient.auth.signOut(); } catch (error) {}
  }
  clearPendingPinContext();
  if (supabaseClient) {
    tx = [];
    profileUsername = "";
    updateProfileNameInput();
    updateProfileIdentity();
    render();
    setCloudStatus("");
  }
  setAuthOverlayOpen(true);
  authModeTransitionLocked = false;
  setAuthMode("login");
  resetAuthGateForm();
  resetPinSetupForm();
  resetPinUnlockForm();
  clearAuthMessage();
  showAuthMessage(message, "info");
  window.setTimeout(() => (loginEmailInput.value ? loginPasswordInput : loginEmailInput).focus(), 80);
}
async function signOutFromApp() {
  clearAuthSessionUnlocked();
  stopPinCooldownTimer();
  clearPendingPinContext();
  if (supabaseClient) {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
  } else {
    clearLocalSession();
    resetPinSetupForm();
    resetPinUnlockForm();
    setAuthOverlayOpen(true);
    authModeTransitionLocked = false;
    setAuthMode("login");
    resetAuthGateForm();
    clearAuthMessage();
    window.setTimeout(() => (loginEmailInput.value ? loginPasswordInput : loginEmailInput).focus(), 80);
    return;
  }
  currentSupabaseUser = null;
  tx = [];
  profileUsername = "";
  updateProfileNameInput();
  updateProfileIdentity();
  render();
  setAuthOverlayOpen(true);
  authModeTransitionLocked = false;
  setAuthMode("login");
  resetAuthGateForm();
  resetPinSetupForm();
  resetPinUnlockForm();
  setCloudStatus("");
}
document.querySelectorAll("[data-auth-mode]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authMode)));
document.querySelectorAll("[data-auth-view]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authView)));
setAuthMode("login");
setAuthGateLock(authOverlay.classList.contains("show"));
document.querySelectorAll("[data-password-target]").forEach((button) => button.addEventListener("click", () => {
  const input = document.getElementById(button.dataset.passwordTarget);
  const visible = input.type === "password";
  input.type = visible ? "text" : "password";
  button.setAttribute("aria-label", visible ? "Sembunyikan password" : "Tampilkan password");
}));
initMorphButton(loginSubmitButton);
setMorphButtonState(loginSubmitButton, "idle");
[loginEmailInput, loginPasswordInput].forEach((input) => input.addEventListener("input", () => {
  setAuthFieldInvalid(input, false);
  const box = document.getElementById("authMessage");
  if (!isLoggingIn && box.dataset.kind === "error") clearAuthMessage();
}));
function validateLoginFields() {
  const email = loginEmailInput.value.trim().toLowerCase();
  const password = loginPasswordInput.value;
  setAuthFieldInvalid(loginEmailInput, false);
  setAuthFieldInvalid(loginPasswordInput, false);
  if (!email) {
    setAuthFieldInvalid(loginEmailInput, true);
    showAuthMessage("Email wajib diisi.", "error");
    loginEmailInput.focus();
    return null;
  }
  if (!AUTH_EMAIL_PATTERN.test(email)) {
    setAuthFieldInvalid(loginEmailInput, true);
    showAuthMessage("Format email belum valid. Contoh: nama@email.com", "error");
    loginEmailInput.focus();
    return null;
  }
  if (!password.trim()) {
    setAuthFieldInvalid(loginPasswordInput, true);
    showAuthMessage("Password wajib diisi.", "error");
    loginPasswordInput.focus();
    return null;
  }
  return { email, password };
}
loginForm.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && isLoggingIn) event.preventDefault();
});
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isLoggingIn) return;
  clearAuthMessage();
  const credentials = validateLoginFields();
  if (!credentials) return;
  const { email, password } = credentials;
  isLoggingIn = true;
  setMorphButtonState(loginSubmitButton, "loading", "Memeriksa...");
  try {
    const startedAt = performance.now();
    let pinIdentity = "";
    let pinContext = null;
    if (supabaseClient) {
      showAuthMessage("Sedang masuk…");
      let data, error;
      try { ({ data, error } = await supabaseClient.auth.signInWithPassword({ email, password })); }
      catch (requestError) { throw new Error(`Koneksi Supabase gagal: ${requestError.message}`); }
      if (error) throw new Error(error.message);
      if (document.getElementById("rememberMe").checked) {
        try { localStorage.setItem(AUTH_EMAIL_KEY, email); } catch (storageError) {}
      } else {
        try { localStorage.removeItem(AUTH_EMAIL_KEY); } catch (storageError) {}
      }
      pinIdentity = supabaseIdentity(data.user);
      pinContext = { supabaseUser: data.user };
      if (!readPinRecord(pinIdentity)) {
        const elapsed = performance.now() - startedAt;
        if (elapsed < 260) await wait(260 - elapsed);
        clearAuthMessage();
        setMorphButtonState(loginSubmitButton, "success");
        showToast("Berhasil masuk. Buat PIN 6 digit.", "success");
        await wait(650);
        loginPasswordInput.value = "";
        setAuthFieldInvalid(loginEmailInput, false);
        setAuthFieldInvalid(loginPasswordInput, false);
        setMorphButtonState(loginSubmitButton, "idle");
        showPinSetup(pinIdentity, pinContext);
        return;
      }
      try { await activateSupabaseUser(data.user, { closeAuth: false }); }
      catch (syncError) { throw new Error(`Berhasil autentikasi, tetapi data akun gagal dimuat: ${syncError.message}`); }
    } else {
      const account = readDemoAccount();
      const accountEmail = String(account?.email || "").trim().toLowerCase();
      if (!account || accountEmail !== email) throw new Error("Email ini belum terdaftar di demo lokal. Silakan daftar terlebih dahulu.");
      const passwordHash = await hashDemoPassword(password);
      if (account.passwordHash) {
        if (passwordHash !== account.passwordHash) throw new Error("Password salah. Periksa kembali lalu coba lagi.");
      } else {
        try { localStorage.setItem(AUTH_ACCOUNT_KEY, JSON.stringify({ ...account, passwordHash })); } catch (error) {}
      }
      if (document.getElementById("rememberMe").checked) {
        try { localStorage.setItem(AUTH_EMAIL_KEY, email); } catch (error) {}
      } else {
        try { localStorage.removeItem(AUTH_EMAIL_KEY); } catch (error) {}
      }
      writeLocalSession(account);
      pinIdentity = localIdentity(email);
      pinContext = { localAccount: account };
      if (!readPinRecord(pinIdentity)) {
        const elapsed = performance.now() - startedAt;
        if (elapsed < 260) await wait(260 - elapsed);
        clearAuthMessage();
        setMorphButtonState(loginSubmitButton, "success");
        showToast("Berhasil masuk. Buat PIN 6 digit.", "success");
        await wait(650);
        loginPasswordInput.value = "";
        setAuthFieldInvalid(loginEmailInput, false);
        setAuthFieldInvalid(loginPasswordInput, false);
        setMorphButtonState(loginSubmitButton, "idle");
        showPinSetup(pinIdentity, pinContext);
        return;
      }
      applyLocalAccountProfile(account);
    }
    markAuthSessionUnlocked();
    const elapsed = performance.now() - startedAt;
    if (elapsed < 260) await wait(260 - elapsed);
    clearAuthMessage();
    setMorphButtonState(loginSubmitButton, "success");
    showToast("Berhasil masuk", "success");
    await wait(900);
    loginPasswordInput.value = "";
    setAuthFieldInvalid(loginEmailInput, false);
    setAuthFieldInvalid(loginPasswordInput, false);
    await closeAuthOverlay();
    showTab("portfolio", true);
  } catch (error) {
    const message = error?.message || "Gagal masuk. Silakan coba lagi.";
    setMorphButtonState(loginSubmitButton, "error");
    showAuthMessage(message, "error");
    showToast(message, "error");
    await wait(1250);
    setMorphButtonState(loginSubmitButton, "idle");
    loginPasswordInput.focus();
  } finally {
    isLoggingIn = false;
    if (loginSubmitButton?.disabled) setMorphButtonState(loginSubmitButton, "idle");
  }
});
document.getElementById("signupForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearAuthMessage();
  const email = signupEmailInput.value.trim().toLowerCase();
  const name = signupNameInput.value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  const password = signupPasswordInput.value;
  setAuthFieldInvalid(signupEmailInput, false);
  setAuthFieldInvalid(signupPasswordInput, false);
  if (!email) {
    setAuthFieldInvalid(signupEmailInput, true);
    showAuthMessage("Email wajib diisi.", "error");
    signupEmailInput.focus();
    return;
  }
  if (!AUTH_EMAIL_PATTERN.test(email)) {
    setAuthFieldInvalid(signupEmailInput, true);
    showAuthMessage("Format email belum valid. Contoh: nama@email.com", "error");
    signupEmailInput.focus();
    return;
  }
  if (!password.trim()) {
    setAuthFieldInvalid(signupPasswordInput, true);
    showAuthMessage("Password wajib diisi.", "error");
    signupPasswordInput.focus();
    return;
  }
  if (password.length < 6) {
    setAuthFieldInvalid(signupPasswordInput, true);
    showAuthMessage("Password minimal 6 karakter.", "error");
    signupPasswordInput.focus();
    return;
  }
  if (supabaseClient) {
    showAuthMessage("Sedang membuat akun…");
    let data, error;
    try {
      ({ data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { username: name } },
      }));
    } catch (requestError) { return showAuthMessage(`Koneksi Supabase gagal: ${requestError.message}`, "error"); }
    if (error) return showAuthMessage(error.message, "error");
    loginEmailInput.value = email;
    if (data.session && data.user) {
      const identity = supabaseIdentity(data.user);
      if (!readPinRecord(identity)) {
        clearAuthMessage();
        showPinSetup(identity, { supabaseUser: data.user });
      } else {
        try {
          await activateSupabaseUser(data.user, { closeAuth: false });
          markAuthSessionUnlocked();
          await closeAuthOverlay();
          showTab("portfolio", true);
        } catch (syncError) {
          showAuthMessage(`Akun dibuat, tetapi data profil gagal dimuat: ${syncError.message}`, "error");
        }
      }
    } else {
      authModeTransitionLocked = false;
      setAuthMode("login");
      showAuthMessage("Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.", "success");
    }
    return;
  }
  if (String(readDemoAccount()?.email || "").trim().toLowerCase() === email) return showAuthMessage("Email ini sudah terdaftar. Silakan masuk.", "error");
  const passwordHash = await hashDemoPassword(password);
  try { localStorage.setItem(AUTH_ACCOUNT_KEY, JSON.stringify({ email, name, passwordHash })); }
  catch (error) { return showAuthMessage("Akun demo tidak bisa disimpan di browser ini.", "error"); }
  loginEmailInput.value = email;
  document.getElementById("rememberMe").checked = false;
  loginPasswordInput.value = "";
  setAuthFieldInvalid(loginEmailInput, false);
  setAuthFieldInvalid(loginPasswordInput, false);
  authModeTransitionLocked = false;
  setAuthMode("login");
  showAuthMessage("Akun demo dibuat. Masukkan password lalu klik Masuk.", "success");
  loginPasswordInput.focus();
});
document.getElementById("forgotForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearAuthMessage();
  const email = forgotEmailInput.value.trim().toLowerCase();
  setAuthFieldInvalid(forgotEmailInput, false);
  if (!email) {
    setAuthFieldInvalid(forgotEmailInput, true);
    showAuthMessage("Email wajib diisi.", "error");
    forgotEmailInput.focus();
    return;
  }
  if (!AUTH_EMAIL_PATTERN.test(email)) {
    setAuthFieldInvalid(forgotEmailInput, true);
    showAuthMessage("Format email belum valid. Contoh: nama@email.com", "error");
    forgotEmailInput.focus();
    return;
  }
  if (supabaseClient) {
    showAuthMessage("Mengirim tautan reset…");
    let error;
    try { ({ error } = await supabaseClient.auth.resetPasswordForEmail(email)); }
    catch (requestError) { return showAuthMessage(`Koneksi Supabase gagal: ${requestError.message}`, "error"); }
    if (error) return showAuthMessage(error.message, "error");
    return showAuthMessage("Jika email terdaftar, tautan reset sudah diminta.", "success");
  }
  showAuthMessage("Jika email terdaftar, tautan reset akan dikirim. Dalam mode demo, email tidak benar-benar dikirim.", "success");
});
[pinSetupInput, pinConfirmInput, pinUnlockInput].forEach((input) => {
  input.addEventListener("input", () => {
    syncPinDots(input);
    setPinInputInvalid(input, false);
    const box = document.getElementById("authMessage");
    if (box.dataset.kind === "error" && !isPinSettingUp && !isPinUnlocking) clearAuthMessage();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (isPinSettingUp || isPinUnlocking)) event.preventDefault();
  });
});
pinSetupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isPinSettingUp) return;
  clearAuthMessage();
  const pin = pinSetupInput.value.replace(/\D/g, "");
  const confirmPin = pinConfirmInput.value.replace(/\D/g, "");
  setPinInputInvalid(pinSetupInput, false);
  setPinInputInvalid(pinConfirmInput, false);
  if (!/^\d{6}$/.test(pin)) {
    setPinInputInvalid(pinSetupInput, true);
    showAuthMessage("PIN harus 6 digit angka.", "error");
    pinSetupInput.focus();
    return;
  }
  if (pin !== confirmPin) {
    setPinInputInvalid(pinConfirmInput, true);
    showAuthMessage("Konfirmasi PIN belum sama. Ketik ulang 6 digit yang sama.", "error");
    shakePinForm(pinSetupForm);
    pinConfirmInput.focus();
    pinConfirmInput.select?.();
    return;
  }
  const identity = pendingPinIdentity;
  if (!identity) {
    showAuthMessage("Sesi login tidak ditemukan. Silakan masuk ulang.", "error");
    return;
  }
  isPinSettingUp = true;
  setMorphButtonState(pinSetupSubmit, "loading", "Menyimpan PIN...");
  try {
    const startedAt = performance.now();
    const record = await createPinRecord(pin);
    if (pendingPinSupabaseUser && supabaseClient) {
      try { await activateSupabaseUser(pendingPinSupabaseUser, { closeAuth: false }); }
      catch (syncError) { throw new Error(`PIN belum tersimpan. Data akun gagal dimuat: ${syncError.message}`); }
    } else if (pendingPinLocalAccount) {
      applyLocalAccountProfile(pendingPinLocalAccount);
    }
    if (!savePinRecord(identity, record)) throw new Error("PIN tidak bisa disimpan di browser ini.");
    const elapsed = performance.now() - startedAt;
    if (elapsed < 260) await wait(260 - elapsed);
    pinSetupInput.value = "";
    pinConfirmInput.value = "";
    syncPinDots(pinSetupInput);
    syncPinDots(pinConfirmInput);
    setPinInputInvalid(pinSetupInput, false);
    setPinInputInvalid(pinConfirmInput, false);
    await finishPinSuccess(pinSetupSubmit, "PIN 6 digit tersimpan");
  } catch (error) {
    const message = error?.message || "PIN gagal disimpan. Silakan coba lagi.";
    setMorphButtonState(pinSetupSubmit, "error");
    shakePinForm(pinSetupForm);
    showAuthMessage(message, "error");
    await wait(1100);
    setMorphButtonState(pinSetupSubmit, "idle");
    pinSetupInput.focus();
  } finally {
    isPinSettingUp = false;
    if (pinSetupSubmit?.disabled) setMorphButtonState(pinSetupSubmit, "idle");
  }
});
pinUnlockForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isPinUnlocking) return;
  clearAuthMessage();
  const pin = pinUnlockInput.value.replace(/\D/g, "");
  setPinInputInvalid(pinUnlockInput, false);
  if (!/^\d{6}$/.test(pin)) {
    setPinInputInvalid(pinUnlockInput, true);
    showAuthMessage("PIN harus 6 digit angka.", "error");
    pinUnlockInput.focus();
    pinUnlockInput.select?.();
    return;
  }
  const identity = pendingPinIdentity;
  const existingRecord = identity ? readPinRecord(identity) : null;
  if (!identity) {
    showAuthMessage("Sesi login tidak ditemukan. Silakan masuk ulang.", "error");
    return;
  }
  if (!existingRecord) {
    showPinSetup(identity, { supabaseUser: pendingPinSupabaseUser, localAccount: pendingPinLocalAccount });
    return;
  }
  const lockRemaining = Math.max(0, (existingRecord.lockedUntil || 0) - Date.now());
  if (lockRemaining > 0) {
    refreshPinCooldownUI();
    showAuthMessage(`Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(lockRemaining / 1000)} detik.`, "error");
    return;
  }
  isPinUnlocking = true;
  setMorphButtonState(pinUnlockSubmit, "loading", "Memverifikasi PIN...");
  pinUnlockInput.disabled = true;
  try {
    const startedAt = performance.now();
    const isValid = await verifyPinRecord(existingRecord, pin);
    const elapsed = performance.now() - startedAt;
    if (elapsed < 260) await wait(260 - elapsed);
    if (!isValid) {
      existingRecord.failedAttempts = (Number(existingRecord.failedAttempts) || 0) + 1;
      let message = "";
      if (existingRecord.failedAttempts >= PIN_MAX_ATTEMPTS) {
        existingRecord.failedAttempts = 0;
        existingRecord.lockedUntil = Date.now() + PIN_LOCKOUT_MS;
        savePinRecord(identity, existingRecord);
        message = `PIN salah. Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(PIN_LOCKOUT_MS / 1000)} detik.`;
      } else {
        savePinRecord(identity, existingRecord);
        message = `PIN salah. Sisa percobaan ${PIN_MAX_ATTEMPTS - existingRecord.failedAttempts}.`;
      }
      setPinInputInvalid(pinUnlockInput, true);
      setMorphButtonState(pinUnlockSubmit, "error");
      shakePinForm(pinUnlockForm);
      showAuthMessage(message, "error");
      await wait(1100);
      pinUnlockInput.value = "";
      syncPinDots(pinUnlockInput);
      setPinInputInvalid(pinUnlockInput, false);
      pinUnlockInput.disabled = false;
      setMorphButtonState(pinUnlockSubmit, "idle");
      refreshPinCooldownUI();
      if (!pinUnlockInput.disabled) pinUnlockInput.focus();
      return;
    }
    existingRecord.failedAttempts = 0;
    existingRecord.lockedUntil = 0;
    savePinRecord(identity, existingRecord);
    if (pendingPinSupabaseUser && supabaseClient && !currentSupabaseUser) {
      try { await activateSupabaseUser(pendingPinSupabaseUser, { closeAuth: false }); }
      catch (syncError) {
        setMorphButtonState(pinUnlockSubmit, "error");
        showAuthMessage(`PIN benar, tetapi data akun gagal dimuat: ${syncError.message}`, "error");
        await wait(1100);
        pinUnlockInput.value = "";
        syncPinDots(pinUnlockInput);
        pinUnlockInput.disabled = false;
        setMorphButtonState(pinUnlockSubmit, "idle");
        pinUnlockInput.focus();
        return;
      }
    } else if (pendingPinLocalAccount) {
      applyLocalAccountProfile(pendingPinLocalAccount);
    }
    pinUnlockInput.value = "";
    syncPinDots(pinUnlockInput);
    await finishPinSuccess(pinUnlockSubmit, "Berhasil membuka kunci");
  } catch (error) {
    const message = error?.message || "Verifikasi PIN gagal. Silakan coba lagi.";
    setMorphButtonState(pinUnlockSubmit, "error");
    shakePinForm(pinUnlockForm);
    showAuthMessage(message, "error");
    await wait(1100);
    pinUnlockInput.disabled = false;
    setMorphButtonState(pinUnlockSubmit, "idle");
    refreshPinCooldownUI();
    if (!pinUnlockInput.disabled) pinUnlockInput.focus();
  } finally {
    isPinUnlocking = false;
    if (!pinUnlockForm?.classList.contains("is-locked") && pinUnlockSubmit?.disabled) {
      setMorphButtonState(pinUnlockSubmit, "idle");
    }
  }
});
document.getElementById("forgotPinBtn")?.addEventListener("click", () => {
  void handlePinReauthenticate("Masukkan email dan password untuk masuk ulang. Buat PIN baru setelah berhasil masuk.");
});
document.getElementById("pinSetupReauthBtn")?.addEventListener("click", () => {
  void handlePinReauthenticate("Masukkan email dan password untuk masuk ulang.");
});
[signupEmailInput, signupPasswordInput, forgotEmailInput].forEach((input) => input.addEventListener("input", () => {
  setAuthFieldInvalid(input, false);
  const box = document.getElementById("authMessage");
  if (box.dataset.kind === "error") clearAuthMessage();
}));
try {
  const rememberedEmail = localStorage.getItem(AUTH_EMAIL_KEY);
  if (rememberedEmail) {
    document.getElementById("loginEmail").value = rememberedEmail;
    document.getElementById("rememberMe").checked = true;
  }
} catch (error) {}

document.getElementById("logoutBtn").addEventListener("click", async () => {
  try { await signOutFromApp(); }
  catch (error) { setCloudStatus(`Keluar gagal: ${error.message}`, "error"); }
});
function handleCloudSignOut() {
  clearAuthSessionUnlocked();
  stopPinCooldownTimer();
  clearPendingPinContext();
  currentSupabaseUser = null;
  tx = [];
  profileUsername = "";
  updateProfileNameInput();
  updateProfileIdentity();
  render();
  setAuthOverlayOpen(true);
  authModeTransitionLocked = false;
  setAuthMode("login");
  resetAuthGateForm();
  resetPinSetupForm();
  resetPinUnlockForm();
  clearAuthMessage();
  window.setTimeout(() => (loginEmailInput.value ? loginPasswordInput : loginEmailInput).focus(), 80);
  setCloudStatus("");
}
async function initializeSupabaseSession() {
  // Selalu mulai dari gate terkunci; PIN tidak boleh di-bypass lewat sessionStorage.
  clearAuthSessionUnlocked();
  setAuthOverlayOpen(true);
  setAuthGateLock(true);
  if (!supabaseClient) {
    const localSession = readLocalSession();
    if (localSession) {
      const identity = localIdentity(localSession.email);
      if (readPinRecord(identity)) showPinUnlock(identity, { localAccount: localSession.account });
      else showPinSetup(identity, { localAccount: localSession.account });
      return;
    }
    setAuthOverlayOpen(true);
    authModeTransitionLocked = false;
    setAuthMode("login");
    if (supabaseSettingsProvided) showAuthMessage("Library Supabase gagal dimuat dari CDN. Periksa koneksi browser.", "error");
    return;
  }
  setDataLoading(true);
  try {
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearAuthSessionUnlocked();
        if (currentSupabaseUser) handleCloudSignOut();
      }
      if (event === "SIGNED_IN" && currentSupabaseUser && session?.user?.id && session.user.id !== currentSupabaseUser.id) {
        void activateSupabaseUser(session.user).catch((syncError) => showAuthMessage(`Data akun gagal dimuat: ${syncError.message}`, "error"));
      }
    });
    let data, error;
    try { ({ data, error } = await supabaseClient.auth.getSession()); }
    catch (requestError) {
      setAuthOverlayOpen(true);
      showAuthMessage(`Sesi Supabase gagal dibaca: ${requestError.message}`, "error");
      return;
    }
    if (error) {
      setAuthOverlayOpen(true);
      showAuthMessage(`Sesi Supabase gagal dibaca: ${error.message}`, "error");
      return;
    }
    if (!data.session?.user) {
      tx = [];
      currentSupabaseUser = null;
      setAuthOverlayOpen(true);
      authModeTransitionLocked = false;
      setAuthMode("login");
      return;
    }
    // Sesi Supabase aktif: jangan panggil activateSupabaseUser sebelum PIN terverifikasi.
    const identity = supabaseIdentity(data.session.user);
    currentSupabaseUser = null;
    tx = [];
    if (readPinRecord(identity)) showPinUnlock(identity, { supabaseUser: data.session.user });
    else showPinSetup(identity, { supabaseUser: data.session.user });
  } finally {
    setDataLoading(false);
  }
}
void initializeSupabaseSession();












