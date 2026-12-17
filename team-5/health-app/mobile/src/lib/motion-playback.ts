/** One visible detail owns autoplay; opening another never resumes older players. */
export function createMotionPlayback() {
  let owner: symbol | null = null;
  const listeners = new Set<() => void>();
  function notify() { listeners.forEach(listener => listener()); }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    isActive(candidate: symbol) { return owner === candidate; },
    claim(candidate: symbol) { if (owner !== candidate) { owner = candidate; notify(); } },
    release(candidate: symbol) { if (owner === candidate) { owner = null; notify(); } },
  };
}
export const motionPlayback = createMotionPlayback();
