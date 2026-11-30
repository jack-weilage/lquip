// Tiny probe helper: launches Chromium once, runs pages, returns evaluated results.
const { chromium } = require('playwright');
let browser;
async function withPage(html, fn, opts = {}) {
  browser ??= await chromium.launch();
  const page = await browser.newPage({ viewport: { width: opts.width ?? 800, height: opts.height ?? 600 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type()==='warning') errors.push(m.text()); });
  await page.setContent(html);
  const out = await fn(page);
  await page.close();
  return out;
}
async function close() { if (browser) await browser.close(); browser = undefined; }
module.exports = { withPage, close };
