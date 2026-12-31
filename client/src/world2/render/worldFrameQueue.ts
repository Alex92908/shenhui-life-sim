/** Optional shared timing for progressive world builders. */
export interface WorldFrameCallbacks {
  request: (callback: FrameRequestCallback) => number;
  cancel: (id: number) => void;
}

export const browserFrameCallbacks: WorldFrameCallbacks = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

/** Run at most one background slice on a frame selected by the game loop. */
export function createWorldFrameQueue() {
  const pending = new Map<number, { name: string; street: boolean; callback: FrameRequestCallback }>();
  const tasks: Record<string, { runs: number; maxMs: number; overruns: number }> = {};
  let nextId = 0;
  let preferStreet = true;
  let disposed = false;
  return {
    get pending() { return pending.size; },
    forTask(name: string, street = false): WorldFrameCallbacks {
      return {
        request(callback) {
          if (disposed) return 0;
          const id = ++nextId;
          pending.set(id, { name, street, callback });
          return id;
        },
        cancel(id) { pending.delete(id); },
      };
    },
    run(nowMs: number) {
      // Reserve alternate slices for missing street geometry. Always
      // return to FIFO so a dense city cannot starve navigation or terrain.
      let next = pending.entries().next().value;
      if (preferStreet) {
        for (const entry of pending) {
          if (entry[1].street) { next = entry; break; }
        }
      }
      preferStreet = !preferStreet;
      if (!next) return 0;
      const [id, job] = next;
      pending.delete(id);
      const started = performance.now();
      try {
        job.callback(nowMs);
      } finally {
        const ms = performance.now() - started;
        const stats = tasks[job.name] ??= { runs: 0, maxMs: 0, overruns: 0 };
        stats.runs++;
        stats.maxMs = Math.max(stats.maxMs, ms);
        if (ms > 4) stats.overruns++;
      }
      return 1;
    },
    stats() { return { pending: pending.size, tasks: structuredClone(tasks) }; },
    dispose() {
      disposed = true;
      pending.clear();
    },
  };
}
