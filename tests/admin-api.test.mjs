import assert from "node:assert/strict";
import test from "node:test";
import adminSessionHandler from "../api/admin/session.js";
import adminVocabulariesHandler from "../api/admin/vocabularies.js";

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body = "") {
      this.body = body;
    }
  };
}

async function withAdminConfig(callback) {
  const previous = {
    password: process.env.ADMIN_PASSWORD,
    secret: process.env.ADMIN_SESSION_SECRET,
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY
  };
  process.env.ADMIN_PASSWORD = "test-admin-password";
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-at-least-32-characters";
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-test-key";
  try {
    return await callback();
  } finally {
    for (const [key, value] of Object.entries({
      ADMIN_PASSWORD: previous.password,
      ADMIN_SESSION_SECRET: previous.secret,
      SUPABASE_URL: previous.supabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: previous.serviceKey
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("admin session reports missing environment requirements", () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    password: process.env.ADMIN_PASSWORD,
    secret: process.env.ADMIN_SESSION_SECRET
  };
  process.env.NODE_ENV = "production";
  process.env.ADMIN_PASSWORD = "short";
  process.env.ADMIN_SESSION_SECRET = "also-short";

  try {
    const response = createResponse();
    adminSessionHandler({
      method: "POST",
      headers: {},
      body: { password: "anything" }
    }, response);
    const payload = JSON.parse(response.body);
    assert.equal(response.statusCode, 503);
    assert.match(payload.error, /ADMIN_PASSWORD must be at least 16 characters/);
    assert.match(payload.error, /ADMIN_SESSION_SECRET must be at least 32 characters/);
    assert.doesNotMatch(payload.error, /short|anything/);
  } finally {
    for (const [key, value] of Object.entries({
      NODE_ENV: previous.nodeEnv,
      ADMIN_PASSWORD: previous.password,
      ADMIN_SESSION_SECRET: previous.secret
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("admin password creates a signed HttpOnly session cookie", async () => withAdminConfig(async () => {
  const response = createResponse();
  adminSessionHandler({
    method: "POST",
    headers: { "x-forwarded-proto": "https" },
    body: { password: "test-admin-password" }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.match(response.headers["set-cookie"], /HttpOnly/);
  assert.match(response.headers["set-cookie"], /Secure/);
  const cookie = response.headers["set-cookie"].split(";")[0];

  const checkResponse = createResponse();
  adminSessionHandler({
    method: "GET",
    headers: { cookie }
  }, checkResponse);
  assert.deepEqual(JSON.parse(checkResponse.body), { authenticated: true });

  const [cookieName, token] = cookie.split("=");
  const [payload, signature] = token.split(".");
  const alteredSignature = `${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}`;
  const tamperedResponse = createResponse();
  adminSessionHandler({
    method: "GET",
    headers: { cookie: `${cookieName}=${payload}.${alteredSignature}` }
  }, tamperedResponse);
  assert.deepEqual(JSON.parse(tamperedResponse.body), { authenticated: false });
}));

test("admin vocabulary API rejects requests without an admin session", async () => {
  const response = createResponse();
  await adminVocabulariesHandler({
    method: "POST",
    headers: {
      origin: "https://example.test",
      host: "example.test"
    },
    body: { word: "word", meaning: "meaning" }
  }, response);
  assert.equal(response.statusCode, 401);
});

test("admin vocabulary API requires an admin session for CSV imports", async () => {
  const response = createResponse();
  await adminVocabulariesHandler({
    method: "POST",
    headers: {
      origin: "https://example.test",
      host: "example.test"
    },
    body: { csv: "word,meaning\nadapt,change" }
  }, response);
  assert.equal(response.statusCode, 401);
});

test("admin vocabulary API rejects invalid fields before database access", async () => withAdminConfig(async () => {
  const loginResponse = createResponse();
  adminSessionHandler({
    method: "POST",
    headers: {},
    body: { password: "test-admin-password" }
  }, loginResponse);
  const cookie = loginResponse.headers["set-cookie"].split(";")[0];

  const response = createResponse();
  await adminVocabulariesHandler({
    method: "POST",
    headers: {
      origin: "https://example.test",
      host: "example.test",
      cookie
    },
    body: { word: "", meaning: "meaning" }
  }, response);
  assert.equal(response.statusCode, 400);
}));

test("admin vocabulary API rejects invalid CSV rows before database access", async () => withAdminConfig(async () => {
  const loginResponse = createResponse();
  adminSessionHandler({
    method: "POST",
    headers: {},
    body: { password: "test-admin-password" }
  }, loginResponse);
  const cookie = loginResponse.headers["set-cookie"].split(";")[0];

  const response = createResponse();
  await adminVocabulariesHandler({
    method: "POST",
    headers: {
      origin: "https://example.test",
      host: "example.test",
      cookie
    },
    body: { csv: "word,meaning\nadapt," }
  }, response);
  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /word และ meaning/);
}));
