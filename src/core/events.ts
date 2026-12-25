/** Minimal typed event emitter. */
export class Emitter<M extends object> {
  private map = new Map<keyof M, Set<(p: never) => void>>();
  on<K extends keyof M>(k: K, fn: (p: M[K]) => void): () => void {
    let s = this.map.get(k);
    if (!s) this.map.set(k, (s = new Set()));
    s.add(fn as (p: never) => void);
    return () => { s.delete(fn as (p: never) => void); };
  }
  emit<K extends keyof M>(k: K, p: M[K]): void {
    this.map.get(k)?.forEach((fn) => (fn as (p: M[K]) => void)(p));
  }
}
