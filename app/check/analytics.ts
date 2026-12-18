type AnalyticsPayload = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window { dataLayer?: Array<Record<string, unknown>> }
}

export function track(event: string, payload: AnalyticsPayload = {}) {
  if (typeof window === "undefined") return;
  const clean = Object.fromEntries(Object.entries(payload).filter(([key, value]) => value !== undefined && !["email", "phone", "name"].includes(key)));
  const detail = { event, ...clean };
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push(detail);
  window.dispatchEvent(new CustomEvent("waseet-check-analytics", { detail }));
}
