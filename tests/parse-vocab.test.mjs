import assert from "node:assert/strict";
import test from "node:test";
import { parseVocabularyText, toDbRow } from "../scripts/parse-vocab.mjs";

test("parses multiple example phrases from a delimited CSV column", () => {
  const [word] = parseVocabularyText(
    "id,word,example_phrases\n1,adapt,\"Animals adapt|People adapt, too\""
  );

  assert.deepEqual(word.example_phrases, ["Animals adapt", "People adapt, too"]);
  assert.deepEqual(toDbRow(word).example_phrases, word.example_phrases);
});

test("collects numbered example phrase columns", () => {
  const [word] = parseVocabularyText(
    "word,example_phrase_1,example_phrase_2\nadapt,Animals adapt,People adapt"
  );

  assert.deepEqual(word.example_phrases, ["Animals adapt", "People adapt"]);
});

test("pairs numbered English examples with their matching translations", () => {
  const [word] = parseVocabularyText([
    "id,word,example_en,example_th,example_en_2,example_th_2,example_en_3,example_th_3",
    '1,adapt,"Animals adapt","สัตว์ปรับตัว","People adapt","คนปรับตัว","Plants adapt","พืชปรับตัว"'
  ].join("\n"));

  assert.deepEqual(word.example_phrases, ["Animals adapt", "People adapt", "Plants adapt"]);
  assert.deepEqual(word.example_translations, ["สัตว์ปรับตัว", "คนปรับตัว", "พืชปรับตัว"]);
  assert.deepEqual(toDbRow(word).example_translations, word.example_translations);
});

test("parses JSON arrays of example phrases", () => {
  const [word] = parseVocabularyText(
    'word,example_phrases\nadapt,"[""Animals adapt"",""People adapt""]"'
  );

  assert.deepEqual(word.example_phrases, ["Animals adapt", "People adapt"]);
});
