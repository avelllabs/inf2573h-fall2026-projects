/** Validate the evaluation before any provider call. Invalid filters or concurrency must never report 0/0 as success. */
export function evalOptions(args, env = process.env) {
  const values = {}; const supported = new Set(['only', 'category', 'date', 'concurrency', 'out']);
  for (let index = 0; index < args.length; index++) {
    const name = args[index].replace(/^--/, '');
    if (args[index] === '--mock') { values.mock = true; continue; }
    if (!args[index].startsWith('--') || !supported.has(name)) throw new Error(`Unknown option: ${args[index]}`);
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`--${name} requires a value.`);
    values[name] = value;
  }
  const today = values.date ?? new Date().toISOString().slice(0, 10);
  const parsed = new Date(today + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== today) throw new Error('--date must be a real YYYY-MM-DD calendar date.');
  const concurrency = Number(values.concurrency ?? 3);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 6) throw new Error('--concurrency must be an integer from 1 to 6.');
  const list = value => value === undefined ? null : value.split(',').map(entry => entry.trim()).filter(Boolean);
  const only = list(values.only), categories = list(values.category);
  if (only?.length === 0 || categories?.length === 0) throw new Error('Scenario and category filters cannot be empty.');
  // Prices are optional because hard-coded rates become stale; the report always records actual token usage.
  const hasPricing = env.COACH_EVAL_PRICE_IN !== undefined || env.COACH_EVAL_PRICE_OUT !== undefined;
  const priceIn = Number(env.COACH_EVAL_PRICE_IN), priceOut = Number(env.COACH_EVAL_PRICE_OUT);
  if (hasPricing && (![priceIn, priceOut].every(value => Number.isFinite(value) && value >= 0))) throw new Error('Set both COACH_EVAL_PRICE_IN and COACH_EVAL_PRICE_OUT to nonnegative per-1M-token rates.');
  return { mock: values.mock ?? false, only, categories, today, concurrency, out: values.out ?? 'coach-eval-results',
    priceIn: hasPricing ? priceIn : null, priceOut: hasPricing ? priceOut : null };
}
