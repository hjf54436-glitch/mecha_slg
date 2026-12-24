const SCALE_KEY = 'iron_rust_slg_ui_scale_v1';

export function getDefaultUiScale(): number {
  if (typeof window === 'undefined') return 1.15;
  const w = window.innerWidth;
  if (w >= 2100) return 1.3;
  if (w >= 1650) return 1.2;
  if (w >= 1200) return 1.1;
  return 1.0;
}

export function loadUiScale(): number {
  try {
    const raw = localStorage.getItem(SCALE_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0.8 && n <= 1.65) return n;
    }
  } catch {
    // ignore
  }
  return getDefaultUiScale();
}

export function applyUiScale(scale: number): number {
  const clamped = Math.max(0.8, Math.min(1.6, Number(scale.toFixed(2))));
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--ui-scale', String(clamped));
  }
  try {
    localStorage.setItem(SCALE_KEY, String(clamped));
  } catch {
    // ignore
  }
  return clamped;
}
