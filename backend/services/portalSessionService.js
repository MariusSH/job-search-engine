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

// ── Encryption helpers ─────────────────────────────────────────────────────
const SESSIONS_DIR = path.join(__dirname, "../.sessions");
const ENC_KEY = process.env.SESSION_ENC_KEY || crypto.randomBytes(32).toString("hex");

function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", Buffer.from(ENC_KEY, "hex").slice(0, 32), iv);
  return iv.toString("hex") + ":" + cipher.update(text, "utf8", "hex") + cipher.final("hex");
}

function decrypt(data) {
  const [ivHex, enc] = data.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-cbc", Buffer.from(ENC_KEY, "hex").slice(0, 32), iv);
  return decipher.update(enc, "hex", "utf8") + decipher.final("utf8");
}

function sessionPath(portal) {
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
    return null;
  }
}

function clearSession(portal) {
  const p = sessionPath(portal);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

function hasSession(portal) {
  return fs.existsSync(sessionPath(portal));
}

// ── Portal login strategies ────────────────────────────────────────────────

const PORTAL_CONFIGS = {
  indeed: {
    name: "Indeed",
    loginUrl: "https://secure.indeed.com/account/login",
    loginFn: loginIndeed,
    fetchFn: fetchIndeedJob,
    homeUrl: "https://www.indeed.com",
  },
  linkedin: {
    name: "LinkedIn",
    loginUrl: "https://www.linkedin.com/login",
    loginFn: loginLinkedIn,
    fetchFn: fetchLinkedInJob,
    homeUrl: "https://www.linkedin.com",
  },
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

async function loginIndeed(page, credentials) {
  await page.goto("https://secure.indeed.com/account/login", {
    waitUntil: "networkidle",
    timeout: 30000,
  });

  // Email step
  const emailField = await page.waitForSelector('input[type="email"], input[name="__email"], input[id="ifl-InputFormField-3"]', { timeout: 10000 });
  await emailField.fill(credentials.username);
  await page.click('button[type="submit"], button:has-text("Continue")');
  await page.waitForTimeout(1500);

  // Password step
  const pwField = await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await pwField.fill(credentials.password);
  await page.click('button[type="submit"], button:has-text("Sign in")');
  await page.waitForTimeout(3000);

  // Check success — Indeed redirects to homepage or dashboard
  const url = page.url();
  if (url.includes("login") || url.includes("error")) {
    throw new Error("Login failed — check your Indeed credentials");
  }

  return true;
}

async function loginLinkedIn(page, credentials) {
  await page.goto("https://www.linkedin.com/login", {
    waitUntil: "networkidle",
    timeout: 30000,
  });

  await page.fill("#username", credentials.username);
  await page.fill("#password", credentials.password);
  await page.click('[type="submit"]');
  await page.waitForNavigation({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2000);

  const url = page.url();
  if (url.includes("/login") || url.includes("checkpoint")) {
    throw new Error("Login failed or 2FA required — check your LinkedIn credentials");
  }

  return true;
}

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

async function fetchIndeedJob(page, jobUrl) {
  await page.goto(jobUrl, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(1500);

  const result = await page.evaluate(() => {
    const title    = document.querySelector('[data-testid="jobsearch-JobInfoHeader-title"], h1.jobsearch-JobInfoHeader-title')?.innerText?.trim();
    const company  = document.querySelector('[data-testid="inlineHeader-companyName"] a, .jobsearch-CompanyInfoContainer a')?.innerText?.trim();
    const location = document.querySelector('[data-testid="job-location"], .jobsearch-JobInfoHeader-subtitle span')?.innerText?.trim();
    const salary   = document.querySelector('[data-testid="attribute_snippet_testid"], .jobsearch-jobDescriptionSection-sectionItem span')?.innerText?.trim();
    const body     = document.getElementById("jobDescriptionText")?.innerText?.trim()
                  || document.querySelector(".jobsearch-jobDescriptionSection")?.innerText?.trim();
    const postedAt = document.querySelector('[data-testid="job-age"]')?.innerText?.trim();

    return { title, company, location, salary, body, postedAt };
  });

  return parseJobBody(result);
}

async function fetchLinkedInJob(page, jobUrl) {
  await page.goto(jobUrl, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(1500);

  // Expand "see more" if present
  const seeMore = await page.$('button.show-more-less-html__button, button[aria-label="Show more"]');
  if (seeMore) await seeMore.click();

  const result = await page.evaluate(() => {
    const title    = document.querySelector(".top-card-relative__title, h1.job-title")?.innerText?.trim();
    const company  = document.querySelector(".topcard__org-name-link, .top-card__subline-item a")?.innerText?.trim();
    const location = document.querySelector(".topcard__flavor--bullet, .top-card__bullet")?.innerText?.trim();
    const body     = document.querySelector(".show-more-less-html__markup, .jobs-box__html-content")?.innerText?.trim();
    const meta     = document.querySelector(".posted-time-ago__text, .tvm__text--neutral")?.innerText?.trim();

    return { title, company, location, body, postedAt: meta };
  });

  return parseJobBody(result);
}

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

    // Try to get profile name
    let profile = { email: credentials.username };
    try {
      if (portal === "linkedin") {
        const name = await page.$eval(".global-nav__me-photo", (el) => el.alt || "").catch(() => "");
        profile.name = name;
      }
    } catch {}

    return { success: true, profile };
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
  return Object.entries(PORTAL_CONFIGS).map(([id, cfg]) => ({
    id,
    name: cfg.name,
    connected: hasSession(id),
  }));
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
