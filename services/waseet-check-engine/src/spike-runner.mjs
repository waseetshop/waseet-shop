import { writeFile } from "node:fs/promises";
import { safeFetchHtml } from "./security/safe-fetch.mjs";
import { runPageSpeed } from "./integrations/pagespeed.mjs";
import { publishScanJob } from "./integrations/qstash.mjs";

const target = process.argv[2] ?? "https://www.waseet-shop.com/";
const results = { target, runtime: process.version, generatedAt: new Date().toISOString(), checks: {} };

async function capture(name, action) {
  const started = Date.now();
  try {
    const data = await action();
    results.checks[name] = { status: "passed", durationMs: Date.now() - started, data };
  } catch (error) {
    const missingCredential = /not configured|API key|api key/i.test(error.message);
    results.checks[name] = { status: missingCredential ? "blocked" : "failed", durationMs: Date.now() - started, error: error.message };
  }
}

await capture("safeFetch", async () => {
  const response = await safeFetchHtml(target);
  return {
    requestedUrl: response.requestedUrl,
    finalUrl: response.finalUrl,
    status: response.status,
    bytes: response.bytes,
    redirects: response.redirects,
    connectedAddress: response.connectedAddress,
    title: response.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null,
  };
});
await capture("pageSpeed", () => runPageSpeed(target));
await capture("qstash", () => publishScanJob("spike-test-only"));

await writeFile(new URL("../spike-result.json", import.meta.url), `${JSON.stringify(results, null, 2)}\n`);
const safe = results.checks.safeFetch;
const pageSpeed = results.checks.pageSpeed;
const sampleResponse = {
  reportId: "WC-SPIKE-000001",
  reportToken: "spike_example_not_public",
  status: safe?.status === "passed" && pageSpeed?.status === "passed" ? "completed" : "partial",
  url: safe?.data?.finalUrl ?? target,
  createdAt: results.generatedAt,
  scoreVersion: "1.0",
  overallScore: null,
  scores: {
    performance: pageSpeed?.data?.performanceScore ?? null,
    mobile: null,
    seo: null,
    security: null,
    ux: null,
    cta: null,
    contact: null,
  },
  rawMetrics: {
    httpStatus: safe?.data?.status ?? null,
    htmlBytes: safe?.data?.bytes ?? null,
    finalUrl: safe?.data?.finalUrl ?? null,
    title: safe?.data?.title ?? null,
    connectedAddress: safe?.data?.connectedAddress ?? null,
    pageSpeed: pageSpeed?.data ?? null,
  },
  notices: [
    ...(pageSpeed?.status !== "passed" ? ["تعذر قياس مؤشرات الأداء في هذا التشغيل؛ لم تُحتسب درجة الأداء."] : []),
    ...(results.checks.qstash?.status !== "passed" ? ["اختبار الطابور الحي ينتظر تهيئة بيانات QStash."] : []),
  ],
};
await writeFile(new URL("../sample-scan-response.json", import.meta.url), `${JSON.stringify(sampleResponse, null, 2)}\n`);
console.log(JSON.stringify(results, null, 2));
if (results.checks.safeFetch?.status !== "passed") process.exitCode = 1;
