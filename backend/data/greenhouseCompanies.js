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
 * To add a company:
 *   1. Visit their careers page; if the URL contains "boards.greenhouse.io/<token>"
 *      or the page embeds a Greenhouse iframe, copy the token.
 *   2. Verify with: curl https://boards-api.greenhouse.io/v1/boards/<token>/jobs
 *   3. Add an entry below.
 *
 * Tokens that 404 are silently skipped at search time — feel free to add
 * speculative entries; broken ones won't break the search.
 */

const GREENHOUSE_COMPANIES = [
  // ── AI labs ────────────────────────────────────────────────────────────────
  { token: "anthropic",        name: "Anthropic",        sector: "ai-labs"     },
  { token: "openai",           name: "OpenAI",           sector: "ai-labs"     },
  { token: "huggingface",      name: "Hugging Face",     sector: "ai-labs"     },
  { token: "cohere",           name: "Cohere",           sector: "ai-labs"     },
  { token: "mistralai",        name: "Mistral AI",       sector: "ai-labs"     },
  { token: "scaleai",          name: "Scale AI",         sector: "ai-labs"     },
  { token: "pinecone",         name: "Pinecone",         sector: "ai-infra"    },
  { token: "weightsandbiases", name: "Weights & Biases", sector: "ai-infra"    },
  { token: "databricks",       name: "Databricks",       sector: "ai-infra"    },
  { token: "characterai",      name: "Character.AI",     sector: "ai-labs"     },
  { token: "perplexity",       name: "Perplexity",       sector: "ai-labs"     },
  { token: "elevenlabs",       name: "ElevenLabs",       sector: "ai-labs"     },
  { token: "runway",           name: "Runway",           sector: "ai-creative" },

  // ── Big tech / FAANG-adjacent ──────────────────────────────────────────────
  { token: "stripe",           name: "Stripe",           sector: "fintech"     },
  { token: "airbnb",           name: "Airbnb",           sector: "consumer"    },
  { token: "shopify",          name: "Shopify",          sector: "ecommerce"   },
  { token: "coinbase",         name: "Coinbase",         sector: "fintech"     },
  { token: "gitlab",           name: "GitLab",           sector: "devtools"    },
  { token: "doordash",         name: "DoorDash",         sector: "consumer"    },
  { token: "instacart",        name: "Instacart",        sector: "consumer"    },
  { token: "robinhood",        name: "Robinhood",        sector: "fintech"     },
  { token: "asana",            name: "Asana",            sector: "saas"        },
  { token: "discord",          name: "Discord",          sector: "consumer"    },

  // ── Modern devtools / infra ────────────────────────────────────────────────
  { token: "vercel",           name: "Vercel",           sector: "devtools"    },
  { token: "figma",            name: "Figma",            sector: "devtools"    },
  { token: "notion",           name: "Notion",           sector: "saas"        },
  { token: "supabase",         name: "Supabase",         sector: "devtools"    },
  { token: "mongodb",          name: "MongoDB",          sector: "devtools"    },
  { token: "datadog",          name: "Datadog",          sector: "devtools"    },
  { token: "cloudflare",       name: "Cloudflare",       sector: "devtools"    },
  { token: "snowflake",        name: "Snowflake",        sector: "data"        },
];

module.exports = { GREENHOUSE_COMPANIES };
