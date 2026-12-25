/**
 * Holds the one YouTube session the server resolves streams with, and swaps it
 * when YouTube refuses it.
 *
 * A share of fresh sessions (roughly a third when measured) is refused the
 * audio of most songs, and stays refused for as long as it is used. Only a new
 * session helps. Replacements are shared by concurrent requests and limited per
 * time window, so a network that is refused altogether does not keep opening
 * sessions.
 */
export class StreamSession<T extends object> {
  private current: T | null = null;
  private opening: Promise<T> | null = null;
  private replacedAt: number[] = [];

  constructor(
    private readonly create: () => Promise<T>,
    private readonly maxReplacements = 6,
    private readonly windowMs = 5 * 60_000
  ) {}

  /** The session in use, opened on first call. */
  get(): Promise<T> {
    return this.current ? Promise.resolve(this.current) : this.open();
  }

  /**
   * A session to use instead of `refused`, or null when none may be opened now.
   * The refused one stays in use until its replacement is ready, because it
   * still plays some songs.
   */
  async replace(refused: T): Promise<T | null> {
    if (this.current && this.current !== refused) return this.current;

    if (!this.opening) {
      const now = Date.now();
      this.replacedAt = this.replacedAt.filter((at) => now - at < this.windowMs);
      if (this.replacedAt.length >= this.maxReplacements) return null;
      this.replacedAt.push(now);
    }

    try {
      return await this.open();
    } catch (error) {
      console.warn('[stream] could not open a new YouTube session:', error);
      return null;
    }
  }

  private open(): Promise<T> {
    this.opening ??= this.create()
      .then((session) => (this.current = session))
      .finally(() => {
        this.opening = null;
      });
    return this.opening;
  }
}
