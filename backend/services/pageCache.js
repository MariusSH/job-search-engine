/**
 * pageCache.js
 *
 * Fetches and stores the full HTML + screenshot of a job listing
 * at search time, before the link can expire.
 *
 * Storage layout (under /outputs/page-cache/):
 *   {jobId}/page.html       — cleaned full HTML (self-contained)
 *   {jobId}/screenshot.png  — full-page screenshot
 *   {jobId}/meta.json       — { url, title, company, fetchedAt, source }
 *
 * The cached HTML is served back via the API so the user always sees
 * the original portal page exactly as it was posted.
 *
 * Playwright is already in the project (used for auto-apply).
 * We reuse the same chromium installation.
 */

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { safeJoin, isSafeHttpUrl } = require("./safePath");

const CACHE_DIR = path.join(__dirname, "../outputs/page-cache");

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

// Everything rendered into our HTML comes from third-party job APIs — escape it.
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function safeHref(url) {
  return isSafeHttpUrl(url) ? esc(url) : "#";
}

function formatDate(d, opts) {
  const date = new Date(d);
  return isNaN(date) ? "" : date.toLocaleDateString("en-GB", opts);
}

// ── HTML cleaning ─────────────────────────────────────────────────────────────

/**
 * Make an HTML page self-contained:
 * - Remove scripts (no JS needed for reading)
 * - Remove tracking pixels, analytics, ads
 * - Inline critical CSS classes used by visible elements
 * - Add a "Cached by JobAI on [date]" banner
 */
function cleanHtml(html, originalUrl, fetchedAt, source) {
  return html
    // Remove script tags
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    // Remove tracking/ad iframes
    .replace(/<iframe[^>]*(?:ads|track|analytics|pixel)[^>]*>.*?<\/iframe>/gis, "")
    // Remove inline event handlers
    .replace(/\s+on\w+="[^"]*"/gi, "")
    // Remove tracking img pixels (1x1)
    .replace(/<img[^>]*(?:width="1"|height="1"|tracking|pixel)[^>]*>/gi, "")
    // Insert JobAI cache banner right after <body>
    .replace(
      /<body[^>]*>/i,
      `$&<div style="background:#1e40af;color:#fff;padding:10px 16px;font-family:sans-serif;font-size:13px;display:flex;align-items:center;gap:12px;position:sticky;top:0;z-index:99999">
        <svg width="16" height="16" fill="white" viewBox="0 0 16 16"><polygon points="8,1 10,6 15,6 11,9.5 12.5,14.5 8,11.5 3.5,14.5 5,9.5 1,6 6,6"/></svg>
        <span><strong>JobAI cached copy</strong> — fetched from ${esc(source)} on ${formatDate(fetchedAt, { day: "numeric", month: "long", year: "numeric" })} &nbsp;|&nbsp; <a href="${safeHref(originalUrl)}" target="_blank" rel="noreferrer" style="color:#93c5fd">View live ↗</a> (may have expired)</span>
      </div>`
    );
}

// ── Core fetcher ──────────────────────────────────────────────────────────────

/**
 * Fetch a job listing page using Playwright and store it in the cache.
 *
 * @param {object} job — { id, url, title, company, source }
 * @returns {object}  { success, jobId, htmlPath, screenshotPath, fetchedAt }
 */
async function cachePage(job) {
  const { id: jobId, url, title, company, source } = job;

  if (!url) {
    return { success: false, reason: "no_url" };
  }
  if (!isSafeHttpUrl(url)) {
    return { success: false, reason: "invalid_url" };
  }

  const jobDir = safeJoin(CACHE_DIR, jobId);
  if (!jobDir) {
    return { success: false, reason: "invalid_id" };
  }
  if (!fs.existsSync(jobDir)) fs.mkdirSync(jobDir, { recursive: true });

  const metaPath       = path.join(jobDir, "meta.json");
  const htmlPath       = path.join(jobDir, "page.html");
  const screenshotPath = path.join(jobDir, "screenshot.png");

  // Skip if already cached and recent (< 7 days)
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    const ageMs = Date.now() - new Date(meta.fetchedAt).getTime();
    if (ageMs < 7 * 24 * 60 * 60 * 1000) {
      return {
        success:        true,
        jobId,
        htmlPath,
        screenshotPath,
        fetchedAt:      meta.fetchedAt,
        fromCache:      true,
      };
    }
  }

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-blink-features=AutomationControlled"],
  });

  const fetchedAt = new Date().toISOString();

  try {
    const context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      locale: "en-US",
      viewport: { width: 1280, height: 900 },
    });

    const page = await context.newPage();

    // Block ads, tracking, and unnecessary assets for speed
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (
        /doubleclick|googlesyndication|facebook\.net|googletagmanager|analytics|ads|tracking/.test(url) ||
        // Also catches redirects from a public URL to localhost / the LAN
        !isSafeHttpUrl(url)
      ) {
        route.abort();
      } else {
        route.continue();
      }
    });

    const response = await page.goto(url, {
      waitUntil: "networkidle",
      timeout:   30000,
    }).catch(() => null);

    // Detect bot-blocking / Cloudflare challenge pages — they return a 2xx
    // response object so the old `if (response)` check accepted them as
    // valid content. We need to inspect the rendered body.
    let isBlocked = false;
    let renderedTextLen = 0;
    if (response) {
      try {
        const bodyText = await page.evaluate(() => (document.body?.innerText || "").trim());
        renderedTextLen = bodyText.length;
        const blockMarkers = /just a moment|checking your browser|verify(ing)? you are human|enable javascript and cookies|cf-ray|cloudflare|access denied|forbidden|captcha|please complete the security check/i;
        if (blockMarkers.test(bodyText) || renderedTextLen < 200) {
          isBlocked = true;
        }
      } catch { /* fall through */ }
    }

    if (response && !isBlocked) {
      await page.screenshot({
        path:     screenshotPath,
        fullPage: true,
      }).catch(() => {});

      const html = await page.content();
      const cleaned = cleanHtml(html, url, fetchedAt, source);
      fs.writeFileSync(htmlPath, cleaned, "utf8");
    } else {
      // Either Playwright never got a response, or the page was bot-blocked.
      // Use the structured fallback so the user always sees the offer content.
      if (isBlocked) {
        console.warn(`[pageCache] Blocked/challenge page for ${url} (textLen=${renderedTextLen}) — using structured fallback`);
      }
      const fallbackHtml = generateFallbackHtml(job, fetchedAt);
      fs.writeFileSync(htmlPath, fallbackHtml, "utf8");
    }

    // Meta — store the FULL job object so the read-side fallback can regenerate
    // a rich page (description, requirements, skills, …) when the cached HTML
    // turns out to be a bot-block. Previously meta had only 5 fields and the
    // fallback rendered nearly empty.
    fs.writeFileSync(metaPath, JSON.stringify({
      ...job,
      jobId, url, title, company, source, fetchedAt,
      hasScreenshot: fs.existsSync(screenshotPath),
      blocked: isBlocked || false,
    }, null, 2), "utf8");

    return {
      success:        true,
      jobId,
      htmlPath,
      screenshotPath: fs.existsSync(screenshotPath) ? screenshotPath : null,
      fetchedAt,
      fromCache:      false,
    };
  } catch (err) {
    console.warn(`[pageCache] Failed to fetch ${url}:`, err.message);

    // Always write a fallback from structured data
    const fallbackHtml = generateFallbackHtml(job, fetchedAt);
    fs.writeFileSync(htmlPath, fallbackHtml, "utf8");
    fs.writeFileSync(metaPath, JSON.stringify({
      ...job,
      jobId, url, title, company, source, fetchedAt,
      fallback: true,
      error: err.message,
    }, null, 2), "utf8");

    return {
      success:    true, // still usable — we have structured content
      jobId,
      htmlPath,
      fetchedAt,
      fallback:   true,
    };
  } finally {
    await browser.close();
  }
}

/**
 * Generate a clean, well-formatted HTML page from structured job data.
 * Used as fallback when Playwright cannot access the portal page.
 */
function generateFallbackHtml(job, fetchedAt = job.fetchedAt) {
  const {
    title = "", company = "", location = "", remote = "",
    salary = "", source = "", url = "", postedAt = "",
    description = "",
  } = job;
  const asList = (v) => (Array.isArray(v) ? v : []);
  const skills = asList(job.skills);
  const responsibilities = asList(job.responsibilities);
  const requirements = asList(job.requirements);

  const skillsHtml = skills.length
    ? `<div class="skills">${skills.map((s) => `<span class="skill">${esc(s)}</span>`).join("")}</div>`
    : "";

  const listHtml = (items) =>
    items.map((i) => `<li>${esc(i)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)} — ${esc(company)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8f9fa; color: #1a1a2e; }
    .banner { background: #1e40af; color: #fff; padding: 10px 20px; font-size: 13px; display: flex; align-items: center; gap: 12px; }
    .banner a { color: #93c5fd; }
    .container { max-width: 800px; margin: 0 auto; padding: 32px 20px; }
    .header { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 24px; margin-bottom: 20px; }
    .company { font-size: 13px; color: #6b7280; margin-bottom: 6px; }
    .title { font-size: 24px; font-weight: 700; color: #111827; margin-bottom: 12px; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .badge { padding: 3px 10px; border-radius: 100px; font-size: 12px; font-weight: 500; }
    .badge-loc { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .badge-sal { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .badge-src { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
    .badge-date { background: #ecfdf5; color: #065f46; border: 1px solid #6ee7b7; }
    .skills { display: flex; flex-wrap: wrap; gap: 6px; }
    .skill { padding: 3px 10px; border-radius: 100px; font-size: 12px; background: #f0f9ff; color: #0369a1; border: 1px solid #bae6fd; }
    .section { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 22px 24px; margin-bottom: 14px; }
    .section h2 { font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #6b7280; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #f3f4f6; }
    .section p { font-size: 14px; line-height: 1.75; color: #374151; }
    .section ul { list-style: none; display: flex; flex-direction: column; gap: 7px; }
    .section li { font-size: 14px; color: #374151; display: flex; gap: 10px; line-height: 1.5; }
    .section li::before { content: "→"; color: #9ca3af; flex-shrink: 0; }
    .notice { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 12px 16px; font-size: 13px; color: #92400e; margin-bottom: 20px; }
  </style>
</head>
<body>
  <div class="banner">
    <svg width="16" height="16" fill="white" viewBox="0 0 16 16"><polygon points="8,1 10,6 15,6 11,9.5 12.5,14.5 8,11.5 3.5,14.5 5,9.5 1,6 6,6"/></svg>
    <span><strong>JobAI cached copy</strong> — fetched from ${esc(source)} on ${formatDate(fetchedAt, { day: "numeric", month: "long", year: "numeric" })} &nbsp;|&nbsp; <a href="${safeHref(url)}" target="_blank" rel="noreferrer">View live ↗</a> (may have expired)</span>
  </div>

  <div class="container">
    <div class="notice">
      &#9432; This is a structured copy of the original job posting, preserved at fetch time. The live portal page could not be loaded — all content below was extracted directly from the job listing.
    </div>

    <div class="header">
      <div class="company">${esc(company)}</div>
      <div class="title">${esc(title)}</div>
      <div class="meta">
        ${location ? `<span class="badge badge-loc">&#128205; ${esc(location)}</span>` : ""}
        ${remote   ? `<span class="badge badge-loc">${esc(remote)}</span>` : ""}
        ${salary   ? `<span class="badge badge-sal">&#128181; ${esc(salary)}</span>` : ""}
        ${source   ? `<span class="badge badge-src">${esc(source)}</span>` : ""}
        ${formatDate(postedAt) ? `<span class="badge badge-date">Posted ${formatDate(postedAt, { day: "numeric", month: "short" })}</span>` : ""}
      </div>
      ${skillsHtml}
    </div>

    ${description ? `<div class="section"><h2>About the role</h2><p>${esc(description).replace(/\n/g, "<br>")}</p></div>` : ""}

    ${responsibilities.length ? `<div class="section"><h2>Responsibilities</h2><ul>${listHtml(responsibilities)}</ul></div>` : ""}

    ${requirements.length ? `<div class="section"><h2>Requirements</h2><ul>${listHtml(requirements)}</ul></div>` : ""}
  </div>
</body>
</html>`;
}

// ── Batch fetcher ─────────────────────────────────────────────────────────────

/**
 * Cache multiple job pages in parallel (max 3 concurrent to avoid bans).
 * Called in background after search results are returned.
 *
 * @param {object[]} jobs
 * @returns {Promise<object[]>} results
 */
async function cachePages(jobs) {
  const results = [];
  const urlJobs = jobs.filter((j) => j.url && j.id);

  for (let i = 0; i < urlJobs.length; i += 3) {
    const batch = urlJobs.slice(i, i + 3);
    const settled = await Promise.allSettled(batch.map((j) => cachePage(j)));
    settled.forEach((r) => {
      if (r.status === "fulfilled") results.push(r.value);
    });
    // Small delay between batches to avoid rate-limiting
    if (i + 3 < urlJobs.length) await new Promise((r) => setTimeout(r, 1000));
  }

  return results;
}

// ── Accessors ─────────────────────────────────────────────────────────────────

// Returns the path of `file` inside the job's cache dir if it exists, else null.
// jobId comes straight from the URL — safeJoin rejects "..", slashes, etc.
function cachedFile(jobId, file) {
  const jobDir = safeJoin(CACHE_DIR, jobId);
  if (!jobDir) return null;
  const p = path.join(jobDir, file);
  return fs.existsSync(p) ? p : null;
}

function getCachedHtmlPath(jobId) {
  return cachedFile(jobId, "page.html");
}

function getCachedScreenshotPath(jobId) {
  return cachedFile(jobId, "screenshot.png");
}

function getCachedMeta(jobId) {
  const p = cachedFile(jobId, "meta.json");
  return p ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
}

function isCached(jobId) {
  return cachedFile(jobId, "meta.json") != null;
}

module.exports = {
  cachePage,
  cachePages,
  getCachedHtmlPath,
  getCachedScreenshotPath,
  getCachedMeta,
  isCached,
  generateFallbackHtml,
};
