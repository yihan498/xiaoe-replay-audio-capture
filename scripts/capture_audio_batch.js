const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve('.');
const CDP_URL = process.env.CHROME_CDP_URL || 'http://localhost:9222';
const AUDIO_DIR = path.resolve(process.env.AUDIO_DIR || 'jobs/audio');
const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || 'jobs/media-cache');
const MANIFEST_PATH = path.join(AUDIO_DIR, '_manifest.json');
const BASE_URL = process.env.BASE_URL || 'https://example.xiaoecloud.com';
const PYTHON = process.env.PYTHON || process.env.CODEX_PYTHON || 'python';
const LIMIT = Number(process.env.LIMIT || '999');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function saveManifest(manifest) {
  manifest.updated_at = new Date().toISOString();
  const values = Object.values(manifest.items);
  manifest.total_done = values.filter((item) => item.status === 'done').length;
  manifest.total_pending = values.filter((item) => !['done', 'source_unavailable', 'no_audio_stream'].includes(item.status)).length;
  manifest.total_source_unavailable = values.filter((item) => item.status === 'source_unavailable').length;
  manifest.total_no_audio_stream = values.filter((item) => item.status === 'no_audio_stream').length;
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
}

function mediaLike(url, contentType) {
  return /m3u8|\.mp4|\.m4a|\.mp3|\.aac|\.ts(\?|$)|video|audio|media|play|vod|myqcloud|xet\.tech|xiaoe-materials/i.test(url)
    || /mpegurl|video|audio/i.test(contentType || '');
}

function extractAudio(resourceId, inputUrl, outFile, isPlaylist) {
  const script = isPlaylist ? 'extract_m3u8_audio.py' : 'extract_direct_audio.py';
  const args = isPlaylist
    ? [path.join(ROOT, 'scripts', script), '--m3u8', inputUrl, '--out', outFile, '--work-dir', path.join(MEDIA_DIR, resourceId), '--stem', resourceId]
    : [path.join(ROOT, 'scripts', script), '--url', inputUrl, '--out', outFile];
  const result = spawnSync(PYTHON, args, {
    cwd: ROOT,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    encoding: 'utf8',
    timeout: 900000,
  });
  if (result.status !== 0) {
    throw new Error(`extract failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

async function captureMedia(page, item) {
  const captured = [];
  const apiBodies = [];
  const handler = async (response) => {
    const url = response.url();
    const contentType = response.headers()['content-type'] || '';
    if (mediaLike(url, contentType)) {
      captured.push({ status: response.status(), url, contentType });
    }
    if (/application\/json/i.test(contentType) && /alive|audio|resource|play|vod|info|get/i.test(url)) {
      try {
        const text = await response.text();
        apiBodies.push({ status: response.status(), url, text: text.slice(0, 200000) });
      } catch (error) {
        apiBodies.push({ status: response.status(), url, error: error.message });
      }
    }
  };
  page.on('response', handler);
  const pageUrl = new URL(item.jump_url, BASE_URL).href;
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await sleep(3000);
  for (const point of [[630, 320], [630, 420], [520, 330], [750, 330]]) {
    await page.mouse.click(point[0], point[1]).catch(() => {});
    await sleep(1200);
    await page.locator('video,audio').evaluateAll((els) => els.forEach((el) => el.play().catch(() => {}))).catch(() => {});
    await sleep(3000);
  }
  await sleep(5000);
  const domMedia = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource').map((e) => e.name).filter((url) => /m3u8|\.mp3|\.m4a|\.aac|\.ts(\?|$)/i.test(url));
    const els = Array.from(document.querySelectorAll('video,audio')).map((el) => ({
      tag: el.tagName,
      src: el.src || '',
      currentSrc: el.currentSrc || '',
      readyState: el.readyState,
      duration: Number.isFinite(el.duration) ? el.duration : null,
    }));
    return { entries, els, title: document.title, text: (document.body?.innerText || '').slice(0, 2000) };
  });
  page.off('response', handler);

  const allUrls = [
    ...captured.map((entry) => entry.url),
    ...domMedia.entries,
    ...domMedia.els.flatMap((el) => [el.src, el.currentSrc]),
  ].filter(Boolean);
  const uniqueUrls = Array.from(new Set(allUrls));
  const m3u8 = uniqueUrls.find((url) => /\.m3u8(\?|$)/i.test(url));
  const directAudio = uniqueUrls.find((url) => /\.(mp3|m4a|aac)(\?|$)/i.test(url));
  return { pageUrl, captured, apiBodies, domMedia, m3u8, directAudio };
}

(async () => {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const pending = Object.values(manifest.items)
    .filter((item) => !['done', 'source_unavailable', 'no_audio_stream'].includes(item.status))
    .sort((a, b) => Number(a.sort_c) - Number(b.sort_c))
    .slice(0, LIMIT);

  const browser = await chromium.connectOverCDP(CDP_URL);
  const context = browser.contexts()[0];
  const page = await context.newPage();

  let processed = 0;
  for (const item of pending) {
    const outFile = path.join(AUDIO_DIR, item.audio_file);
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 0) {
      item.status = 'done';
      item.file_size = fs.statSync(outFile).size;
      item.completed_at = item.completed_at || new Date().toISOString();
      saveManifest(manifest);
      console.log(`SKIP ${item.sort_c} ${item.title}`);
      continue;
    }

    console.log(`START ${item.sort_c} ${item.title}`);
    item.status = 'capturing';
    item.started_at = new Date().toISOString();
    saveManifest(manifest);

    try {
      const capture = await captureMedia(page, item);
      const captureFile = path.join(MEDIA_DIR, `${String(item.sort_c).padStart(2, '0')}-${item.resource_id}.json`);
      fs.writeFileSync(captureFile, JSON.stringify(capture, null, 2), 'utf8');
      const sourceUrl = capture.m3u8 || capture.directAudio;
      if (!sourceUrl) {
        if ((capture.domMedia?.text || '').includes('停止访问')) {
          item.status = 'source_unavailable';
          item.error = 'Source page says the live replay has stopped access.';
          item.capture_file = path.relative(AUDIO_DIR, captureFile);
          saveManifest(manifest);
          console.log(`SOURCE_UNAVAILABLE ${item.sort_c} ${item.title}`);
          continue;
        }
        throw new Error('no m3u8/direct audio captured');
      }

      item.status = 'extracting';
      item.source_url_kind = capture.m3u8 ? 'm3u8' : 'direct_audio';
      item.capture_file = path.relative(AUDIO_DIR, captureFile);
      saveManifest(manifest);

      const summary = extractAudio(item.resource_id, sourceUrl, outFile, Boolean(capture.m3u8));
      item.status = 'done';
      item.audio_file = path.basename(outFile);
      item.file_size = fs.statSync(outFile).size;
      item.completed_at = new Date().toISOString();
      item.extract_summary = summary;
      delete item.error;
      processed += 1;
      console.log(`DONE ${item.sort_c} ${item.audio_file} ${item.file_size}`);
    } catch (error) {
      item.status = 'failed';
      item.failed_at = new Date().toISOString();
      item.error = error.message;
      console.log(`FAILED ${item.sort_c} ${item.title}: ${error.message}`);
    }
    saveManifest(manifest);
  }

  await page.close();
  await browser.close();
  console.log(`BATCH_COMPLETE processed=${processed}`);
})();

