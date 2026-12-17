import fs from 'node:fs/promises';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';
const chrome = await launch({
  chromePath:
    process.env.CHROME_PATH ||
    (process.platform === 'win32'
      ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
      : undefined),
  chromeFlags: ['--headless', '--no-sandbox', '--disable-gpu'],
});
try {
  const run = await lighthouse(process.env.AUDIT_URL || 'http://127.0.0.1:3002', {
    port: chrome.port,
    output: ['html', 'json'],
    onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
    logLevel: 'error',
  });
  if (!run) throw new Error('No audit result');
  await fs.mkdir('.reports', { recursive: true });
  await fs.writeFile('.reports/lighthouse.html', run.report[0]);
  await fs.writeFile('.reports/lighthouse.json', run.report[1]);
  const scores = Object.fromEntries(
    Object.entries(run.lhr.categories).map(([k, v]) => [k, Math.round(v.score * 100)]),
  );
  console.log(
    JSON.stringify(
      {
        scores,
        metrics: {
          LCP: run.lhr.audits['largest-contentful-paint'].displayValue,
          CLS: run.lhr.audits['cumulative-layout-shift'].displayValue,
          TBT: run.lhr.audits['total-blocking-time'].displayValue,
        },
      },
      null,
      2,
    ),
  );
  if (scores.performance < 90) process.exitCode = 1;
} finally {
  await chrome.kill();
}
