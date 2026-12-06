import {
  clearAdminSessionCookie,
  isAdminSessionValid,
  matchesSecret,
  sendJson,
  setAdminSessionCookie
} from "../../lib/admin-auth.js";

export default function handler(req, res) {
  if (req.method === "DELETE") {
    clearAdminSessionCookie(req, res);
    return sendJson(res, 200, { authenticated: false });
  }

  const sessionSecret = process.env.ADMIN_SESSION_SECRET || "";
  if ((process.env.ADMIN_PASSWORD || "").length < 16 || sessionSecret.length < 32) {
    return sendJson(res, 503, { error: "Admin access is not configured on the server." });
  }

  if (req.method === "GET") {
    return sendJson(res, 200, { authenticated: isAdminSessionValid(req, sessionSecret) });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const password = req.body && typeof req.body.password === "string" ? req.body.password : "";
  if (!matchesSecret(password, process.env.ADMIN_PASSWORD)) {
    return sendJson(res, 401, { error: "รหัสผู้ดูแลระบบไม่ถูกต้อง" });
  }

  setAdminSessionCookie(req, res, sessionSecret);
  return sendJson(res, 200, { authenticated: true });
}
