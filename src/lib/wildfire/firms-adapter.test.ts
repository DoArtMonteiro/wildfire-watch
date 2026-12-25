import assert from "node:assert/strict";
import test from "node:test";
import { fetchFireDetailPoints } from "./firms-adapter";
import { FIRMS_SOURCE_LABEL } from "./firms-cache";
import { FIRMS_VIIRS_DATASET, FIRMS_VIIRS_SNPP_DATASET } from "./firms-dataset";

const bbox: [number, number, number, number] = [-9, 38, -8, 39];
const point = { id: "a", lat: 38.7, lng: -8.1, frpMw: 12, confidencePct: 65, detectedAt: "2026-12-25T12:00:00.000Z" };

test("detail points are used only over a snapshot from the same satellite", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ version: 1, source: FIRMS_SOURCE_LABEL, generatedAt: "2026-12-25T13:00:00.000Z", bbox, days: 3, points: [point] });
  try {
    assert.equal((await fetchFireDetailPoints(bbox, { datasetId: FIRMS_VIIRS_DATASET.id })).length, 1);
    await assert.rejects(fetchFireDetailPoints(bbox, { datasetId: FIRMS_VIIRS_SNPP_DATASET.id }), /another satellite/);
  } finally {
    globalThis.fetch = original;
  }
});
