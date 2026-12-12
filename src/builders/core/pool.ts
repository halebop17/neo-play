// A small worker pool: each job is posted as {id, ...job}; the worker answers {id, ...result} or {id, error}.

export function threads(max = 4): number {
  const n = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  return Math.max(1, Math.min(max, n - 1));
}

export async function runPool<J extends object, R>(opts: {
  jobs: J[];
  workers: number;
  spawn: () => Worker;
  /** what to transfer with a job (default nothing: the data is copied) */
  transfer?: (job: J) => Transferable[];
  onResult?: (index: number, result: R, done: number) => void;
}): Promise<R[]> {
  const { jobs, spawn, transfer, onResult } = opts;
  const results: R[] = new Array(jobs.length);
  const pool: Worker[] = [];
  let next = 0, done = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      if (!jobs.length) { resolve(); return; }
      const feed = (w: Worker) => {
        if (next >= jobs.length) return;
        const id = next++;
        w.postMessage({ id, ...jobs[id] }, transfer?.(jobs[id]) ?? []);
      };
      for (let i = 0; i < Math.min(opts.workers, jobs.length); i++) {
        const w = spawn();
        pool.push(w);
        w.onmessage = ({ data }) => {
          if (data.error) { reject(new Error(data.error)); return; }
          results[data.id] = data as R;
          done++;
          onResult?.(data.id, data as R, done);
          if (done === jobs.length) resolve();
          else feed(w);
        };
        w.onerror = (e) => reject(new Error(e.message || 'a worker failed'));
        feed(w);
      }
    });
  } finally {
    for (const w of pool) w.terminate();
  }
  return results;
}

/** A pool that takes jobs while it runs (run() returns that job's result); workers start when needed. close() ends them. */
export function createPool<J extends object, R>(opts: { workers: number; spawn: () => Worker }): { run(job: J, transfer?: Transferable[]): Promise<R>; close(): void } {
  type Task = { job: J; transfer: Transferable[]; resolve: (r: R) => void; reject: (e: Error) => void };
  const queue: Task[] = [];
  const idle: Worker[] = [], all: Worker[] = [];
  const busy = new Map<Worker, Task>();
  let closed = false;
  const pump = () => {
    while (queue.length && !closed) {
      let w = idle.pop();
      if (!w) {
        if (all.length >= opts.workers) return;
        w = opts.spawn();
        all.push(w);
        const me = w;
        w.onmessage = ({ data }) => {
          const t = busy.get(me)!;
          busy.delete(me);
          idle.push(me);
          if (data.error) t.reject(new Error(data.error));
          else t.resolve(data as R);
          pump();
        };
        w.onerror = (e) => {
          const t = busy.get(me);
          busy.delete(me);
          t?.reject(new Error(e.message || 'a worker failed'));
          for (const q of queue.splice(0)) q.reject(new Error(e.message || 'a worker failed'));
        };
      }
      const t = queue.shift()!;
      busy.set(w, t);
      w.postMessage({ id: 0, ...t.job }, t.transfer);
    }
  };
  return {
    run(job, transfer = []) {
      if (closed) return Promise.reject(new Error('pool closed'));
      return new Promise<R>((resolve, reject) => { queue.push({ job, transfer, resolve, reject }); pump(); });
    },
    close() {
      closed = true;
      for (const w of all) w.terminate();
      for (const t of [...queue.splice(0), ...busy.values()]) t.reject(new Error('pool closed'));
      busy.clear();
    },
  };
}
