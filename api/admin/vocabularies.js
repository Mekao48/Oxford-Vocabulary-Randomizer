import { createClient } from "@supabase/supabase-js";
import {
  isAdminSessionValid,
  isLocalDevelopmentRequest,
  isSameOrigin,
  LOCAL_ADMIN_SESSION_SECRET,
  sendJson
} from "../../lib/admin-auth.js";
import { parseVocabularyText, toDbRow } from "../../scripts/parse-vocab.mjs";

const MAX_CSV_BYTES = 1024 * 1024;
const MAX_IMPORT_ROWS = 1000;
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

function parseCsvImport(csv) {
  if (Buffer.byteLength(csv, "utf8") > MAX_CSV_BYTES) {
    throw new Error("ไฟล์ CSV ต้องมีขนาดไม่เกิน 1 MB");
  }

  const parsed = parseVocabularyText(csv, MAX_IMPORT_ROWS + 1);
  if (parsed.length > MAX_IMPORT_ROWS) {
    throw new Error(`นำเข้าได้ครั้งละไม่เกิน ${MAX_IMPORT_ROWS} รายการ`);
  }

  const rows = parsed.map(toDbRow);
  const ids = new Set();
  for (const [index, row] of rows.entries()) {
    if (!row.word || !row.meaning) {
      throw new Error(`แถวที่ ${index + 1} ต้องมี word และ meaning`);
    }

    for (const field of ["word", "pronunciation", "part_of_speech", "meaning", "example_en", "example_th"]) {
      if (row[field].length > MAX_LENGTHS[field]) {
        throw new Error(`แถวที่ ${index + 1} ช่อง ${field} ยาวเกินไป`);
      }
    }

    for (const field of ["example_phrases", "example_translations"]) {
      if (row[field].join("\n").length > MAX_LENGTHS[field]) {
        throw new Error(`แถวที่ ${index + 1} ช่อง ${field} ยาวเกินไป`);
      }
    }

    if (row.id !== undefined) {
      if (ids.has(row.id)) throw new Error(`พบ ID ซ้ำในไฟล์: ${row.id}`);
      ids.add(row.id);
    }
  }
  return rows;
}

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
  const authenticated = isAdminSessionValid(req, sessionSecret) ||
    (isLocalDevelopmentRequest(req) && isAdminSessionValid(req, LOCAL_ADMIN_SESSION_SECRET));
  if (!authenticated) {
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

  if (typeof body.csv === "string") {
    let rows;
    try {
      rows = parseCsvImport(body.csv);
    } catch (error) {
      return sendJson(res, 400, { error: error.message || "ไฟล์ CSV ไม่ถูกต้อง" });
    }

    try {
      const client = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { error } = await client.from("vocabularies").upsert(rows, { onConflict: "id" });
      if (error) {
        console.error("Admin vocabulary CSV import failed:", error.message);
        return sendJson(res, 500, { error: "นำเข้า CSV ไม่สำเร็จ ตรวจสอบข้อมูลและ ID ในไฟล์" });
      }

      let warning = "";
      if (rows.some((row) => row.id !== undefined)) {
        const { error: sequenceError } = await client.rpc("reset_vocab_id_sequence");
        if (sequenceError) {
          console.error("Admin vocabulary ID sequence reset failed:", sequenceError.message);
          warning = "นำเข้าข้อมูลแล้ว แต่รีเซ็ตลำดับ ID ไม่สำเร็จ";
        }
      }
      return sendJson(res, 201, { imported: rows.length, warning });
    } catch (error) {
      console.error("Admin vocabulary CSV import API failed:", error);
      return sendJson(res, 500, { error: "ไม่สามารถเชื่อมต่อฐานข้อมูลเพื่อนำเข้า CSV ได้" });
    }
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
