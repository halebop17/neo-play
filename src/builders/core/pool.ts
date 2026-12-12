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
