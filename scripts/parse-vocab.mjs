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
  example_translations: "example_translations",
  example_phrases: "example_phrases",
  example_phrase: "example_phrases",
  example_sentences: "example_phrases",
  example_sentence: "example_phrases",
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
  const rawPhrases = item.example_phrases ?? item.example_sentences ?? [];
  let examplePhrases = rawPhrases;
  if (!Array.isArray(rawPhrases)) {
    const phraseText = String(rawPhrases).trim();
    if (phraseText.startsWith("[")) {
      examplePhrases = JSON.parse(phraseText);
      if (!Array.isArray(examplePhrases)) {
        throw new Error("ประโยคตัวอย่างต้องระบุเป็นรายการประโยค");
      }
    } else {
      examplePhrases = phraseText ? phraseText.split(/\r?\n|\s*\|\s*/) : [];
    }
  }

  const rawTranslations = item.example_translations ?? [];
  let exampleTranslations = rawTranslations;
  if (!Array.isArray(rawTranslations)) {
    const translationText = String(rawTranslations).trim();
    if (translationText.startsWith("[")) {
      exampleTranslations = JSON.parse(translationText);
      if (!Array.isArray(exampleTranslations)) {
        throw new Error("คำแปลประโยคตัวอย่างต้องระบุเป็นรายการคำแปล");
      }
    } else {
      exampleTranslations = translationText ? translationText.split(/\r?\n|\s*\|\s*/) : [];
    }
  }

  const normalizedPhrases = examplePhrases.map((phrase) => String(phrase).trim());
  const normalizedTranslations = exampleTranslations.map((translation) => String(translation).trim());
  const pairedExamples = normalizedPhrases
    .map((phrase, index) => ({ phrase, translation: normalizedTranslations[index] || "" }))
    .filter((example) => example.phrase);

  return {
    id: explicitId(item.id) ?? (fallbackId || null),
    word: String(item.word ?? "").trim(),
    pronunciation: String(item.pronunciation ?? item.reading ?? "").trim(),
    part_of_speech: String(item.part_of_speech ?? item.pos ?? "").trim(),
    meaning: String(item.meaning ?? item.translation ?? "").trim(),
    example_en: String(item.example_en ?? item.example ?? "").trim(),
    example_th: String(item.example_th ?? item.example_translation ?? "").trim(),
    example_phrases: pairedExamples.map((example) => example.phrase),
    example_translations: pairedExamples.map((example) => example.translation),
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
    throw new Error("กรุณาเลือกไฟล์รายการคำศัพท์ก่อนนำเข้า");
  }

  let parsedList = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let json;
    try {
      json = JSON.parse(trimmed);
    } catch {
      throw new Error("รูปแบบไฟล์ไม่ถูกต้อง กรุณาตรวจสอบข้อมูลแล้วลองอีกครั้ง");
    }
    const arr = Array.isArray(json) ? json : [json];
    parsedList = arr.map((item) => normalizeWord(item));
  } else {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
    if (lines.length === 0) throw new Error("ไม่พบข้อมูลในไฟล์รายการคำศัพท์");

    const firstCols = parseCsvLine(lines[0]);
    const hasHeader = firstCols.some((col) => col.replace(/^\uFEFF/, "").trim().toLowerCase() === "word");
    const indexMap = hasHeader ? headerIndexMap(firstCols) : null;
    const exampleEnIndexes = hasHeader
      ? getNumberedColumnIndexes(firstCols, "example_en", indexMap.example_en)
      : [];
    const exampleThIndexes = hasHeader
      ? getNumberedColumnIndexes(firstCols, "example_th", indexMap.example_th)
      : [];
    const examplePhraseIndexes = hasHeader
      ? firstCols.reduce((indexes, col, index) => {
        const key = col.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s-]+/g, "_");
        if (/^example_(?:en_)?(?:phrase|phrases|sentence|sentences)_?\d+$/.test(key) ||
            /^example_\d+$/.test(key)) indexes.push(index);
        return indexes;
      }, [])
      : [];
    const startIdx = hasHeader ? 1 : 0;

    for (let i = startIdx; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (indexMap) {
        const raw = {};
        for (const [field, index] of Object.entries(indexMap)) {
          raw[field] = cols[index] ?? "";
        }
        if (exampleEnIndexes.length > 1 || (exampleEnIndexes.length === 1 && exampleEnIndexes[0] !== indexMap.example_en)) {
          raw.example_phrases = exampleEnIndexes.map((index) => cols[index] ?? "");
          raw.example_translations = exampleThIndexes.map((index) => cols[index] ?? "");
        } else if (examplePhraseIndexes.length > 0) {
          raw.example_phrases = examplePhraseIndexes.map((index) => cols[index] ?? "");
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
    throw new Error("ไม่พบคำศัพท์ในไฟล์ กรุณาตรวจสอบว่ามีคอลัมน์ word และมีข้อมูลอย่างน้อย 1 รายการ");
  }
  return validWords;
}

function getNumberedColumnIndexes(headers, field, baseIndex) {
  const numbered = headers.reduce((columns, header, index) => {
    const key = header.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s-]+/g, "_");
    const match = key.match(new RegExp(`^${field}_(\\d+)$`));
    if (match) columns.push({ number: Number(match[1]), index });
    return columns;
  }, []);

  if (baseIndex !== undefined) numbered.push({ number: 1, index: baseIndex });
  return numbered
    .sort((a, b) => a.number - b.number || a.index - b.index)
    .filter((column, index, columns) => index === 0 || column.number !== columns[index - 1].number)
    .map((column) => column.index);
}

export function toDbRow(word) {
  const row = {
    word: word.word,
    pronunciation: word.pronunciation,
    part_of_speech: word.part_of_speech,
    meaning: word.meaning,
    example_en: word.example_en,
    example_th: word.example_th,
    example_phrases: word.example_phrases,
    example_translations: word.example_translations,
  };
  if (explicitId(word.id)) row.id = word.id;
  return row;
}
