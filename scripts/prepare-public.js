import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
fs.mkdirSync(pub, { recursive: true });

const htmlPath = path.join(root, "oxford_5000_vocabulary_flashcard.html");
const html = fs.readFileSync(htmlPath);
fs.writeFileSync(path.join(pub, "index.html"), html);
fs.writeFileSync(path.join(pub, "oxford_5000_vocabulary_flashcard.html"), html);

if (!fs.existsSync(path.join(pub, "supabase-config.js"))) {
  throw new Error("public/supabase-config.js is missing. Run scripts/write-config.js first.");
}

console.log("Copied the flashcard app to public/index.html");
