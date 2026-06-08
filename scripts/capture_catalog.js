const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const CDP_URL = process.env.CHROME_CDP_URL || 'http://localhost:9222';
const COURSE_URL = process.env.COURSE_URL;
const PART_LABEL = process.env.PART_LABEL;
const CATALOG_DIR = path.resolve(process.env.CATALOG_DIR || 'jobs/catalog');
const CATALOG_JSON = path.resolve(process.env.CATALOG_JSON || path.join(CATALOG_DIR, 'catalog.json'));

if (!COURSE_URL || !PART_LABEL) {
  throw new Error('Set COURSE_URL and PART_LABEL first. See examples/env.example.ps1.');
}

function clean(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

(async () => {
  fs.mkdirSync(CATALOG_DIR, { recursive: true });
  const browser = await chromium.connectOverCDP(CDP_URL);
  const contexts = browser.contexts();
  const page = contexts.flatMap((c) => c.pages()).find((p) => p.url().includes('xiaoe') || p.url().includes('xiaoeknow'))
    || contexts[0]?.pages()[0];
  if (!page) throw new Error('No Chrome page found. Start Chrome with scripts/launch_chrome_debug.ps1 first.');

  const apiBodies = [];
  page.on('response', async (response) => {
    const url = response.url();
    const contentType = response.headers()['content-type'] || '';
    if (!/application\/json/i.test(contentType)) return;
    if (!/catalog|resource|course|e_course|sub_course/i.test(url)) return;
    try {
      const text = await response.text();
      apiBodies.push({ status: response.status(), url, text });
    } catch (error) {
      apiBodies.push({ status: response.status(), url, error: error.message });
    }
  });

  await page.bringToFront();
  if (!page.url().includes(new URL(COURSE_URL).hostname)) {
    await page.goto(COURSE_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  }
  await page.waitForTimeout(2000);

  const target = await page.evaluate((label) => {
    const all = Array.from(document.querySelectorAll('div,span,section,a'));
    const el = all.find((node) => clean(node.innerText || node.textContent).startsWith(label));
    if (!el) return { ok: false, reason: `${label} element not found` };
    el.scrollIntoView({ block: 'center' });
    const rect = el.getBoundingClientRect();
    return {
      ok: true,
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
      text: clean(el.innerText || el.textContent).slice(0, 200),
    };

    function clean(text) {
      return (text || '').replace(/\s+/g, ' ').trim();
    }
  }, PART_LABEL);

  console.log(`PART_TARGET ${JSON.stringify(target)}`);
  if (target.ok) {
    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(4500);
  }
  for (let i = 0; i < 8; i += 1) {
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(600);
  }

  const pageState = await page.evaluate((label) => ({
    url: location.href,
    title: document.title,
    label,
    bodyText: (document.body?.innerText || '').slice(0, 30000),
  }), PART_LABEL);
  fs.writeFileSync(path.join(CATALOG_DIR, 'page-state.json'), JSON.stringify(pageState, null, 2), 'utf8');
  fs.writeFileSync(path.join(CATALOG_DIR, 'responses.json'), JSON.stringify(apiBodies.map((entry) => ({
    status: entry.status,
    url: entry.url,
    length: entry.text ? entry.text.length : 0,
    error: entry.error,
  })), null, 2), 'utf8');

  const catalog = apiBodies
    .map((entry) => {
      try {
        return JSON.parse(entry.text);
      } catch {
        return null;
      }
    })
    .find((data) => Array.isArray(data?.data?.list) && data.data.list.some((item) => item.resource_id && item.jump_url));

  if (!catalog) {
    throw new Error('No usable catalog API response found. Confirm the part is expanded and the page is authorized.');
  }
  fs.writeFileSync(CATALOG_JSON, JSON.stringify(catalog, null, 2), 'utf8');
  console.log(JSON.stringify({ catalog: CATALOG_JSON, items: catalog.data.list.length }, null, 2));
  await browser.close();
})();

