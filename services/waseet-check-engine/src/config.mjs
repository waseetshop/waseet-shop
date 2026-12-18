export const checkConfig = Object.freeze({
  scoreVersion: "1.0",
  reportVersion: "1.0",
  professionalReportPriceSar: 49,
  retentionDays: {
    anonymousReports: 30,
    leadReports: 180,
    operationalLogs: 14,
  },
  cache: {
    freshScanSeconds: 6 * 60 * 60,
    rescanCooldownSeconds: 60 * 60,
  },
  fetch: {
    timeoutMs: 12_000,
    maxResponseBytes: 2 * 1024 * 1024,
    maxRedirects: 3,
    allowedPorts: [80, 443],
  },
  rateLimit: {
    scansPerIpPerHour: 3,
    scansPerDomainPerDay: 6,
    concurrentScansPerDomain: 1,
  },
  weights: {
    performance: 25,
    mobile: 15,
    seo: 20,
    security: 15,
    ux: 15,
    cta: 5,
    contact: 5,
  },
  features: {
    ai: false,
    payments: false,
    pdf: false,
    compare: false,
    monitor: false,
    professionalReportPurchase: false,
  },
});
