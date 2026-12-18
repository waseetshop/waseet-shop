export const CHECK_API_URL = process.env.NEXT_PUBLIC_WASEET_CHECK_API_URL ?? "https://waseet-check-engine-staging.vercel.app";

export type ScanStatus = "queued" | "running" | "completed" | "partial" | "failed";

export type CreateScanResponse = {
  reportToken: string;
  reportCode: string;
  status: ScanStatus;
  cached: boolean;
  pollAfterMs: number;
  cooldownSeconds: number;
  retryAfterSeconds?: number;
  rescanAvailableAt?: string;
};

export type CheckItem = {
  category: string;
  check_key: string;
  status: "passed" | "warning" | "failed" | "unknown";
  severity: "critical" | "high" | "medium" | "low" | "passed";
  confidence: number | null;
  score: number | null;
  max_score: number | null;
  title: string;
  description: string | null;
  recommendation: string | null;
  source: string | null;
};

export type ReportResponse = {
  report: {
    reportCode: string;
    url: string;
    domain: string;
    status: ScanStatus;
    overallScore: number | null;
    categoryScores: Record<string, number | null>;
    scoreVersion: string;
    reportVersion: string;
    cached: boolean;
    createdAt: string;
    completedAt: string | null;
    expiresAt: string;
    rescanAvailableAt: string;
  };
  priorities: CheckItem[];
  strengths: CheckItem[];
  checks: CheckItem[];
  metrics: Array<{ metric_key: string; metric_value: Record<string, unknown>; source: string; measured_at: string }>;
};

type ApiError = Error & { code?: string; retryAfterSeconds?: number; rescanAvailableAt?: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${CHECK_API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error: ApiError = new Error(payload.message ?? "تعذر إكمال الطلب هذه المرة.");
    error.code = payload.error;
    error.retryAfterSeconds = payload.retryAfterSeconds;
    error.rescanAvailableAt = payload.rescanAvailableAt;
    throw error;
  }
  return payload as T;
}

export function createScan(url: string, options: { force?: boolean; source?: string } = {}) {
  const params = new URLSearchParams(window.location.search);
  return request<CreateScanResponse>("/v1/scans", {
    method: "POST",
    body: JSON.stringify({
      url,
      force: options.force ?? false,
      source: options.source ?? "check_page",
      referrer: document.referrer || null,
      utm: Object.fromEntries([...params].filter(([key]) => key.startsWith("utm_"))),
    }),
  });
}

export function getScanStatus(token: string) {
  return request<{ reportCode: string; status: ScanStatus; overallScore: number | null; pollAfterMs: number }>(`/v1/scans/${encodeURIComponent(token)}/status`);
}

export function getReport(token: string) {
  return request<ReportResponse>(`/v1/reports/${encodeURIComponent(token)}`);
}

export function saveLead(token: string, lead: Record<string, unknown>) {
  return request<{ saved: boolean; leadId: string }>(`/v1/scans/${encodeURIComponent(token)}/leads`, { method: "POST", body: JSON.stringify(lead) });
}

export function friendlyError(error: unknown) {
  const code = (error as ApiError)?.code;
  if (code === "scan_already_in_progress") return "يوجد فحص جارٍ لهذا الموقع. انتظر قليلًا ثم حاول مرة أخرى.";
  if (code === "rescan_cooldown") return "لا يزال آخر فحص حديثًا. يمكنك إعادة الفحص بعد انتهاء مدة الانتظار.";
  const message = error instanceof Error ? error.message : "";
  if (/HTML/i.test(message)) return "الموقع لم يُرجع صفحة HTML قابلة للفحص.";
  if (/timeout|وقت/i.test(message)) return "استغرق الموقع وقتًا أطول من المتوقع. حاول مرة أخرى.";
  if (/DNS|reach|access|الوصول/i.test(message)) return "تعذر الوصول إلى الموقع. تأكد أنه متاح للعامة ثم حاول مرة أخرى.";
  return "تأكد من كتابة رابط موقع صالح ومتاح للعامة.";
}
