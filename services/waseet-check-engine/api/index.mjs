import crypto from "node:crypto";
import { safeFetchHtml } from "../src/security/safe-fetch.mjs";
import { classifyIp } from "../src/security/ip-policy.mjs";
import { normalizePublicUrl } from "../src/security/url-policy.mjs";
import { runPageSpeed } from "../src/integrations/pagespeed.mjs";
import { checkConfig } from "../src/config.mjs";
import { assertDb, db } from "../src/db.mjs";
import { publishScanJob, verifyQStash } from "../src/integrations/qstash.mjs";
import { runScan } from "../src/scan-engine.mjs";

function json(response, status, payload) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

function applyCors(request, response) {
  const origin = String(request.headers.origin ?? "");
  const allowed = origin === "https://www.waseet-shop.com"
    || origin === "https://waseet-shop.com"
    || /^https:\/\/waseet-shop(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)
    || /^http:\/\/localhost:\d+$/i.test(origin);
  if (allowed) response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function authorized(request) {
  const expected = process.env.STAGING_GATE_TOKEN;
  if (!expected) return false;
  const received = String(request.headers["x-gate-token"] ?? "");
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function reportCode() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `WC-${date}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function readRawBody(request, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) return reject(new Error("Request body too large"));
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

async function parseJson(request) {
  const raw = await readRawBody(request);
  try { return raw ? JSON.parse(raw) : {}; }
  catch { throw new Error("Invalid JSON body"); }
}

async function getReportByToken(token) {
  if (!token || token.length < 32) return null;
  const supabase = db();
  const query = await supabase.from("scans").select("*").eq("report_token_hash", sha256(token)).maybeSingle();
  if (query.error) throw query.error;
  if (!query.data) return null;
  const [checks, metrics] = await Promise.all([
    supabase.from("scan_checks").select("category,check_key,status,severity,confidence,score,max_score,title,description,recommendation,source").eq("scan_id", query.data.id),
    supabase.from("scan_metrics").select("metric_key,metric_value,source,measured_at").eq("scan_id", query.data.id),
  ]);
  if (checks.error) throw checks.error;
  if (metrics.error) throw metrics.error;
  const severityRank = { critical: 0, high: 1, medium: 2, low: 3, passed: 4 };
  const priorities = checks.data.filter((item) => item.status !== "passed").sort((a, b) => severityRank[a.severity] - severityRank[b.severity]).slice(0, 3);
  const strengths = checks.data.filter((item) => item.status === "passed").slice(0, 5);
  return { scan: query.data, priorities, strengths, checks: checks.data, metrics: metrics.data };
}

function publicReport(report) {
  const scan = report.scan;
  return {
    report: {
      reportCode: scan.report_code,
      url: scan.normalized_url,
      domain: scan.domain,
      status: scan.status,
      overallScore: scan.overall_score,
      categoryScores: {
        performance: scan.performance_score,
        mobile: scan.mobile_score,
        seo: scan.seo_score,
        security: scan.security_score,
        ux: scan.ux_score,
        cta: scan.cta_score,
        contact: scan.contact_score,
      },
      scoreVersion: scan.score_version,
      reportVersion: scan.report_version,
      cached: Boolean(scan.reused_from_scan_id),
      createdAt: scan.created_at,
      completedAt: scan.completed_at,
      expiresAt: scan.expires_at,
      rescanAvailableAt: new Date(new Date(scan.completed_at ?? scan.created_at).getTime() + checkConfig.cache.rescanCooldownSeconds * 1000).toISOString(),
    },
    priorities: report.priorities,
    strengths: report.strengths,
    checks: report.checks,
    metrics: report.metrics,
  };
}

async function createCachedCopy(source, token, code) {
  const supabase = db();
  const now = new Date();
  const expires = new Date(now.getTime() + checkConfig.retentionDays.anonymousReports * 86400_000);
  const row = { ...source, id: undefined, report_code: code, report_token_hash: sha256(token), reused_from_scan_id: source.id, created_at: now.toISOString(), started_at: now.toISOString(), completed_at: now.toISOString(), expires_at: expires.toISOString() };
  delete row.id;
  const copied = assertDb(await supabase.from("scans").insert(row).select("*").single(), "Create cached scan");
  const [checks, metrics] = await Promise.all([supabase.from("scan_checks").select("*").eq("scan_id", source.id), supabase.from("scan_metrics").select("*").eq("scan_id", source.id)]);
  assertDb(checks, "Read cached checks"); assertDb(metrics, "Read cached metrics");
  if (checks.data.length) assertDb(await supabase.from("scan_checks").insert(checks.data.map(({ id, created_at, ...item }) => ({ ...item, scan_id: copied.id }))), "Copy checks");
  if (metrics.data.length) assertDb(await supabase.from("scan_metrics").insert(metrics.data.map(({ id, measured_at, ...item }) => ({ ...item, scan_id: copied.id }))), "Copy metrics");
  return copied;
}

async function expectBlocked(label, action) {
  try {
    await action();
    return { label, passed: false, reason: "request was unexpectedly allowed" };
  } catch (error) {
    return { label, passed: true, reason: error.message };
  }
}

async function deployedSecurityTests() {
  const results = [];
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.0.1", "::1", "fc00::1", "fe80::1"]) {
    results.push({ label: `block ${ip}`, passed: classifyIp(ip).allowed === false });
  }
  for (const url of ["file:///etc/passwd", "http://localhost", "https://example.com:8443", "http://user:pass@example.com"]) {
    results.push(await expectBlocked(`reject ${url}`, async () => normalizePublicUrl(url)));
  }
  results.push(await expectBlocked("block literal metadata endpoint", () => safeFetchHtml("http://169.254.169.254/")));
  results.push(await expectBlocked("block DNS resolving to loopback", () => safeFetchHtml("http://localtest.me/", { timeoutMs: 5_000 })));
  return {
    runtime: process.version,
    passed: results.every((item) => item.passed),
    passedCount: results.filter((item) => item.passed).length,
    totalCount: results.length,
    results,
  };
}

export default async function handler(request, response) {
  applyCors(request, response);
  if (request.method === "OPTIONS") {
    response.statusCode = 204;
    return response.end();
  }
  const url = new URL(request.url, `https://${request.headers.host ?? "staging.invalid"}`);
  const routedPath = url.searchParams.has("gate_route")
    ? `/${url.searchParams.get("gate_route")}`
    : url.pathname;

  if (request.method === "GET" && routedPath === "/health") {
    return json(response, 200, {
      service: "waseet-check-engine",
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown",
      runtime: process.version,
      scoreVersion: "1.0",
      status: "ok",
    });
  }

  if (request.method === "POST" && routedPath === "/v1/scans") {
    try {
      const body = await parseJson(request);
      const normalized = normalizePublicUrl(body.url);
      const domain = normalized.hostname;
      const supabase = db();
      const cutoff = new Date(Date.now() - checkConfig.cache.freshScanSeconds * 1000).toISOString();
      const cachedResult = await supabase.from("scans").select("*").eq("domain", domain).in("status", ["completed", "partial"]).gte("completed_at", cutoff).order("completed_at", { ascending: false }).limit(1).maybeSingle();
      if (cachedResult.error) throw cachedResult.error;
      const token = crypto.randomBytes(32).toString("base64url");
      const code = reportCode();
      if (body.force && cachedResult.data) {
        const availableAt = new Date(new Date(cachedResult.data.completed_at).getTime() + checkConfig.cache.rescanCooldownSeconds * 1000);
        if (availableAt.getTime() > Date.now()) {
          return json(response, 429, {
            error: "rescan_cooldown",
            message: "يمكن إعادة الفحص بعد انتهاء فترة الانتظار.",
            retryAfterSeconds: Math.ceil((availableAt.getTime() - Date.now()) / 1000),
            rescanAvailableAt: availableAt.toISOString(),
          });
        }
      }
      if (cachedResult.data && !body.force) {
        const copied = await createCachedCopy(cachedResult.data, token, code);
        return json(response, 200, { reportToken: token, reportCode: copied.report_code, status: copied.status, cached: true, cooldownSeconds: checkConfig.cache.rescanCooldownSeconds, pollAfterMs: 0 });
      }
      const active = await supabase.from("scans").select("id").eq("domain", domain).in("status", ["queued", "running"]).limit(1);
      if (active.error) throw active.error;
      if (active.data.length) return json(response, 409, { error: "scan_already_in_progress", message: "يوجد فحص جارٍ لهذا النطاق." });
      const expires = new Date(Date.now() + checkConfig.retentionDays.anonymousReports * 86400_000).toISOString();
      const scan = assertDb(await supabase.from("scans").insert({ report_code: code, report_token_hash: sha256(token), normalized_url: normalized.toString(), domain, status: "queued", score_version: checkConfig.scoreVersion, report_version: checkConfig.reportVersion, score_config: checkConfig.weights, feature_config: checkConfig.features, source: body.source ?? "check_api", utm: body.utm ?? {}, referrer: body.referrer ?? null, expires_at: expires }).select("*").single(), "Create scan");
      assertDb(await supabase.from("scan_jobs").insert({ scan_id: scan.id, idempotency_key: `scan:${scan.id}`, status: "queued" }), "Create scan job");
      const published = await publishScanJob(scan.id, { forceFirstRetry: Boolean(body.forceFirstRetry) });
      assertDb(await supabase.from("scan_jobs").update({ provider_message_id: published.messageId, updated_at: new Date().toISOString() }).eq("scan_id", scan.id), "Save QStash message id");
      return json(response, 202, { reportToken: token, reportCode: code, status: "queued", cached: false, messageId: published.messageId, cooldownSeconds: checkConfig.cache.rescanCooldownSeconds, pollAfterMs: 2500 });
    } catch (error) {
      return json(response, /URL|Local|ports|credentials|HTTP/i.test(error.message) ? 400 : 500, { error: "scan_create_failed", message: error.message });
    }
  }

  const statusMatch = routedPath.match(/^\/v1\/scans\/([^/]+)\/status$/);
  if (request.method === "GET" && statusMatch) {
    try {
      const report = await getReportByToken(statusMatch[1]);
      if (!report) return json(response, 404, { error: "report_not_found" });
      return json(response, 200, { reportCode: report.scan.report_code, status: report.scan.status, overallScore: report.scan.overall_score, createdAt: report.scan.created_at, completedAt: report.scan.completed_at, pollAfterMs: report.scan.status === "queued" ? 2500 : report.scan.status === "running" ? 3500 : 0 });
    } catch (error) { return json(response, 500, { error: "status_failed", message: error.message }); }
  }

  const reportMatch = routedPath.match(/^\/v1\/reports\/([^/]+)$/);
  if (request.method === "GET" && reportMatch) {
    try {
      const report = await getReportByToken(reportMatch[1]);
      if (!report) return json(response, 404, { error: "report_not_found" });
      return json(response, 200, publicReport(report));
    } catch (error) { return json(response, 500, { error: "report_failed", message: error.message }); }
  }

  const leadMatch = routedPath.match(/^\/v1\/scans\/([^/]+)\/leads$/);
  if (request.method === "POST" && leadMatch) {
    try {
      const report = await getReportByToken(leadMatch[1]);
      if (!report) return json(response, 404, { error: "report_not_found" });
      const body = await parseJson(request);
      if (!new Set(["send_report", "request_review", "whatsapp_followup"]).has(body.action)) return json(response, 400, { error: "invalid_action" });
      const lead = assertDb(await db().from("leads").insert({ scan_id: report.scan.id, action: body.action, name: body.name ?? null, email: body.email ?? null, phone: body.phone ?? null, source: body.source ?? "report", utm: body.utm ?? {}, contact_consent: Boolean(body.contactConsent), marketing_consent: Boolean(body.marketingConsent), privacy_version: "2026-12" }).select("id,created_at").single(), "Save lead");
      return json(response, 201, { saved: true, leadId: lead.id, createdAt: lead.created_at });
    } catch (error) { return json(response, 500, { error: "lead_failed", message: error.message }); }
  }

  if (request.method === "POST" && routedPath === "/internal/jobs/run-scan") {
    const rawBody = await readRawBody(request);
    const signature = String(request.headers["upstash-signature"] ?? "");
    if (!(await verifyQStash(rawBody, signature))) return json(response, 401, { error: "invalid_qstash_signature" });
    let payload;
    try { payload = JSON.parse(rawBody); } catch { return json(response, 400, { error: "invalid_json" }); }
    try {
      const result = await runScan(payload.scanId, { forceFirstRetry: Boolean(payload.forceFirstRetry) });
      return json(response, 200, result);
    } catch (error) { return json(response, 500, { error: "worker_failed", message: error.message }); }
  }

  if (!authorized(request)) return json(response, 401, { error: "unauthorized" });

  if (request.method === "POST" && routedPath === "/gate/security-tests") {
    const result = await deployedSecurityTests();
    return json(response, result.passed ? 200 : 500, result);
  }

  if (request.method === "POST" && routedPath === "/gate/safe-fetch") {
    const target = url.searchParams.get("url");
    if (!target) return json(response, 400, { error: "url_required" });
    try {
      const fetched = await safeFetchHtml(target);
      return json(response, 200, {
        status: "passed",
        requestedUrl: fetched.requestedUrl,
        finalUrl: fetched.finalUrl,
        httpStatus: fetched.status,
        bytes: fetched.bytes,
        redirects: fetched.redirects,
        connectedAddress: fetched.connectedAddress,
        title: fetched.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null,
      });
    } catch (error) {
      return json(response, 422, { status: "blocked_or_failed", error: error.message });
    }
  }

  if (request.method === "POST" && routedPath === "/gate/pagespeed") {
    const target = url.searchParams.get("url");
    if (!target) return json(response, 400, { error: "url_required" });
    try {
      const result = await runPageSpeed(normalizePublicUrl(target).toString());
      return json(response, 200, { status: "completed", ...result });
    } catch (error) {
      const transient = error.httpStatus === 429 || error.httpStatus >= 500 || /timeout|quota/i.test(error.message);
      return json(response, 200, {
        status: transient ? "partial" : "failed",
        source: "pagespeed-lighthouse-lab",
        httpStatus: error.httpStatus ?? null,
        durationMs: error.durationMs ?? null,
        responseBytes: error.responseBytes ?? null,
        error: error.message,
      });
    }
  }

  if (request.method === "GET" && routedPath === "/gate/admin-summary") {
    try {
      const supabase = db();
      const [scans, leads] = await Promise.all([supabase.from("scans").select("id,status,overall_score,created_at,completed_at,domain", { count: "exact" }).order("created_at", { ascending: false }).limit(20), supabase.from("leads").select("id,scan_id,action,name,email,phone,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(20)]);
      if (scans.error) throw scans.error; if (leads.error) throw leads.error;
      return json(response, 200, { totalScans: scans.count, totalLeads: leads.count, scans: scans.data, leads: leads.data });
    } catch (error) { return json(response, 500, { error: "admin_summary_failed", message: error.message }); }
  }

  return json(response, 404, { error: "not_found" });
}
