/** Lets at most `max` jobs run at once; the rest wait their turn. */
export function createLimiter(max) {
  let running = 0;
  const waiting = [];
  return async function limit(fn) {
    if (running >= max) await new Promise((r) => waiting.push(r));
    running += 1;
    try {
      return await fn();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}
