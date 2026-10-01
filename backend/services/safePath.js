/**
 * safePath.js
 *
 * Guards against path traversal and unsafe outbound URLs.
 *
 * Express decodes route params, so "..%2F.env" arrives as "../.env" — every
 * user-supplied id that ends up in a filesystem path must go through
 * safeJoin(), and every user/portal-supplied URL handed to Playwright must go
 * through isSafeHttpUrl().
 */

const path = require("path");
const net = require("net");

/** True when `name` is a single, harmless path segment. */
function isSafeSegment(name) {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    name.length <= 200 &&
    name !== "." &&
    name !== ".." &&
    !/[\/\\\0]/.test(name)
  );
}

/** Join `name` under `baseDir`, or return null if it would escape it. */
function safeJoin(baseDir, name) {
  if (!isSafeSegment(name)) return null;
  const base = path.resolve(baseDir);
  const full = path.resolve(base, name);
  return full.startsWith(base + path.sep) ? full : null;
}

function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (net.isIPv4(h)) {
    const [a, b] = h.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (net.isIPv6(h)) {
    return h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe80/.test(h) || h.startsWith("::ffff:");
  }
  return false;
}

/**
 * True for public http(s) URLs only — rejects file:, data:, chrome:, and
 * loopback / private-network hosts given as literals.
 */
function isSafeHttpUrl(raw) {
  let u;
  try {
    u = new URL(String(raw));
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  return !isPrivateHost(u.hostname);
}

/** True when `raw` is a safe URL whose host is `domain` or a subdomain of it. */
function isUrlOnDomain(raw, domain) {
  if (!isSafeHttpUrl(raw)) return false;
  const host = new URL(raw).hostname.toLowerCase();
  const d = domain.toLowerCase().replace(/^www\./, "");
  return host === d || host.endsWith("." + d);
}

module.exports = { isSafeSegment, safeJoin, isSafeHttpUrl, isUrlOnDomain };
