import {
  clearAdminSessionCookie,
  isLocalDevelopmentRequest,
  isAdminSessionValid,
  LOCAL_ADMIN_SESSION_SECRET,
  matchesSecret,
  sendJson,
  setAdminSessionCookie
} from "../../lib/admin-auth.js";

export default function handler(req, res) {
  if (req.method === "DELETE") {
    clearAdminSessionCookie(req, res);
    return sendJson(res, 200, { authenticated: false });
  }

  const isLocal = isLocalDevelopmentRequest(req);
  const sessionSecret = process.env.ADMIN_SESSION_SECRET || "";
  const configured = (process.env.ADMIN_PASSWORD || "").length >= 16 && sessionSecret.length >= 32;
  const configurationError = "ระบบผู้ดูแลยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลเว็บไซต์";

  if (req.method === "GET") {
    if (!configured && !isLocal) {
      return sendJson(res, 503, { error: configurationError });
    }
    return sendJson(res, 200, {
      authenticated: isAdminSessionValid(req, sessionSecret) ||
        (isLocal && isAdminSessionValid(req, LOCAL_ADMIN_SESSION_SECRET))
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return sendJson(res, 405, { error: "ไม่สามารถดำเนินการได้ กรุณาลองใหม่อีกครั้ง" });
  }

  const password = req.body && typeof req.body.password === "string" ? req.body.password : "";
  if (isLocal && password === "admin") {
    setAdminSessionCookie(req, res, LOCAL_ADMIN_SESSION_SECRET);
    return sendJson(res, 200, { authenticated: true });
  }

  if (!configured) {
    return sendJson(res, 503, { error: configurationError });
  }

  if (!matchesSecret(password, process.env.ADMIN_PASSWORD)) {
    return sendJson(res, 401, { error: "รหัสผู้ดูแลระบบไม่ถูกต้อง" });
  }

  setAdminSessionCookie(req, res, sessionSecret);
  return sendJson(res, 200, { authenticated: true });
}
