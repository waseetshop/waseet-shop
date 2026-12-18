import assert from "node:assert/strict";
import test from "node:test";
import { runPageSpeed } from "../src/integrations/pagespeed.mjs";
import { publishScanJob } from "../src/integrations/qstash.mjs";

test("maps PageSpeed lab metrics without claiming field data", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ lighthouseResult: { fetchTime: "2026-01-01T00:00:00Z", categories: { performance: { score: 0.72 } }, audits: { "largest-contentful-paint": { numericValue: 2500 } } } }), { status: 200 });
  const result = await runPageSpeed("https://example.com", { apiKey: "test", fetchImpl });
  assert.equal(result.performanceScore, 72);
  assert.equal(result.httpStatus, 200);
  assert.equal(result.metrics.lcpMs, 2500);
  assert.equal(result.fieldDataAvailable, false);
});

test("publishes a signed QStash job contract", async () => {
  let request;
  const fetchImpl = async (url, options) => { request = { url, options }; return new Response(JSON.stringify({ messageId: "msg_1" }), { status: 200 }); };
  const result = await publishScanJob("scan_1", { token: "secret", workerUrl: "https://engine.example/jobs/scan", fetchImpl });
  assert.equal(result.messageId, "msg_1");
  assert.match(request.options.headers.Authorization, /^Bearer /);
  assert.deepEqual(JSON.parse(request.options.body), { scanId: "scan_1" });
});

test("does not publish without credentials", async () => {
  await assert.rejects(() => publishScanJob("scan_1", { token: "", workerUrl: "" }), /QSTASH_TOKEN/);
});
