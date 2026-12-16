export class SimpleRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxAttempts = 25,
    private readonly windowMs = 5 * 60 * 1000,
  ) {}

  check(key: string): boolean {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (existing.count >= this.maxAttempts) {
      return false;
    }
    existing.count += 1;
    return true;
  }
}
