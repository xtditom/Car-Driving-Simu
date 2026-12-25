/** Local storage that never throws. Private windows and full disks fall back to memory. */
const memory = new Map<string, string>();
let works: boolean | null = null;

function ok(): boolean {
  if (works !== null) return works;
  try { localStorage.setItem('merrow.probe', '1'); localStorage.removeItem('merrow.probe'); works = true; } catch { works = false; }
  return works;
}
export const store = {
  /** False when progress will be lost with the tab. */
  get lasting() { return ok(); },
  get(k: string): string | null { if (ok()) try { return localStorage.getItem(k); } catch { /* fall through */ } return memory.get(k) ?? null; },
  /** Returns false when it could not be written for good. */
  set(k: string, v: string): boolean { memory.set(k, v); if (ok()) try { localStorage.setItem(k, v); return true; } catch { return false; } return false; },
  remove(k: string) { memory.delete(k); if (ok()) try { localStorage.removeItem(k); } catch { /* nothing to do */ } },
  json(k: string): unknown { const t = this.get(k); if (!t) return null; try { return JSON.parse(t); } catch { return null; } },
};
