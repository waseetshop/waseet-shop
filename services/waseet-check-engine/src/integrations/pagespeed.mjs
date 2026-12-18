const endpoint = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export async function runPageSpeed(url, { apiKey = process.env.PAGESPEED_API_KEY, fetchImpl = fetch } = {}) {
  const query = new URLSearchParams({ url, strategy: "mobile", category: "performance" });
  if (apiKey) query.set("key", apiKey);
  const startedAt = performance.now();
  const response = await fetchImpl(`${endpoint}?${query}`, { signal: AbortSignal.timeout(90_000) });
  const rawBody = await response.text();
  const durationMs = Math.round(performance.now() - startedAt);
  const responseBytes = Buffer.byteLength(rawBody);
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new Error(`PageSpeed returned invalid JSON (HTTP ${response.status})`);
  }
  if (!response.ok) {
    const message = payload?.error?.message ?? `PageSpeed returned HTTP ${response.status}`;
    const error = new Error(message);
    error.httpStatus = response.status;
    error.durationMs = durationMs;
    error.responseBytes = responseBytes;
    throw error;
  }

  const lighthouse = payload.lighthouseResult;
  const audits = lighthouse?.audits ?? {};
  const metric = (key) => audits[key]?.numericValue ?? null;
  return {
    source: "pagespeed-lighthouse-lab",
    httpStatus: response.status,
    durationMs,
    responseBytes,
    strategy: "mobile",
    fetchedAt: lighthouse?.fetchTime ?? new Date().toISOString(),
    performanceScore: Math.round((lighthouse?.categories?.performance?.score ?? 0) * 100),
    metrics: {
      fcpMs: metric("first-contentful-paint"),
      lcpMs: metric("largest-contentful-paint"),
      cls: metric("cumulative-layout-shift"),
      tbtMs: metric("total-blocking-time"),
      speedIndexMs: metric("speed-index"),
    },
    fieldDataAvailable: Boolean(payload.loadingExperience?.metrics),
  };
}
