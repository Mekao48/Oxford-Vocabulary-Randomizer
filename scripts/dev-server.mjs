import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFiles } from "./env.mjs";
import adminSessionHandler from "../api/admin/session.js";
import adminVocabulariesHandler from "../api/admin/vocabularies.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicRoot = path.join(root, "public");
loadEnvFiles(root);

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, maxBytes = 16 * 1024) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBytes) {
      throw new Error(`Request body exceeds ${maxBytes} bytes.`);
    }
  }
  req.body = body ? JSON.parse(body) : {};
}

async function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return sendJson(res, 400, { error: "Invalid URL." });
  }

  const filePath = path.resolve(publicRoot, `.${pathname}`);
  const relativePath = path.relative(publicRoot, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return sendJson(res, 403, { error: "Forbidden." });
  }

  let target = filePath;
  try {
    if (fs.statSync(target).isDirectory()) target = path.join(target, "index.html");
    const stat = fs.statSync(target);
    if (!stat.isFile()) return sendJson(res, 404, { error: "Not found." });
    res.statusCode = 200;
    res.setHeader("Content-Type", mimeTypes[path.extname(target)] || "application/octet-stream");
    fs.createReadStream(target).pipe(res);
  } catch {
    sendJson(res, 404, { error: "Not found." });
  }
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname === "/api/admin/session") {
    try {
      if (req.method === "POST") await readJsonBody(req);
      return adminSessionHandler(req, res);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }
  if (pathname === "/api/admin/vocabularies") {
    try {
      if (req.method === "POST") await readJsonBody(req, 3 * 1024 * 1024);
      return await adminVocabulariesHandler(req, res);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }
  return serveStatic(req, res);
});

const port = Number(process.env.PORT) || 4173;
server.listen(port, () => {
  console.log(`Local app server listening on http://localhost:${port}`);
});
