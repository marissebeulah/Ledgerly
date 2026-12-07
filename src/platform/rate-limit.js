// env.AUTH_LIMITER: sign-in attempts per IP address and route, 20 a minute
// (what Cloudflare's rate limiter did). It counts in this server's memory, so
// with several server instances each one counts on its own; src/app.js's
// allowRequest limits add a second, per-account check.
export function createRateLimiter({ limit = 20, periodSeconds = 60 } = {}) {
  const windows = new Map();
  let lastSweep = Date.now();

  return {
    async limit({ key }) {
      const now = Date.now();
      if (now - lastSweep > periodSeconds * 1000) {
        for (const [entryKey, entry] of windows) {
          if (now - entry.start >= periodSeconds * 1000) windows.delete(entryKey);
        }
        lastSweep = now;
      }
      const entry = windows.get(key);
      if (!entry || now - entry.start >= periodSeconds * 1000) {
        windows.set(key, { start: now, count: 1 });
        return { success: true };
      }
      entry.count++;
      return { success: entry.count <= limit };
    }
  };
}
