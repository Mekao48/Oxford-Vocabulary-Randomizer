const HEADER_ALIASES = {
  id: "id",
  word: "word",
  pronunciation: "pronunciation",
  reading: "pronunciation",
  part_of_speech: "part_of_speech",
  pos: "part_of_speech",
  meaning: "meaning",
  translation: "meaning",
  example_en: "example_en",
  example: "example_en",
  example_th: "example_th",
  example_translation: "example_th",
};

export function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

function explicitId(value) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function normalizeWord(item, fallbackId = null) {
  return {
    id: explicitId(item.id) ?? (fallbackId || null),
    word: String(item.word ?? "").trim(),
    pronunciation: String(item.pronunciation ?? item.reading ?? "").trim(),
    part_of_speech: String(item.part_of_speech ?? item.pos ?? "").trim(),
    meaning: String(item.meaning ?? item.translation ?? "").trim(),
    example_en: String(item.example_en ?? item.example ?? "").trim(),
    example_th: String(item.example_th ?? item.example_translation ?? "").trim(),
  };
}

function headerIndexMap(cols) {
  const map = {};
  cols.forEach((raw, index) => {
    const key = raw.replace(/^\uFEFF/, "").trim().toLowerCase();
    const field = HEADER_ALIASES[key];
    if (field && map[field] === undefined) map[field] = index;
  });
  return map;
}

export function parseVocabularyText(rawText, limit = 5000) {
  const trimmed = stripBom(String(rawText ?? "")).trim();
  if (!trimmed) {
    throw new Error("กรุณาวางข้อมูลหรือเลือกไฟล์คำศัพท์ก่อนนำเข้า");
  }

  let parsedList = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const json = JSON.parse(trimmed);
    const arr = Array.isArray(json) ? json : [json];
    parsedList = arr.map((item) => normalizeWord(item));
  } else {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
    if (lines.length === 0) throw new Error("ไม่พบข้อมูลในไฟล์ CSV");

    const firstCols = parseCsvLine(lines[0]);
    const hasHeader = firstCols.some((col) => col.replace(/^\uFEFF/, "").trim().toLowerCase() === "word");
    const indexMap = hasHeader ? headerIndexMap(firstCols) : null;
    const startIdx = hasHeader ? 1 : 0;

    for (let i = startIdx; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (indexMap) {
        const raw = {};
        for (const [field, index] of Object.entries(indexMap)) {
          raw[field] = cols[index] ?? "";
        }
        parsedList.push(normalizeWord(raw));
      } else if (cols[0]) {
        parsedList.push(normalizeWord({
          word: cols[0] || "",
          pronunciation: cols[1] || "",
          part_of_speech: cols[2] || "",
          meaning: cols[3] || "",
          example_en: cols[4] || "",
          example_th: cols[5] || "",
        }));
      }
    }
  }

  const validWords = parsedList.filter((word) => word.word.length > 0).slice(0, limit);
  if (validWords.length === 0) {
    throw new Error("ไม่พบรายการคำศัพท์ที่ถูกต้อง (ต้องมีฟิลด์ word อย่างน้อย 1 คำ)");
  }
  return validWords;
}

export function toDbRow(word) {
  const row = {
    word: word.word,
    pronunciation: word.pronunciation,
    part_of_speech: word.part_of_speech,
    meaning: word.meaning,
    example_en: word.example_en,
    example_th: word.example_th,
  };
  if (explicitId(word.id)) row.id = word.id;
  return row;
}
