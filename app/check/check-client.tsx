"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CheckHeader from "./check-header";
import { createScan, friendlyError, getScanStatus, type ScanStatus } from "./check-api";
import { track } from "./analytics";

const stages = [
  "الاتصال بالموقع",
  "تحليل الأداء",
  "فحص تجربة الجوال",
  "مراجعة SEO",
  "فحص مؤشرات الأمان",
  "تحليل تجربة المستخدم",
  "تجهيز النتيجة",
];

function normalizeInput(value: string) {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("empty");
  const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".")) throw new Error("invalid");
  return parsed.toString();
}

export default function CheckClient() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<ScanStatus | "idle">("idle");
  const [pollCount, setPollCount] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    track("check_page_view", { source: "check_page" });
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  async function poll(token: string, afterMs: number) {
    timerRef.current = setTimeout(async () => {
      try {
        const result = await getScanStatus(token);
        setStatus(result.status);
        setPollCount((count) => count + 1);
        if (result.status === "completed" || result.status === "partial") {
          track("check_completed", { status: result.status, score: result.overallScore });
          router.push(`/check/report/${encodeURIComponent(token)}`);
          return;
        }
        if (result.status === "failed") {
          setError("تعذر إكمال الفحص هذه المرة. حاول مرة أخرى.");
          return;
        }
        await poll(token, Math.max(result.pollAfterMs || 3000, 1500));
      } catch (pollError) {
        setStatus("failed");
        setError(friendlyError(pollError));
      }
    }, afterMs);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "queued" || status === "running") return;
    setError("");
    let normalized: string;
    try { normalized = normalizeInput(url); }
    catch {
      setError("تأكد من كتابة رابط موقع صالح ومتاح للعامة.");
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    setUrl(normalized);
    setStatus("queued");
    setPollCount(0);
    track("check_started", { source: "check_page", domain_category: "website" });
    try {
      const result = await createScan(normalized);
      if (result.status === "completed" || result.status === "partial") {
        track("check_completed", { status: result.status, cached: result.cached });
        router.push(`/check/report/${encodeURIComponent(result.reportToken)}`);
        return;
      }
      await poll(result.reportToken, Math.max(result.pollAfterMs || 2500, 1200));
    } catch (submitError) {
      setStatus("failed");
      setError(friendlyError(submitError));
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  const loading = status === "queued" || status === "running";
  const activeStage = status === "queued" ? 0 : Math.min(1 + Math.floor(pollCount / 2), stages.length - 1);

  return (
    <main className="check-app" id="main-content">
      <a className="skip-link" href="#check-form">انتقل إلى نموذج الفحص</a>
      <CheckHeader />
      {!loading ? (
        <section className="check-hero" aria-labelledby="check-title">
          <div className="check-hero-glow" aria-hidden="true" />
          <div className="check-hero-copy">
            <p className="check-eyebrow" translate="no"><span /> WASEET CHECK</p>
            <h1 id="check-title">هل موقعك يؤدي دوره فعلًا؟</h1>
            <p className="check-lead">أدخل رابط موقعك واحصل على تقييم واضح للأداء، تجربة المستخدم، الظهور في محركات البحث وأهم فرص التحسين.</p>
            <form className="url-form" id="check-form" onSubmit={handleSubmit} noValidate>
              <label htmlFor="website-url">رابط الموقع</label>
              <div className="url-field">
                <input id="website-url" name="website" type="url" inputMode="url" dir="ltr" autoComplete="url" autoCapitalize="none" spellCheck={false} placeholder="https://example.com…" value={url} onChange={(event) => setUrl(event.target.value)} aria-describedby="url-hint url-error" aria-invalid={Boolean(error)} />
                <button type="submit">افحص موقعي مجانًا <span aria-hidden="true">←</span></button>
              </div>
              <p className="url-hint" id="url-hint">فحص مجاني <i /> بدون تسجيل <i /> النتيجة خلال ثوانٍ</p>
              <p className="url-error" id="url-error" ref={errorRef} role="alert" tabIndex={-1}>{error}</p>
            </form>
            <p className="check-trust"><span aria-hidden="true">✓</span> نحوّل البيانات التقنية إلى توصيات واضحة يمكنك فهمها وتنفيذها.</p>
          </div>
          <div className="check-visual" aria-hidden="true">
            <div className="score-preview"><em>هكذا ستظهر نتيجتك</em><span>82</span><small dir="ltr">/100</small><b>تقييم واضح لموقعك</b></div>
            <div className="brand-arcs"><i /><i /><i /></div>
            <div className="insight-card insight-one"><span>✓</span><p><b>الأداء</b><small>قياس واضح</small></p></div>
            <div className="insight-card insight-two"><span>↗</span><p><b>فرص التحسين</b><small>مرتبة بالأولوية</small></p></div>
          </div>
        </section>
      ) : (
        <section className="scan-loading" aria-labelledby="loading-title">
          <div className="loading-mark" aria-hidden="true"><i /><i /><i /></div>
          <p className="check-eyebrow" translate="no">WASEET CHECK</p>
          <h1 id="loading-title">نفحص موقعك الآن…</h1>
          <p className="loading-domain" dir="ltr">{url}</p>
          <ol className="scan-stages" aria-live="polite">
            {stages.map((stage, index) => (
              <li className={index < activeStage ? "done" : index === activeStage ? "active" : "pending"} key={stage}>
                <span aria-hidden="true">{index < activeStage ? "✓" : index === activeStage ? "•" : ""}</span>
                <b>{stage}</b>
                <small>{index < activeStage ? "اكتمل" : index === activeStage ? "جارٍ الآن…" : "في الانتظار"}</small>
              </li>
            ))}
          </ol>
          <p className="loading-note">قد يستغرق الفحص عدة ثوانٍ حسب الموقع والخدمات الخارجية.</p>
        </section>
      )}
    </main>
  );
}
