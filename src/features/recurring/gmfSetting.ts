/** 4×1000 estimate in Análisis (propuesta 7): off by default, kept on this device. */
const KEY = 'stepup.gmf';

export function gmfOn(): boolean {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}

export function setGmf(on: boolean): void {
  try { if (on) localStorage.setItem(KEY, 'on'); else localStorage.removeItem(KEY); } catch { /* stays off */ }
}
