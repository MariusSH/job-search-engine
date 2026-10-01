/**
 * multiPortalSearch.js
 *
 * Searches multiple job portals in parallel using their free public APIs.
 * Each adapter returns a normalised job object with the original portal URL preserved.
 *
 * Portals:
 *   - Adzuna        → free API, global coverage, full descriptions
 *   - Remotive      → free API, remote jobs worldwide
 *   - Arbeitnow     → free API, strong European coverage
 *   - France Travail→ free API (Pôle Emploi), French market
 *   - Greenhouse    → official ATS public boards (Anthropic, Stripe, Databricks, …)
 *
 * NOT supported: LinkedIn, Indeed — both prohibit automated access in their ToS.
 *
 * All adapters produce the same shape:
 * {
 *   id, title, company, location, remote,
 *   salary, description, responsibilities, requirements,
 *   skills, postedAt,          ← ISO date
 *   url,                       ← original portal listing URL (preserved)
 *   applyUrl,                  ← direct apply URL if different
 *   source,                    ← portal name
 *   sourceId,                  ← portal's own job ID
 * }
 */

const axios = require("axios");
const { GREENHOUSE_COMPANIES } = require("../data/greenhouseCompanies");
const portalHealth = require("./portalHealth");

// Mock mode is auto-activated when no DeepSeek key is set — returns sample data
// so the UI can be developed locally without API costs.
const MOCK_MODE = !process.env.DEEPSEEK_API_KEY;

// ── Helpers ─────────────────────────────────────────────────────────────────

function toISO(raw) {
  if (!raw) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return new Date(raw).toISOString();
  const now = Date.now();
  const m = String(raw).match(/(\d+)\s*(hour|day|week|month)/i);
  if (m) {
    const n = parseInt(m[1]);
    const ms = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[m[2].toLowerCase()];
    return new Date(now - n * ms).toISOString();
  }
  if (/today|just|now/i.test(raw)) return new Date().toISOString();
  return new Date(raw).toISOString();
}

function safeGet(url, params = {}, timeout = 8000) {
  return axios.get(url, {
    params,
    timeout,
    headers: { "User-Agent": "JobAI/1.0 (open-source job search tool)" },
  }).then((r) => r.data).catch((e) => {
    console.warn(`[multiPortal] GET ${url} failed:`, e.message);
    return null;
  });
}

// ── Adzuna ───────────────────────────────────────────────────────────────────
// Free tier: 250 req/month per app. Sign up at developer.adzuna.com
// Env vars: ADZUNA_APP_ID, ADZUNA_API_KEY

async function searchAdzuna(query, location, country = "gb") {
  const appId  = process.env.ADZUNA_APP_ID;
  const apiKey = process.env.ADZUNA_API_KEY;
  if (!appId || !apiKey) return [];

  // Map location to country code
  const countryMap = {
    france: "fr", paris: "fr", lyon: "fr", marseille: "fr",
    uk: "gb", london: "gb", manchester: "gb",
    germany: "de", berlin: "de", munich: "de",
    usa: "us", "new york": "us", "san francisco": "us",
    netherlands: "nl", amsterdam: "nl",
    spain: "es", barcelona: "es", madrid: "es",
  };
  const cc = countryMap[location?.toLowerCase()] || country;

  const data = await safeGet(
    `https://api.adzuna.com/v1/api/jobs/${cc}/search/1`,
    {
      app_id:           appId,
      app_key:          apiKey,
      what:             query,
      where:            location || "",
      results_per_page: 5,
      content_type:     "application/json",
      full_description: 1,
    }
  );

  if (!data?.results) return [];

  return data.results.map((j) => ({
    id:          `adzuna_${j.id}`,
    title:       j.title,
    company:     j.company?.display_name || "",
    location:    j.location?.display_name || location || "",
    remote:      /remote/i.test(j.title + j.description) ? "Remote" : null,
    salary:      j.salary_min
      ? `${Math.round(j.salary_min / 1000)}k–${Math.round((j.salary_max || j.salary_min * 1.3) / 1000)}k`
      : null,
    description:     j.description || "",
    responsibilities:[],
    requirements:    [],
    skills:          [],
    postedAt:        toISO(j.created),
    url:             j.redirect_url,   // ← original Adzuna listing URL
    applyUrl:        j.redirect_url,
    source:          "Adzuna",
    sourceId:        j.id,
  }));
}

// ── Remotive ─────────────────────────────────────────────────────────────────
// Completely free, no key needed. Remote jobs only.

async function searchRemotive(query) {
  const data = await safeGet(
    "https://remotive.com/api/remote-jobs",
    { search: query, limit: 5 }
  );
  if (!data?.jobs) return [];

  return data.jobs.map((j) => ({
    id:          `remotive_${j.id}`,
    title:       j.title,
    company:     j.company_name,
    location:    "Remote",
    remote:      "Fully Remote",
    salary:      j.salary || null,
    description: j.description?.replace(/<[^>]+>/g, " ").slice(0, 800) || "",
    responsibilities:[],
    requirements:[],
    skills:      j.tags || [],
    postedAt:    toISO(j.publication_date),
    url:         j.url,           // ← original Remotive listing URL
    applyUrl:    j.url,
    source:      "Remotive",
    sourceId:    String(j.id),
  }));
}

// ── Arbeitnow ─────────────────────────────────────────────────────────────────
// Free, no key. Strong European coverage. Filterable by remote/location.

async function searchArbeitnow(query, location) {
  const data = await safeGet(
    "https://www.arbeitnow.com/api/job-board-api",
    { search: query }
  );
  if (!data?.data) return [];

  const locLower = (location || "").toLowerCase();
  const jobs = locLower
    ? data.data.filter(
        (j) =>
          j.location?.toLowerCase().includes(locLower) ||
          /remote/i.test(j.tags?.join(" ") || "") ||
          j.remote
      )
    : data.data;

  return jobs.slice(0, 5).map((j) => ({
    id:          `arbeitnow_${j.slug}`,
    title:       j.title,
    company:     j.company_name,
    location:    j.location || location || "Europe",
    remote:      j.remote ? "Remote OK" : null,
    salary:      null,
    description: j.description?.replace(/<[^>]+>/g, " ").slice(0, 800) || "",
    responsibilities:[],
    requirements:[],
    skills:      j.tags || [],
    postedAt:    toISO(j.created_at),
    url:         j.url,           // ← original Arbeitnow listing URL
    applyUrl:    j.url,
    source:      "Arbeitnow",
    sourceId:    j.slug,
  }));
}

// ── France Travail (Pôle Emploi) ──────────────────────────────────────────────
// Free API. Register at francetravail.io to get CLIENT_ID + CLIENT_SECRET.
// Env vars: FRANCE_TRAVAIL_CLIENT_ID, FRANCE_TRAVAIL_CLIENT_SECRET

let ftToken = null;
let ftTokenExpiry = 0;

async function getFTToken() {
  if (ftToken && Date.now() < ftTokenExpiry) return ftToken;
  const cid = process.env.FRANCE_TRAVAIL_CLIENT_ID;
  const sec = process.env.FRANCE_TRAVAIL_CLIENT_SECRET;
  if (!cid || !sec) return null;

  const r = await axios.post(
    "https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=/partenaire",
    new URLSearchParams({
      grant_type:    "client_credentials",
      client_id:     cid,
      client_secret: sec,
      scope:         "api_offresdemploiv2 o2dsoffre",
    }),
    { headers: { "Content-Type": "application/x-www-form-urlencoded" }, timeout: 8000 }
  ).catch(() => null);

  if (!r?.data?.access_token) return null;
  ftToken       = r.data.access_token;
  ftTokenExpiry = Date.now() + (r.data.expires_in - 60) * 1000;
  return ftToken;
}

async function searchFranceTravail(query, location) {
  const token = await getFTToken();
  if (!token) return [];

  const data = await axios.get(
    "https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search",
    {
      params: {
        motsCles:         query,
        commune:          location?.toLowerCase().includes("paris") ? "75056" : undefined,
        range:            "0-4",
        origineOffre:     "1",
      },
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      timeout: 8000,
    }
  ).then((r) => r.data).catch((e) => { console.warn("[FT]", e.message); return null; });

  if (!data?.resultats) return [];

  return data.resultats.map((j) => ({
    id:          `ft_${j.id}`,
    title:       j.intitule,
    company:     j.entreprise?.nom || "",
    location:    j.lieuTravail?.libelle || "France",
    remote:      j.typeTravailEmploi === "TELEWORK" ? "Remote OK" : null,
    salary:      j.salaire?.libelle || null,
    description: j.description?.slice(0, 800) || "",
    responsibilities: [],
    requirements:     [],
    skills:           (j.competences || []).map((c) => c.libelle),
    postedAt:    toISO(j.dateCreation),
    url:         `https://candidat.francetravail.fr/offres/recherche/detail/${j.id}`,
    applyUrl:    j.origineOffre?.urlOrigine || `https://candidat.francetravail.fr/offres/recherche/detail/${j.id}`,
    source:      "France Travail",
    sourceId:    j.id,
  }));
}

// ── Welcome to the Jungle ─────────────────────────────────────────────────────
// Removed 2026-06-12 — their public search API (api.welcometothejungle.com/api/v1/jobs
// and tested variants) now returns 404. WTTJ no longer exposes an unauthenticated
// search endpoint. Authenticated scraping was deliberately not added (ToS) — WTTJ
// offers are only reachable through the manual search links in fallbackLinks.js.

// ── Greenhouse (ATS public boards) ────────────────────────────────────────────
// Official Greenhouse Job Board API. No auth, no key. Each company that hosts on
// Greenhouse exposes their open positions at:
//   https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
//
// Company list is curated in backend/data/greenhouseCompanies.js — focused on
// AI labs (Anthropic, OpenAI, Hugging Face, Cohere, Mistral, …) and big tech.

const GREENHOUSE_API = "https://boards-api.greenhouse.io/v1/boards";

function matchesQuery(title, query) {
  if (!title) return false;
  const lowerTitle = title.toLowerCase();
  const terms = query.toLowerCase().split(/\s+or\s+/);
  return terms.some((t) => t.trim() && lowerTitle.includes(t.trim()));
}

// Country → child-location aliases. Lets a "Switzerland" search match a Greenhouse
// posting tagged just "Zurich" or "Geneva", which it otherwise wouldn't.
const COUNTRY_ALIASES = {
  switzerland: ["switzerland","schweiz","suisse","svizzera","zurich","zürich","geneva","genève","bern","basel","lausanne","lugano","luzern","lucerne","winterthur","zug","st. gallen","st gallen","ticino","romandie","vaud"],
  france:      ["france","paris","lyon","marseille","toulouse","nantes","bordeaux","lille","strasbourg","nice","rennes","montpellier"],
  germany:     ["germany","deutschland","berlin","munich","münchen","hamburg","frankfurt","cologne","köln","stuttgart","düsseldorf","leipzig"],
  uk:          ["uk","united kingdom","england","london","manchester","edinburgh","glasgow","birmingham","bristol","cambridge","oxford"],
  usa:         ["usa","united states","us","new york","nyc","san francisco","sf","los angeles","la","seattle","boston","chicago","austin","denver","portland","washington dc","dc"],
  netherlands: ["netherlands","amsterdam","rotterdam","utrecht","the hague","eindhoven"],
};

function matchesLocation(jobLoc, searchLoc) {
  if (!searchLoc) return true;
  if (!jobLoc) return true; // unknown location is permissive
  const j = jobLoc.toLowerCase();
  const s = searchLoc.toLowerCase();
  if (/remote/.test(j)) return true;

  // Expand searchLoc using country aliases — a "Switzerland" query should match "Zurich" etc.
  const tokens = new Set(s.split(/[\s,]+/).filter((t) => t.length > 2));
  for (const [country, aliases] of Object.entries(COUNTRY_ALIASES)) {
    if (s.includes(country) || aliases.some((a) => s === a || s.includes(a))) {
      aliases.forEach((a) => tokens.add(a));
    }
  }
  return Array.from(tokens).some((tok) => tok.length > 2 && j.includes(tok));
}

function stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchGreenhouseBoard(company) {
  const url = `${GREENHOUSE_API}/${company.token}/jobs`;
  const data = await safeGet(url, { content: "true" }, 6000);
  if (!data?.jobs) return [];
  return data.jobs.map((j) => ({ ...j, _company: company }));
}

async function searchGreenhouse(query, location) {
  if (MOCK_MODE) {
    const loc = location || "Remote";
    return [
      {
        id: "greenhouse_mock_1",
        title: query.split(/\s+OR\s+/)[0] || "AI Engineer",
        company: "Anthropic",
        location: loc,
        remote: "Hybrid",
        salary: "$200,000 – $280,000",
        description: "Build production-grade language model applications. Work directly with researchers on safety-critical deployments. Mock listing — enable DEEPSEEK_API_KEY for live data.",
        responsibilities: ["Design LLM evaluation frameworks", "Build inference pipelines", "Collaborate with safety research"],
        requirements: ["3+ years production ML", "Strong systems engineering", "Familiarity with transformer internals"],
        skills: ["Python", "PyTorch", "Distributed systems"],
        postedAt: new Date(Date.now() - 86400000).toISOString(),
        url: "https://boards.greenhouse.io/anthropic",
        applyUrl: "https://boards.greenhouse.io/anthropic",
        source: "Greenhouse (Anthropic)",
        sourceId: "mock",
      },
      {
        id: "greenhouse_mock_2",
        title: "Senior Data Scientist",
        company: "Stripe",
        location: loc,
        remote: "Remote-OK",
        salary: "$220,000 – $310,000",
        description: "Drive data-informed product decisions for payments infrastructure. Mock listing.",
        responsibilities: ["Build experimentation platform", "Define core metrics", "Mentor analysts"],
        requirements: ["5+ years applied DS", "Strong SQL + Python", "Causal inference experience"],
        skills: ["SQL", "Python", "Experimentation"],
        postedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        url: "https://boards.greenhouse.io/stripe",
        applyUrl: "https://boards.greenhouse.io/stripe",
        source: "Greenhouse (Stripe)",
        sourceId: "mock",
      },
    ];
  }

  // Fetch all boards in parallel; broken/404 tokens are silently skipped by safeGet
  const boards = await Promise.all(
    GREENHOUSE_COMPANIES.map((c) => fetchGreenhouseBoard(c))
  );

  const allJobs = boards.flat();

  // Client-side filter by query + location
  const filtered = allJobs.filter((j) =>
    matchesQuery(j.title, query) && matchesLocation(j.location?.name, location)
  );

  // Cap results to keep response sizes reasonable (orchestrator dedupes after)
  return filtered.slice(0, 40).map((j) => {
    const desc = stripHtml(j.content);
    return {
      id:          `greenhouse_${j._company.token}_${j.id}`,
      title:       j.title,
      company:     j._company.name,
      location:    j.location?.name || location || "",
      remote:      /remote/i.test(j.location?.name || "") ? "Remote" : null,
      salary:      null,
      description: desc.slice(0, 800),
      responsibilities: [],
      requirements:     [],
      skills:           [],
      postedAt:    toISO(j.updated_at),
      url:         j.absolute_url,
      applyUrl:    j.absolute_url,
      source:      `Greenhouse (${j._company.name})`,
      sourceId:    String(j.id),
    };
  });
}

// ── Orchestrator ──────────────────────────────────────────────────────────────

/**
 * Search all enabled portals in parallel.
 * Returns a deduplicated, merged array of normalised job objects.
 *
 * LinkedIn and Indeed are intentionally not supported — both prohibit automated
 * access in their Terms of Service. See README "Excluded portals".
 *
 * @param {string[]} jobTitles
 * @param {string}   location
 * @param {string[]} portals  — subset of ["adzuna","remotive","arbeitnow","francetravail","greenhouse"]
 */
async function searchAllPortals(jobTitles, location, portals = ["adzuna", "remotive", "arbeitnow", "greenhouse"]) {
  const query = jobTitles.slice(0, 3).join(" OR ");
  const tasks = [];

  if (portals.includes("adzuna"))       tasks.push(portalHealth.track("adzuna",       () => searchAdzuna(query, location)));
  if (portals.includes("remotive"))     tasks.push(portalHealth.track("remotive",     () => searchRemotive(query)));
  if (portals.includes("arbeitnow"))    tasks.push(portalHealth.track("arbeitnow",    () => searchArbeitnow(query, location)));
  if (portals.includes("francetravail"))tasks.push(portalHealth.track("francetravail",() => searchFranceTravail(query, location)));
  if (portals.includes("greenhouse"))   tasks.push(portalHealth.track("greenhouse",   () => searchGreenhouse(query, location)));

  const results = await Promise.allSettled(tasks);
  const all = results
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value || []);

  // Deduplicate by (title + company) — keep first occurrence
  const seen = new Set();
  return all.filter((j) => {
    const key = `${j.title?.toLowerCase()}|${j.company?.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

module.exports = { searchAllPortals, toISO };
