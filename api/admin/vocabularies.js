import { createClient } from "@supabase/supabase-js";
import { isAdminSessionValid, isSameOrigin, sendJson } from "../../lib/admin-auth.js";

const MAX_LENGTHS = {
  word: 150,
  pronunciation: 200,
  part_of_speech: 50,
  meaning: 2000,
  example_en: 2000,
  example_th: 2000,
  example_phrases: 4000,
  example_translations: 4000
};

function normalizeText(body, field) {
  const value = body[field] === undefined ? "" : body[field];
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (normalized.length > MAX_LENGTHS[field]) return null;
  return normalized;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  if (!isSameOrigin(req)) {
    return sendJson(res, 403, { error: "คำขอจากแหล่งที่มาไม่ถูกต้อง" });
  }

  const sessionSecret = process.env.ADMIN_SESSION_SECRET || "";
  if (!isAdminSessionValid(req, sessionSecret)) {
    return sendJson(res, 401, { error: "กรุณาเข้าสู่ระบบผู้ดูแลระบบใหม่" });
  }

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) {
    return sendJson(res, 503, { error: "ยังไม่ได้ตั้งค่า Supabase สำหรับเพิ่มคำศัพท์" });
  }

  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendJson(res, 400, { error: "ข้อมูลคำศัพท์ไม่ถูกต้อง" });
  }

  const word = {};
  for (const field of Object.keys(MAX_LENGTHS)) {
    word[field] = normalizeText(body, field);
    if (word[field] === null) {
      return sendJson(res, 400, { error: `ข้อมูลช่อง ${field} ยาวเกินไปหรือไม่ถูกต้อง` });
    }
  }
  word.example_phrases = word.example_phrases
    ? word.example_phrases.split(/\r?\n/).map((phrase) => phrase.trim()).filter(Boolean)
    : [];
  word.example_translations = word.example_translations
    ? word.example_translations.split(/\r?\n/).map((translation) => translation.trim())
    : [];
  if (!word.word || !word.meaning) {
    return sendJson(res, 400, { error: "กรุณากรอกคำศัพท์และความหมาย" });
  }

  try {
    const client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data, error } = await client
      .from("vocabularies")
      .insert(word)
      .select("id, word, pronunciation, part_of_speech, meaning, example_en, example_th, example_phrases, example_translations")
      .single();

    if (error) {
      console.error("Admin vocabulary insert failed:", error.message);
      return sendJson(res, 500, { error: "บันทึกคำศัพท์ไม่สำเร็จ ตรวจสอบฐานข้อมูลและลำดับ ID" });
    }
    return sendJson(res, 201, { vocabulary: data });
  } catch (error) {
    console.error("Admin vocabulary API failed:", error);
    return sendJson(res, 500, { error: "ไม่สามารถเชื่อมต่อฐานข้อมูลเพื่อเพิ่มคำศัพท์ได้" });
  }
}
