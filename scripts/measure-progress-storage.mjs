import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "oxford_5000_vocabulary_flashcard.html");
const html = fs.readFileSync(appPath, "utf8");
const helpersStart = html.indexOf("    function createShuffleSeed()");
const helpersEnd = html.indexOf("    function speakCurrentWord(e)", helpersStart);

if (helpersStart < 0 || helpersEnd < 0) {
  throw new Error("Could not locate progress chunk helpers in the app.");
}

const state = {
  words: Array.from({ length: 1000 }, (_, index) => ({ id: index + 1 })),
  orderIds: [],
  chunksByName: new Map(),
  shuffleSeed: null,
  vocabularySignature: null
};
const helpers = new Function(
  "state",
  `${html.slice(helpersStart, helpersEnd)}; return { prepareAccountChunks, encodeSeenChunks, decodeSeenChunks };`
)(state);

const username = "storage-test";
const shuffleSeed = "1234567890";
const updatedAt = "2026-12-07T00:00:00.000Z";
const wordCounts = [1, 10, 100, 250, 500, 501, 750, 900, 990, 1000];

helpers.prepareAccountChunks(shuffleSeed);

function byteLength(value) {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

function measureProgress(count, cycleComplete = false) {
  const seenIds = new Set(state.orderIds.slice(0, count));
  const lastWordId = cycleComplete || count === 0 ? null : state.orderIds[count - 1];

  const oldRow = {
    username,
    seen_word_ids: [...seenIds],
    last_word_id: lastWordId,
    updated_at: updatedAt
  };

  const idsForChunks = new Set(seenIds);
  if (lastWordId !== null) idsForChunks.delete(lastWordId);
  const { completedChunks, partialIds } = helpers.encodeSeenChunks(idsForChunks);
  const newRow = {
    username,
    seen_word_ids: [],
    shuffle_seed: shuffleSeed,
    completed_chunks: completedChunks,
    partial_word_ids: partialIds,
    last_word_id: lastWordId,
    vocabulary_signature: state.vocabularySignature,
    updated_at: updatedAt
  };

  const restored = helpers.decodeSeenChunks(completedChunks, partialIds);
  if (lastWordId !== null) restored.add(lastWordId);
  assert.deepEqual([...restored].sort((a, b) => a - b), [...seenIds].sort((a, b) => a - b));

  const oldBytes = byteLength(oldRow);
  const newBytes = byteLength(newRow);
  return {
    oldBytes,
    newBytes,
    savedBytes: oldBytes - newBytes,
    savedPercent: ((oldBytes - newBytes) / oldBytes) * 100,
    chunks: completedChunks.length,
    partialIds: partialIds.length
  };
}

console.log("Approximate Supabase progress-row JSON size for 1,000 words");
console.log("UTF-8 bytes; excludes PostgreSQL JSONB/page/index overhead");
console.log("Words (% of 1,000)\tOld B\tNew B\tSaved B\tSaved %\tChunks\tPartial IDs");

for (const count of wordCounts) {
  const result = measureProgress(count);
  const percent = (count / 10).toFixed(1);
  console.log(
    `${count} (${percent}%)\t${result.oldBytes}\t${result.newBytes}\t${result.savedBytes}\t` +
    `${result.savedPercent.toFixed(1)}%\t${result.chunks}\t${result.partialIds}`
  );
}

const complete = measureProgress(1000, true);
console.log(
  `Cycle complete\t${complete.oldBytes}\t${complete.newBytes}\t${complete.savedBytes}\t` +
  `${complete.savedPercent.toFixed(1)}%\t${complete.chunks}\t${complete.partialIds}`
);
