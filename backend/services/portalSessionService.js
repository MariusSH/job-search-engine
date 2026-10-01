/**
 * portalSessionService.js
 *
 * Manages authenticated browser sessions for job portals.
 * Uses Playwright to log in with user credentials, stores session cookies,
 * reuses them for subsequent requests, and scrapes full job content.
 *
 * Credentials are NEVER stored in plain text — they are held only in memory
 * for the duration of the Node process and used once to obtain a session.
 * Session cookies are stored encrypted on disk so the user doesn't need to
 * re-login every time the server restarts.
 */

const { chromium } = require("playwright");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { isUrlOnDomain } = require("./safePath");

// ── Encryption helpers ─────────────────────────────────────────────────────
const SESSIONS_DIR = path.join(__dirname, "../.sessions");
const KEY_FILE = path.join(SESSIONS_DIR, ".key");

// The key must survive restarts, otherwise every stored session becomes
// undecryptable. Prefer SESSION_ENC_KEY; otherwise generate one once and keep it
// next to the sessions (same trust boundary as the cookies themselves).
function loadOrCreateKey() {
  const fromEnv = process.env.SESSION_ENC_KEY;
  if (fromEnv) {
    if (!/^[0-9a-f]{64}$/i.test(fromEnv)) {
      throw new Error("SESSION_ENC_KEY must be 64 hex characters (32 bytes)");
    }
    return Buffer.from(fromEnv, "hex");
  }
  if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const stored = fs.readFileSync(KEY_FILE, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(stored)) return Buffer.from(stored, "hex");
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString("hex"), { encoding: "utf8", mode: 0o600 });
  return key;
}

const ENC_KEY = loadOrCreateKey();

function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", ENC_KEY, iv);
  return iv.toString("hex") + ":" + cipher.update(text, "utf8", "hex") + cipher.final("hex");
}

function decrypt(data) {
  const [ivHex, enc] = data.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-cbc", ENC_KEY, iv);
  return decipher.update(enc, "hex", "utf8") + decipher.final("utf8");
}

function sessionPath(portal) {
  if (!PORTAL_CONFIGS[portal]) throw new Error(`Unsupported portal: ${portal}`);
  if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  return path.join(SESSIONS_DIR, `${portal}.session`);
}

function saveCookies(portal, cookies) {
  const enc = encrypt(JSON.stringify(cookies));
  fs.writeFileSync(sessionPath(portal), enc, "utf8");
}

function loadCookies(portal) {
  const p = sessionPath(portal);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(decrypt(fs.readFileSync(p, "utf8")));
  } catch {
    // Unreadable (e.g. encrypted with a key that no longer exists) — drop it so
    // the UI stops reporting a "connected" session that sends no cookies.
    console.warn(`[portalSession] Could not decrypt ${portal} session — clearing it`);
    clearSession(portal);
    return null;
  }
}

function clearSession(portal) {
  const p = sessionPath(portal);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

function hasSession(portal) {
  return loadCookies(portal) != null;
}

// Cookie-based sessions are considered expired after this many days. The actual
// portal session may invalidate sooner; this is the local "definitely needs re-login"
// horizon used to drive the UI badge.
const SESSION_MAX_AGE_DAYS = 30;

function sessionAgeMs(portal) {
  const p = sessionPath(portal);
  if (!fs.existsSync(p)) return null;
  try {
    return Date.now() - fs.statSync(p).mtimeMs;
  } catch {
    return null;
  }
}

function isSessionExpired(portal) {
  const ageMs = sessionAgeMs(portal);
  if (ageMs == null) return false;
  return ageMs > SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
}

// ── Portal login strategies ────────────────────────────────────────────────

// LinkedIn and Indeed adapters were intentionally removed. Their Terms of Service
// prohibit automated access — see "Design decision: Excluded portals" in README.md.
const PORTAL_CONFIGS = {
  glassdoor: {
    name: "Glassdoor",
    loginUrl: "https://www.glassdoor.com/profile/login_input.htm",
    loginFn: loginGlassdoor,
    fetchFn: fetchGenericJob,
    homeUrl: "https://www.glassdoor.com",
  },
  welcometothejungle: {
    name: "Welcome to the Jungle",
    loginUrl: "https://www.welcometothejungle.com/en/signin",
    loginFn: loginWTTJ,
    fetchFn: fetchGenericJob,
    homeUrl: "https://www.welcometothejungle.com",
  },
};

// ── Browser factory ────────────────────────────────────────────────────────

async function launchBrowser(headless = true) {
  return chromium.launch({
    headless,
    args: [
      "--no-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
  });
}

async function newContextWithCookies(browser, portal) {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    locale: "en-US",
    timezoneId: "Europe/Paris",
  });

  const cookies = loadCookies(portal);
  if (cookies?.length) {
    await context.addCookies(cookies);
  }

  return context;
}

// ── Login implementations ──────────────────────────────────────────────────

async function loginGlassdoor(page, credentials) {
  await page.goto("https://www.glassdoor.com/profile/login_input.htm", {
    waitUntil: "networkidle",
    timeout: 30000,
  });

  await page.fill('input[name="username"], input[type="email"]', credentials.username);
  await page.fill('input[name="password"], input[type="password"]', credentials.password);
  await page.click('button[type="submit"], button:has-text("Sign In")');
  await page.waitForTimeout(3000);

  return true;
}

async function loginWTTJ(page, credentials) {
  await page.goto("https://www.welcometothejungle.com/en/signin", {
    waitUntil: "networkidle",
    timeout: 30000,
  });

  await page.fill('input[type="email"]', credentials.username);
  await page.fill('input[type="password"]', credentials.password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(3000);

  return true;
}

// ── Job scraping implementations ───────────────────────────────────────────

async function fetchGenericJob(page, jobUrl) {
  await page.goto(jobUrl, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(1500);

  const result = await page.evaluate(() => {
    // Best-effort generic scrape
    const h1      = document.querySelector("h1")?.innerText?.trim();
    const body    = (
      document.querySelector('[class*="description"], [class*="job-body"], [class*="content"], main article')
    )?.innerText?.trim() || document.body.innerText.slice(0, 4000);

    return { title: h1, body };
  });

  return parseJobBody(result);
}

/**
 * Parse raw scraped body text into structured fields
 * using simple heuristics + section keyword detection.
 */
function parseJobBody({ title, company, location, salary, body, postedAt }) {
  if (!body) return { title, company, location, salary, postedAt, description: "", responsibilities: [], requirements: [] };

  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);

  let description = "";
  const responsibilities = [];
  const requirements = [];

  let mode = "desc";

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/responsibilit|what you('ll| will) do|your role|missions/i.test(lower)) { mode = "resp"; continue; }
    if (/requirement|qualif|what we('re| are) looking|you have|you bring|must have|skills/i.test(lower)) { mode = "req"; continue; }
    if (/benefit|we offer|what we offer|perks|compensation/i.test(lower)) { mode = "done"; continue; }
    if (mode === "done") continue;

    if (mode === "desc" && description.length < 800) {
      description += (description ? " " : "") + line;
    } else if (mode === "resp" && line.length > 10) {
      responsibilities.push(line.replace(/^[-•·*]\s*/, ""));
    } else if (mode === "req" && line.length > 10) {
      requirements.push(line.replace(/^[-•·*]\s*/, ""));
    }
  }

  return {
    title,
    company,
    location,
    salary,
    postedAt,
    description: description.trim(),
    responsibilities: responsibilities.slice(0, 12),
    requirements: requirements.slice(0, 12),
    rawBody: body.slice(0, 6000),
  };
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Log in to a portal and store the session cookies.
 * Returns { success, profile: { name, email } } or throws.
 */
async function loginPortal(portal, credentials, headless = true) {
  const config = PORTAL_CONFIGS[portal];
  if (!config) throw new Error(`Unsupported portal: ${portal}`);

  const browser = await launchBrowser(headless);
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    locale: "en-US",
  });

  try {
    const page = await context.newPage();
    await config.loginFn(page, credentials);

    // Capture and save cookies
    const cookies = await context.cookies();
    saveCookies(portal, cookies);

    return { success: true, profile: { email: credentials.username } };
  } finally {
    await browser.close();
  }
}

/**
 * Fetch a job page using a stored authenticated session.
 * Returns structured job content.
 */
async function fetchJobAuthenticated(portal, jobUrl, headless = true) {
  const config = PORTAL_CONFIGS[portal];
  if (!config) throw new Error(`Unsupported portal: ${portal}`);

  // Only fetch pages on the portal's own domain — never file://, intranet hosts
  // or third-party sites with the user's authenticated cookies attached.
  if (!isUrlOnDomain(jobUrl, new URL(config.homeUrl).hostname)) {
    const err = new Error(`jobUrl must be an http(s) link on ${new URL(config.homeUrl).hostname}`);
    err.status = 400;
    throw err;
  }

  if (!hasSession(portal)) {
    throw new Error(`No active session for ${config.name}. Please log in first.`);
  }

  const browser = await launchBrowser(headless);
  const context = await newContextWithCookies(browser, portal);

  try {
    const page = await context.newPage();
    const jobData = await config.fetchFn(page, jobUrl);

    // Refresh cookies after fetch
    const newCookies = await context.cookies();
    if (newCookies.length) saveCookies(portal, newCookies);

    return { success: true, ...jobData, portal, sourceUrl: jobUrl };
  } finally {
    await browser.close();
  }
}

/**
 * Get the auth status for all supported portals.
 */
function getPortalStatuses() {
  return Object.entries(PORTAL_CONFIGS).map(([id, cfg]) => {
    const connected = hasSession(id);
    const ageMs     = connected ? sessionAgeMs(id) : null;
    const expired   = connected ? isSessionExpired(id) : false;
    return {
      id,
      name: cfg.name,
      connected,
      expired,
      sessionAgeDays: ageMs != null ? Math.round(ageMs / (24 * 60 * 60 * 1000)) : null,
      maxAgeDays: SESSION_MAX_AGE_DAYS,
    };
  });
}

/**
 * Revoke a stored session.
 */
function revokeSession(portal) {
  clearSession(portal);
}

module.exports = {
  loginPortal,
  fetchJobAuthenticated,
  getPortalStatuses,
  revokeSession,
  PORTAL_CONFIGS,
};
