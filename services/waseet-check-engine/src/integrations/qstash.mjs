import { Client, Receiver } from "@upstash/qstash";

export function qstashClient() {
  if (!process.env.QSTASH_TOKEN) throw new Error("QSTASH_TOKEN is not configured");
  return new Client({ token: process.env.QSTASH_TOKEN });
}

export async function publishScanJob(scanId, { forceFirstRetry = false, token = process.env.QSTASH_TOKEN, workerUrl = process.env.SCAN_WORKER_URL, fetchImpl } = {}) {
  if (!token) throw new Error("QSTASH_TOKEN is not configured");
  const url = workerUrl;
  if (!url) throw new Error("SCAN_WORKER_URL is not configured");
  if (fetchImpl) {
    const response = await fetchImpl(`https://qstash.upstash.io/v2/publish/${encodeURIComponent(url)}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Upstash-Deduplication-Id": scanId, "Upstash-Retries": "3" }, body: JSON.stringify(forceFirstRetry ? { scanId, forceFirstRetry } : { scanId }) });
    if (!response.ok) throw new Error(`QStash returned HTTP ${response.status}`);
    return response.json();
  }
  const headers = {};
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }
  return new Client({ token }).publishJSON({
    url,
    body: { scanId, forceFirstRetry },
    headers,
    retries: 3,
    timeout: "60s",
    deduplicationId: scanId,
    label: ["waseet-check", `scan-${scanId}`],
  });
}

export async function verifyQStash(rawBody, signature) {
  if (!signature) return false;
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!currentSigningKey || !nextSigningKey) throw new Error("QStash signing keys are not configured");
  const receiver = new Receiver({ currentSigningKey, nextSigningKey });
  try {
    return await receiver.verify({ body: rawBody, signature, url: process.env.SCAN_WORKER_URL });
  } catch {
    return false;
  }
}
