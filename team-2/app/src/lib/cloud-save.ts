// Keep writes ordered and coalesce rapid edits. Revision checks are enforced by PostgreSQL.
export class SaveQueue<T> {
  private pending: { value: T } | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(private revision: number, private write: (value: T, revision: number) => Promise<number>) {}

  get dirty() { return this.pending !== null || this.running !== null; }

  enqueue(value: T): Promise<void> {
    if (this.stopped) return Promise.reject(new Error("This garden is no longer open."));
    this.pending = { value };
    return this.flush();
  }

  flush(): Promise<void> {
    if (this.running) return this.running;
    if (this.stopped || !this.pending) return Promise.resolve();
    this.running = this.drain().finally(() => { this.running = null; });
    return this.running;
  }

  stop() { this.stopped = true; this.pending = null; }

  private async drain() {
    while (this.pending && !this.stopped) {
      const current = this.pending;
      this.pending = null;
      try {
        this.revision = await this.write(current.value, this.revision);
      } catch (error) {
        if (!this.stopped) this.pending ??= current;
        throw error;
      }
    }
  }
}
