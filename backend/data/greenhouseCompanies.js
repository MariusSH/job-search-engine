/**
 * greenhouseCompanies.js
 *
 * Curated list of companies that publish their open positions via the Greenhouse
 * Job Board API (https://boards-api.greenhouse.io/v1/boards/{token}/jobs).
 *
 * This is the same public endpoint Greenhouse hosts for embedding boards on
 * company career sites — no authentication, no scraping. Every company listed
 * here has chosen to expose their jobs publicly through Greenhouse.
 *
 * All tokens below were verified live (HTTP 200) on 2026-06-12. Tokens that
 * stop working (companies migrating off Greenhouse to Lever, Ashby, etc.) are
 * silently skipped at search time — but you should periodically re-verify and
 * prune so the company count in the README stays honest.
 *
 * To add a company:
 *   1. Visit their careers page; if the URL contains "boards.greenhouse.io/<token>"
 *      or the page embeds a Greenhouse iframe, copy the token.
 *   2. Verify with: curl -I https://boards-api.greenhouse.io/v1/boards/<token>/jobs
 *   3. Add an entry below.
 */

const GREENHOUSE_COMPANIES = [
  // ── AI labs / AI infra ─────────────────────────────────────────────────────
  { token: "anthropic",        name: "Anthropic",        sector: "ai-labs"     },
  { token: "scaleai",          name: "Scale AI",         sector: "ai-labs"     },
  { token: "deepmind",         name: "DeepMind",         sector: "ai-labs"     },
  { token: "databricks",       name: "Databricks",       sector: "ai-infra"    },
  { token: "fivetran",         name: "Fivetran",         sector: "data"        },

  // ── Fintech ────────────────────────────────────────────────────────────────
  { token: "stripe",           name: "Stripe",           sector: "fintech"     },
  { token: "coinbase",         name: "Coinbase",         sector: "fintech"     },
  { token: "robinhood",        name: "Robinhood",        sector: "fintech"     },
  { token: "brex",             name: "Brex",             sector: "fintech"     },
  { token: "chime",            name: "Chime",            sector: "fintech"     },
  { token: "block",            name: "Block (Square)",   sector: "fintech"     },
  { token: "pleo",             name: "Pleo",             sector: "fintech"     },

  // ── Consumer / marketplace ─────────────────────────────────────────────────
  { token: "airbnb",           name: "Airbnb",           sector: "consumer"    },
  { token: "instacart",        name: "Instacart",        sector: "consumer"    },
  { token: "discord",          name: "Discord",          sector: "consumer"    },
  { token: "duolingo",         name: "Duolingo",         sector: "consumer"    },
  { token: "nextdoor",         name: "Nextdoor",         sector: "consumer"    },
  { token: "reddit",           name: "Reddit",           sector: "consumer"    },
  { token: "pinterest",        name: "Pinterest",        sector: "consumer"    },
  { token: "roblox",           name: "Roblox",           sector: "consumer"    },
  { token: "squarespace",      name: "Squarespace",      sector: "consumer"    },

  // ── Modern devtools / SaaS / infra ─────────────────────────────────────────
  { token: "gitlab",           name: "GitLab",           sector: "devtools"    },
  { token: "vercel",           name: "Vercel",           sector: "devtools"    },
  { token: "figma",            name: "Figma",            sector: "devtools"    },
  { token: "mongodb",          name: "MongoDB",          sector: "devtools"    },
  { token: "datadog",          name: "Datadog",          sector: "devtools"    },
  { token: "cloudflare",       name: "Cloudflare",       sector: "devtools"    },
  { token: "planetscale",      name: "PlanetScale",      sector: "devtools"    },
  { token: "postman",          name: "Postman",          sector: "devtools"    },
  { token: "twilio",           name: "Twilio",           sector: "devtools"    },
  { token: "webflow",          name: "Webflow",          sector: "devtools"    },
  { token: "hubspot",          name: "HubSpot",          sector: "saas"        },
  { token: "qualtrics",        name: "Qualtrics",        sector: "saas"        },
  { token: "asana",            name: "Asana",            sector: "saas"        },
  { token: "dropbox",          name: "Dropbox",          sector: "saas"        },
  { token: "airtable",         name: "Airtable",         sector: "saas"        },
  { token: "udemy",            name: "Udemy",            sector: "saas"        },

  // ── Switzerland-based (added 2026-06-24) ───────────────────────────────────
  { token: "proton",           name: "Proton",           sector: "privacy",     country: "Switzerland" },
  { token: "scandit",          name: "Scandit",          sector: "computer-vision", country: "Switzerland" },
  { token: "squirro",          name: "Squirro",          sector: "ai-data",     country: "Switzerland" },
  { token: "dfinity",          name: "DFINITY",          sector: "blockchain",  country: "Switzerland" },
  { token: "idquantique",      name: "ID Quantique",     sector: "quantum",     country: "Switzerland" },
  { token: "onrunning",        name: "On",               sector: "consumer",    country: "Switzerland" },
];

module.exports = { GREENHOUSE_COMPANIES };
