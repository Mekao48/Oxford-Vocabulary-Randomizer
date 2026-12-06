import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "ox5000_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
export const LOCAL_ADMIN_SESSION_SECRET = "ox5000-local-admin-session-only";

function hash(value) {
  return createHash("sha256").update(value).digest();
}

function secureCookie(req) {
  return process.env.NODE_ENV === "production" ||
    req.headers["x-forwarded-proto"] === "https";
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function isLocalDevelopmentRequest(req) {
  if (process.env.NODE_ENV === "production") return false;

  const remoteAddress = req.socket && req.socket.remoteAddress;
  if (!["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(remoteAddress)) return false;

  const host = String(req.headers.host || "").toLowerCase();
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
}

export function parseCookies(req) {
  const cookies = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = "";
    }
  }
  return cookies;
}

export function setAdminSessionCookie(req, res, secret) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = Buffer.from(String(expiresAt)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  const secure = secureCookie(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${payload}.${signature}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure}`
  );
}

export function clearAdminSessionCookie(req, res) {
  const secure = secureCookie(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`
  );
}

export function isAdminSessionValid(req, secret) {
  if (!secret) return false;
  const value = parseCookies(req)[COOKIE_NAME] || "";
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
  const expiresAt = Number(Buffer.from(payload, "base64url").toString("utf8"));
  return Number.isSafeInteger(expiresAt) && expiresAt > Math.floor(Date.now() / 1000);
}

export function matchesSecret(candidate, expected) {
  return timingSafeEqual(hash(String(candidate)), hash(String(expected)));
}

export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const requestHost = req.headers["x-forwarded-host"] || req.headers.host;
    return Boolean(requestHost) && originHost === requestHost;
  } catch {
    return false;
  }
}
