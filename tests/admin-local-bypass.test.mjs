import assert from "node:assert/strict";
import test from "node:test";
import sessionHandler from "../api/admin/session.js";
import { isAdminSessionValid, LOCAL_ADMIN_SESSION_SECRET } from "../lib/admin-auth.js";

function createRequest({ method = "POST", host = "localhost:3000", remoteAddress = "::1", body, cookie } = {}) {
  return {
    method,
    headers: {
      host,
      cookie,
      "x-forwarded-proto": undefined
    },
    socket: { remoteAddress },
    body
  };
}

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end(body) {
      this.body = body;
    }
  };
}

test("local development accepts admin and issues a local-only session", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousPassword = process.env.ADMIN_PASSWORD;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  process.env.NODE_ENV = "development";
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_SESSION_SECRET;

  try {
    const loginResponse = createResponse();
    sessionHandler(
      createRequest({ body: { password: "admin" } }),
      loginResponse
    );

    assert.equal(loginResponse.statusCode, 200);
    assert.equal(JSON.parse(loginResponse.body).authenticated, true);
    const cookie = loginResponse.headers["Set-Cookie"].split(";")[0];
    assert.equal(isAdminSessionValid(createRequest({ cookie }), LOCAL_ADMIN_SESSION_SECRET), true);

    const remoteResponse = createResponse();
    sessionHandler(
      createRequest({ remoteAddress: "192.168.1.10", body: { password: "admin" } }),
      remoteResponse
    );
    assert.equal(remoteResponse.statusCode, 503);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = previousSecret;
  }
});

test("production never accepts the local admin shortcut", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousPassword = process.env.ADMIN_PASSWORD;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  process.env.NODE_ENV = "production";
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_SESSION_SECRET;

  try {
    const response = createResponse();
    sessionHandler(createRequest({ body: { password: "admin" } }), response);
    assert.equal(response.statusCode, 503);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = previousSecret;
  }
});
