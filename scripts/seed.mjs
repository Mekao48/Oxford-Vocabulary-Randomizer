import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadEnvFiles } from "./env.mjs";
import { parseVocabularyText, toDbRow } from "./parse-vocab.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const csvPath = path.join(root, "oxford_5000_vocab_1000.csv");
const checkOnly = process.argv.includes("--check");

const csv = fs.readFileSync(csvPath, "utf8");
const words = parseVocabularyText(csv, 5000);
const missingCore = words.filter((word) => !word.pronunciation || !word.part_of_speech || !word.meaning);
const ids = words.map((word) => word.id).filter(Boolean);
const uniqueIds = new Set(ids);

console.log(`parsed=${words.length}`);
console.log(`with_id=${ids.length} unique_ids=${uniqueIds.size}`);
console.log(`missing_pronunciation_pos_or_meaning=${missingCore.length}`);
console.log(`first=${words[0].id} ${words[0].word} | ${words[0].pronunciation} | ${words[0].part_of_speech}`);
const last = words[words.length - 1];
console.log(`last=${last.id} ${last.word} | ${last.pronunciation} | ${last.part_of_speech}`);

if (words.length !== 1000 || ids.length !== 1000 || uniqueIds.size !== 1000 || missingCore.length !== 0) {
  console.error("CSV parse check failed.");
  process.exit(1);
}

if (checkOnly) {
  console.log("CSV structure check passed.");
  process.exit(0);
}

loadEnvFiles(root);

const url = process.env.SUPABASE_URL || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !serviceKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local before seeding.");
  process.exit(1);
}

const { createClient } = await import("@supabase/supabase-js");
const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const rows = words.map(toDbRow);
const chunkSize = 200;

for (let i = 0; i < rows.length; i += chunkSize) {
  const chunk = rows.slice(i, i + chunkSize);
  const { error } = await supabase.from("vocabularies").upsert(chunk, { onConflict: "id" });
  if (error) {
    console.error(`Upsert failed at row ${i + 1}: ${error.message}`);
    process.exit(1);
  }
  console.log(`upserted ${Math.min(i + chunk.length, rows.length)} / ${rows.length}`);
}

const { error: sequenceError } = await supabase.rpc("reset_vocab_id_sequence");
if (sequenceError) {
  console.warn(`Could not reset the id sequence: ${sequenceError.message}`);
  console.warn("Run this in the Supabase SQL Editor: select public.reset_vocab_id_sequence();");
}

const { count, error: countError } = await supabase
  .from("vocabularies")
  .select("id", { count: "exact", head: true });

if (countError) {
  console.error(`Seed wrote rows, but counting them failed: ${countError.message}`);
  process.exit(1);
}

console.log(`vocabularies count=${count}`);
