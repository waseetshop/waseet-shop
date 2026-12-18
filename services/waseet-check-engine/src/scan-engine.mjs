import { analyzePage, performanceChecks } from "./analysis.mjs";
import { checkConfig } from "./config.mjs";
import { assertDb, db } from "./db.mjs";
import { runPageSpeed } from "./integrations/pagespeed.mjs";
import { safeFetchHtml } from "./security/safe-fetch.mjs";
import { calculateScores } from "./scoring.mjs";

async function psiSafely(url) {
  try { return { status: "completed", ...(await runPageSpeed(url)) }; }
  catch (error) {
    return { status: "partial", source: "pagespeed-lighthouse-lab", error: error.message, httpStatus: error.httpStatus ?? null, durationMs: error.durationMs ?? null, responseBytes: error.responseBytes ?? null };
  }
}

export async function runScan(scanId, { forceFirstRetry = false } = {}) {
  const supabase = db();
  const job = assertDb(await supabase.from("scan_jobs").select("*").eq("scan_id", scanId).single(), "Load job");
  const scan = assertDb(await supabase.from("scans").select("*").eq("id", scanId).single(), "Load scan");
  if (["completed", "partial"].includes(scan.status)) return { duplicate: true, status: scan.status };
  if (scan.status === "running" && ["running", "completed"].includes(job.status)) return { duplicate: true, status: scan.status };

  const attempt = Number(job.attempt || 0) + 1;
  assertDb(await supabase.from("scan_jobs").update({ attempt, status: "running", updated_at: new Date().toISOString() }).eq("id", job.id), "Update job");
  if (forceFirstRetry && attempt === 1) {
    assertDb(await supabase.from("scan_jobs").update({ status: "retry_pending", last_error: "Intentional first-attempt failure", updated_at: new Date().toISOString() }).eq("id", job.id), "Mark retry");
    throw new Error("Intentional first-attempt failure for retry verification");
  }
  const claimed = assertDb(await supabase.from("scans").update({ status: "running", started_at: new Date().toISOString() }).eq("id", scanId).eq("status", "queued").select("id"), "Claim scan");
  if (!claimed.length && attempt === 1) return { duplicate: true, status: scan.status };

  try {
    const fetched = await safeFetchHtml(scan.normalized_url);
    const psi = await psiSafely(fetched.finalUrl);
    const analyzed = analyzePage(fetched);
    const checks = [...analyzed.checks, ...performanceChecks(psi)];
    const scores = calculateScores(checks, psi.status === "completed" ? psi : null);
    const metricRows = [
      { scan_id: scanId, metric_key: "safe_fetch", metric_value: { httpStatus: fetched.status, bytes: fetched.bytes, finalUrl: fetched.finalUrl, redirects: fetched.redirects, connectedAddress: fetched.connectedAddress }, source: "safe-fetch" },
      { scan_id: scanId, metric_key: "page_analysis", metric_value: analyzed.raw, source: "html-and-headers" },
      { scan_id: scanId, metric_key: "pagespeed", metric_value: psi, source: "pagespeed-lighthouse-lab" },
    ];
    assertDb(await supabase.from("scan_metrics").upsert(metricRows, { onConflict: "scan_id,metric_key,source" }), "Save metrics");
    assertDb(await supabase.from("scan_checks").upsert(checks.map((item) => ({ ...item, scan_id: scanId })), { onConflict: "scan_id,check_key" }), "Save checks");
    const finalStatus = psi.status === "completed" ? "completed" : "partial";
    assertDb(await supabase.from("scans").update({ status: finalStatus, overall_score: scores.overall, performance_score: scores.performance, mobile_score: scores.mobile, seo_score: scores.seo, security_score: scores.security, ux_score: scores.ux, cta_score: scores.cta, contact_score: scores.contact, completed_at: new Date().toISOString() }).eq("id", scanId), "Complete scan");
    assertDb(await supabase.from("scan_jobs").update({ status: "completed", last_error: null, updated_at: new Date().toISOString() }).eq("id", job.id), "Complete job");
    return { status: finalStatus, scores };
  } catch (error) {
    assertDb(await supabase.from("scan_jobs").update({ status: attempt < 4 ? "retry_pending" : "failed", last_error: error.message, updated_at: new Date().toISOString() }).eq("id", job.id), "Record job error");
    if (attempt >= 4) assertDb(await supabase.from("scans").update({ status: "failed", error_code: "scan_failed", error_message: error.message, completed_at: new Date().toISOString() }).eq("id", scanId), "Fail scan");
    throw error;
  }
}
