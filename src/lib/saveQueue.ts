interface Job<T> {
  value: T;
  save: (value: T) => Promise<unknown>;
  onFail: (confirmed: T, error: unknown) => void;
}

export class SaveQueue<T> {
  #waiting = new Map<string, Job<T> | undefined>();
  #pushes = 0;
  #onIdle: (() => void)[] = [];

  push(key: string, confirmed: T, job: Job<T>) {
    this.#pushes += 1;
    if (this.#waiting.has(key)) this.#waiting.set(key, job);
    else void this.#run(key, confirmed, job);
  }

  async read<R>(load: () => Promise<R>): Promise<R> {
    for (;;) {
      if (this.#waiting.size > 0)
        await new Promise<void>((resolve) => {
          this.#onIdle.push(resolve);
        });
      const pushes = this.#pushes;
      const result = await load();
      if (pushes === this.#pushes) return result;
    }
  }

  async #run(key: string, confirmed: T, first: Job<T>) {
    let saved = confirmed;
    for (let job: Job<T> | undefined = first; job; job = this.#waiting.get(key)) {
      this.#waiting.set(key, undefined);
      try {
        await job.save(job.value);
        saved = job.value;
      } catch (error) {
        if (!this.#waiting.get(key)) job.onFail(saved, error);
      }
    }
    this.#waiting.delete(key);
    if (this.#waiting.size === 0) for (const resolve of this.#onIdle.splice(0)) resolve();
  }
}
