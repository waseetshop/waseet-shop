# Waseet Check API Contract v1

Base URL: `https://waseet-check-engine-staging.vercel.app`

All public responses are JSON and use `Cache-Control: no-store`. Report access is authorized only by a random 256-bit token; the human-readable report code is never an access credential.

## Create scan

`POST /v1/scans`

```json
{
  "url": "https://www.example.com/",
  "source": "check_page",
  "utm": {},
  "referrer": null
}
```

Returns `202` for a queued scan or `200` for a fresh cached result:

```json
{
  "reportToken": "random-base64url-token",
  "reportCode": "WC-20261218-XXXXXXXX",
  "status": "queued",
  "cached": false,
  "messageId": "msg_...",
  "cooldownSeconds": 3600,
  "pollAfterMs": 2500
}
```

The service validates and normalizes the URL, blocks private/internal destinations, caches completed reports for six hours, and permits a rescan after the one-hour cooldown.

## Scan status

`GET /v1/scans/{reportToken}/status`

Returns only report code, status, overall score, timestamps, and `pollAfterMs`. Status is one of `queued`, `running`, `completed`, `partial`, or `failed`. Clients must use `pollAfterMs` rather than a fixed interval.

## Read report

`GET /v1/reports/{reportToken}`

Returns the public report object in this order: result metadata and scores, top three priorities, strengths, checks, then raw metrics. Database IDs, report-token hashes, and server credentials are never returned.

The report metadata contains `rescanAvailableAt`. To request a fresh scan after cooldown, call Create Scan with `force: true`. Before cooldown, the API returns `429 rescan_cooldown` with `retryAfterSeconds`.

Browser access is allowed only from the Waseet Shop production origins, its Vercel preview origins, and localhost development origins.

## Save lead

`POST /v1/scans/{reportToken}/leads`

```json
{
  "action": "request_review",
  "name": "Optional",
  "email": "optional@example.com",
  "phone": "0500000000",
  "contactConsent": true,
  "marketingConsent": false,
  "source": "report"
}
```

Allowed actions are `send_report`, `request_review`, and `whatsapp_followup`. The frontend must save this lead successfully before opening WhatsApp.

## Share result

The MVP shares text only: domain, overall score, and the public `/check` URL. It must never share or copy `/check/report/{reportToken}`. A future public share page requires a separate non-secret public share ID and a deliberately reduced response that excludes raw metrics and lead data.

## Worker

`POST /internal/jobs/run-scan`

Not a public API. It accepts only QStash-signed raw requests. Missing or invalid `Upstash-Signature` returns `401`. Retries are idempotent at both QStash and database levels.

## Admin summary

`GET /gate/admin-summary`

Staging-only operational endpoint protected by `x-gate-token`. It is not used by the future public UI.

## Version and retention

- `score_version`: `1.0`
- Anonymous reports: 30 days
- Lead-linked reports: 180 days
- Operational jobs/logs: 14 days
- Cache: 6 hours
- Rescan cooldown: 1 hour
