"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import CheckHeader from "../../check-header";
import { createScan, friendlyError, getReport, saveLead, type CheckItem, type ReportResponse } from "../../check-api";
import { track } from "../../analytics";

const categoryLabels: Record<string, [string, string]> = {
  performance: ["الأداء والسرعة", "Performance"],
  mobile: ["تجربة الجوال", "Mobile"],
  seo: ["الظهور في محركات البحث", "SEO"],
  security: ["مؤشرات الأمان الأساسية", "Security"],
  ux: ["تجربة المستخدم", "UX"],
  cta: ["وضوح الخطوة التالية", "CTA"],
  contact: ["سهولة التواصل", "Contact"],
};

const severityLabels = { critical: "حرجة", high: "عالية", medium: "متوسطة", low: "منخفضة", passed: "مكتملة" };

function scoreLabel(score: number) {
  if (score >= 90) return ["ممتاز", "excellent"];
  if (score >= 80) return ["جيد جدًا", "very-good"];
  if (score >= 70) return ["جيد", "good"];
  if (score >= 50) return ["يحتاج تحسين", "needs-work"];
  return ["يحتاج مراجعة", "review"];
}

function scoreMeaning(score: number, partial: boolean) {
  if (partial) return "تمكنا من تحليل معظم عناصر الموقع، لكن تعذر قياس بعض البيانات الخارجية في هذه المحاولة.";
  if (score >= 90) return "موقعك في حالة ممتازة بشكل عام، مع بعض التحسينات التي يمكن أن ترفع مستوى الأمان وتجربة التشغيل.";
  if (score >= 80) return "موقعك يعمل بصورة جيدة جدًا، وتوجد فرص محددة يمكن أن تجعله أوضح وأسرع لزوارك.";
  if (score >= 70) return "الأساس جيد، لكن بعض التحسينات المهمة ستساعد الزائر على الفهم واتخاذ الخطوة التالية بسهولة أكبر.";
  if (score >= 50) return "الموقع يؤدي بعض أدواره، لكنه يحتاج إلى تحسينات مرتبة بالأولوية في الأداء والوضوح والثقة.";
  return "الموقع يحتاج مراجعة عملية تبدأ بالمشكلات الأعلى أثرًا، ويمكن تنفيذها تدريجيًا دون تهويل.";
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ar-SA", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Riyadh" }).format(new Date(value));
}

function seconds(value: unknown) {
  return typeof value === "number" ? `${new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 2 }).format(value / 1000)} ثانية` : "غير متاح";
}

function MetricCard({ title, acronym, value, state }: { title: string; acronym: string; value: string; state: string }) {
  return <article className="metric-card"><div><h3>{title}</h3><small translate="no">{acronym}</small></div><strong dir="ltr">{value}</strong><span>{state}</span></article>;
}

export default function ReportClient({ token }: { token: string }) {
  const router = useRouter();
  const [data, setData] = useState<ReportResponse | null>(null);
  const [error, setError] = useState("");
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadSaved, setLeadSaved] = useState(false);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadError, setLeadError] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [rescanMessage, setRescanMessage] = useState("");
  const [rescanPending, setRescanPending] = useState(false);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const ctaRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    getReport(token).then((report) => {
      if (!active) return;
      setData(report);
      track("report_viewed", { score: report.report.overallScore, status: report.report.status, domain_category: "website" });
    }).catch((loadError) => active && setError(friendlyError(loadError)));
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    const initial = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 30_000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    const onScroll = () => setStickyVisible(window.scrollY > 520 && !(ctaRef.current && ctaRef.current.getBoundingClientRect().top < window.innerHeight));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const grouped = useMemo(() => {
    const map: Record<string, CheckItem[]> = {};
    for (const check of data?.checks ?? []) (map[check.category] ??= []).push(check);
    return map;
  }, [data]);

  if (error) return <main className="check-app"><CheckHeader /><section className="report-state"><span aria-hidden="true">!</span><h1>تعذر عرض التقرير</h1><p>{error}</p><button onClick={() => window.location.reload()}>إعادة المحاولة</button></section></main>;
  if (!data) return <main className="check-app"><CheckHeader /><section className="report-state" aria-live="polite"><div className="loading-mark small" aria-hidden="true"><i /><i /><i /></div><h1>نجهز تقريرك…</h1><p>لحظات قليلة ونرتب النتائج بطريقة واضحة.</p></section></main>;
  if (data.report.status === "failed") return <main className="check-app"><CheckHeader /><section className="report-state"><span aria-hidden="true">!</span><h1>تعذر إكمال الفحص هذه المرة</h1><p>لم نتمكن من إعداد نتيجة موثوقة لهذا الموقع. حاول مرة أخرى بعد التأكد أن الموقع متاح للعامة.</p><Link className="report-retry-link" href="/check">إعادة المحاولة</Link></section></main>;

  const score = data.report.overallScore ?? 0;
  const [label, tone] = scoreLabel(score);
  const partial = data.report.status === "partial";
  const pagespeed = data.metrics.find((metric) => metric.metric_key === "pagespeed")?.metric_value;
  const metrics = (pagespeed?.metrics ?? {}) as Record<string, unknown>;
  const rescanReady = currentTime >= new Date(data.report.rescanAvailableAt).getTime();

  function openLead() {
    setLeadOpen(true);
    track("lead_form_started", { score, source: "report" });
    requestAnimationFrame(() => document.getElementById("lead-name")?.focus());
  }

  async function submitLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLeadError("");
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    setLeadSubmitting(true);
    try {
      await saveLead(token, {
        action: "request_review",
        name: values.get("name"),
        phone: values.get("phone"),
        email: values.get("email") || null,
        contactConsent: values.get("consent") === "on",
        marketingConsent: values.get("marketing") === "on",
        source: "waseet_check_report",
      });
      setLeadSaved(true);
      track("lead_submitted", { score, source: "report" });
    } catch (saveError) { setLeadError(friendlyError(saveError)); }
    finally { setLeadSubmitting(false); }
  }

  function whatsappUrl() {
    if (!data) return "#";
    const issues = data.priorities.slice(0, 3).map((item, index) => `${index + 1}. ${item.title}`).join("\n");
    const message = `مرحبًا وسيط شوب، فحصت موقعي عبر Waseet Check.\n\nرقم التقرير: ${data.report.reportCode}\nالموقع: ${data.report.domain}\nالنتيجة: ${score}/100\n\nأهم التحسينات:\n${issues || "لا توجد مشكلات مرتفعة الأولوية."}\n\nأرغب بمراجعة التحسينات وخطة التنفيذ.`;
    return `https://wa.me/966500615614?text=${encodeURIComponent(message)}`;
  }

  async function shareResult() {
    if (!data) return;
    track("share_clicked", { score, source: "report" });
    const publicCheckUrl = `${window.location.origin}/check`;
    const shareText = `حصل موقع ${data.report.domain} على ${score}/100 في Waseet Check.\nافحص موقعك: ${publicCheckUrl}`;
    const shareData = { title: `نتيجة موقعي في Waseet Check: ${score}/100`, text: shareText };
    try {
      if (navigator.share) await navigator.share(shareData);
      else { await navigator.clipboard.writeText(shareText); setShareMessage("تم نسخ ملخص النتيجة دون رابط التقرير الخاص."); }
    } catch (shareError) { if ((shareError as Error).name !== "AbortError") setShareMessage("تعذرت المشاركة. حاول مرة أخرى."); }
  }

  async function rescan() {
    if (!rescanReady || !data || rescanPending) return;
    setRescanPending(true);
    setRescanMessage("جارٍ إنشاء فحص جديد…");
    track("rescan_clicked", { score, source: "report" });
    try {
      const result = await createScan(data.report.url, { force: true, source: "report_rescan" });
      router.push(`/check/report/${encodeURIComponent(result.reportToken)}`);
    } catch (rescanError) {
      setRescanMessage(friendlyError(rescanError));
      setRescanPending(false);
    }
  }

  return (
    <main className="check-app report-page" id="main-content">
      <a className="skip-link" href="#report-summary">انتقل إلى نتيجة التقرير</a>
      <CheckHeader
        onRescan={rescan}
        rescanDisabled={!rescanReady}
        rescanPending={rescanPending}
        rescanTitle={rescanReady ? "إنشاء فحص جديد للموقع نفسه" : `يمكن إعادة الفحص بعد ${formatDate(data.report.rescanAvailableAt)}`}
      />
      <section className="report-hero" id="report-summary">
        <div className="report-meta">
          <p className="check-eyebrow" translate="no"><span /> WASEET CHECK REPORT</p>
          <h1>تقرير موقعك،<br />بلغة واضحة.</h1>
          <p className="report-domain" dir="ltr">{data.report.domain}</p>
        </div>
        <div className="report-details">
          <dl><div><dt>رقم التقرير</dt><dd dir="ltr" translate="no">{data.report.reportCode}</dd></div><div><dt>وقت الفحص</dt><dd>{formatDate(data.report.completedAt)}</dd></div></dl>
          <div className="report-actions"><button type="button" onClick={shareResult}>شارك النتيجة <span aria-hidden="true">↗</span></button>{data.report.cached && <span className="cached-note">آخر فحص متاح لهذا الموقع</span>}</div>
          <p className="share-status" aria-live="polite">{shareMessage}</p>
        </div>
        <div className={`score-card ${tone}`}>
          <div className="score-ring" style={{ "--score": `${score * 3.6}deg` } as React.CSSProperties}><span>{score}</span><small dir="ltr">/100</small></div>
          <strong>{partial ? "اكتمل الفحص جزئيًا" : label}</strong>
          <p>{scoreMeaning(score, partial)}</p>
        </div>
      </section>

      <section className="report-section priority-section" aria-labelledby="priority-title">
        <div className="report-heading"><p>خطتك الأولى</p><h2 id="priority-title">ابدأ بهذه التحسينات أولًا</h2><span>رتبناها حسب الأهمية والأثر المتوقع، لا حسب عدد المشكلات.</span></div>
        {data.priorities.length ? <div className="priority-list">{data.priorities.slice(0, 3).map((item, index) => <details key={item.check_key} onToggle={(event) => event.currentTarget.open && track("recommendation_opened", { recommendation: item.check_key, score })}><summary><span className="priority-number">0{index + 1}</span><div><small>أولوية {severityLabels[item.severity]}</small><h3>{item.title}</h3><p>{item.description}</p></div><b aria-hidden="true">＋</b></summary><div className="priority-answer"><strong>كيف أصلحها؟</strong><p>{item.recommendation ?? "راجع هذا العنصر مع مطور الموقع وحدد الإجراء الأنسب للبنية الحالية."}</p></div></details>)}</div> : <div className="empty-positive"><span>✓</span><p><b>لا توجد مشكلات مرتفعة الأولوية.</b><small>يمكنك الانتقال إلى التفاصيل لمراجعة التحسينات الصغيرة.</small></p></div>}
      </section>

      <section className="report-section strengths-section" aria-labelledby="strengths-title">
        <div className="report-heading"><p>نقاط القوة</p><h2 id="strengths-title">ما الذي يعمل جيدًا؟</h2></div>
        <div className="strength-grid">{data.strengths.map((item) => <article key={item.check_key}><span aria-hidden="true">✓</span><div><h3>{item.title}</h3><p>{item.description}</p></div></article>)}</div>
      </section>

      <section className="report-section category-section" aria-labelledby="categories-title">
        <div className="report-heading"><p>نظرة شاملة</p><h2 id="categories-title">نتائج الأقسام</h2><span>كل نتيجة تلخص مجموعة فحوصات قابلة للقياس.</span></div>
        <div className="category-grid">{Object.entries(categoryLabels).map(([key, [arabic, english]]) => { const value = data.report.categoryScores[key] ?? 0; const [state, stateTone] = scoreLabel(value); return <article className={stateTone} key={key}><div><h3>{arabic}</h3><small translate="no">{english}</small></div><strong>{value}<small>/100</small></strong><div className="category-progress" aria-label={`${arabic}: ${value} من 100`}><i style={{ width: `${value}%` }} /></div><span>{state}</span></article>; })}</div>
        <p className="security-scope-note"><span aria-hidden="true">i</span> تقييم مؤشرات الأمان الأساسية يفحص مجموعة محددة من إعدادات الحماية الظاهرة، وليس اختبار اختراق أو تقييمًا أمنيًا شاملًا.</p>
      </section>

      {pagespeed && <section className="report-section performance-section" aria-labelledby="performance-title"><div className="report-heading"><p>الأداء والسرعة</p><h2 id="performance-title">ماذا شعر به الزائر أثناء التحميل؟</h2><span>هذه قياسات معملية من Lighthouse على محاكاة جوال، وليست بيانات مستخدمين حقيقية.</span></div><div className="metric-grid"><MetricCard title="سرعة ظهور المحتوى الرئيسي" acronym="LCP" value={seconds(metrics.lcpMs)} state={Number(metrics.lcpMs) <= 2500 ? "ممتاز" : "يحتاج تحسين"} /><MetricCard title="استقرار الصفحة" acronym="CLS" value={typeof metrics.cls === "number" ? new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 3 }).format(metrics.cls) : "غير متاح"} state={Number(metrics.cls) <= .1 ? "ممتاز" : "يحتاج تحسين"} /><MetricCard title="سرعة ظهور أول محتوى" acronym="FCP" value={seconds(metrics.fcpMs)} state={Number(metrics.fcpMs) <= 1800 ? "ممتاز" : "يحتاج تحسين"} /></div><p className="lab-note"><span aria-hidden="true">i</span>{pagespeed.fieldDataAvailable ? "تتوفر بيانات ميدانية، ويمكن مراجعتها ضمن القياسات الخام." : "لا تتوفر بيانات ميدانية كافية لهذا الموقع حاليًا."}</p></section>}

      <section className="report-section details-section" aria-labelledby="details-title">
        <div className="report-heading"><p>للمراجعة المتقدمة</p><h2 id="details-title">التفاصيل الفنية</h2><span>افتح القسم الذي تحتاجه فقط. لا يلزم فهم كل مصطلح للاستفادة من التقرير.</span></div>
        <div className="technical-groups">{Object.entries(categoryLabels).map(([key, [arabic, english]]) => <details key={key}><summary><span><b>{arabic}</b><small translate="no">{english}</small></span><em>{grouped[key]?.filter((item) => item.status === "passed").length ?? 0} ناجح من {grouped[key]?.length ?? 0}</em><i aria-hidden="true">＋</i></summary><div className="check-list">{(grouped[key] ?? []).map((item) => <article className={item.status} key={item.check_key}><span aria-hidden="true">{item.status === "passed" ? "✓" : item.status === "unknown" ? "؟" : "!"}</span><div><h3>{item.title}</h3><p>{item.description}</p>{item.recommendation && <small><b>التوصية:</b> {item.recommendation}</small>}</div><em>{item.status === "passed" ? "يعمل جيدًا" : item.status === "unknown" ? "غير متاح" : `أولوية ${severityLabels[item.severity]}`}</em></article>)}</div></details>)}</div>
      </section>

      <section className="report-section report-cta" ref={ctaRef} aria-labelledby="cta-title"><div><p>الخطوة التالية</p><h2 id="cta-title">تريدنا ننفذ التحسينات عنك؟</h2></div><div><p>إذا كنت تريد تحسين موقعك بدل التعامل مع التفاصيل التقنية بنفسك، يمكن لفريق وسيط شوب مراجعة التقرير وتحويله إلى خطة تنفيذ واضحة.</p><div className="cta-buttons"><button type="button" onClick={openLead}>اطلب مراجعة من وسيط شوب</button><a href={leadSaved ? whatsappUrl() : "#lead-form"} onClick={(event) => { if (!leadSaved) { event.preventDefault(); openLead(); } else track("whatsapp_clicked", { score, source: "report" }); }} target={leadSaved ? "_blank" : undefined} rel="noreferrer">تواصل عبر WhatsApp</a></div><div className="rescan-box"><p>{data.report.cached ? `آخر فحص متاح: ${formatDate(data.report.completedAt)}` : "هل أجريت تعديلات على موقعك؟"}</p><button type="button" disabled={!rescanReady} onClick={rescan}>{rescanReady ? "أعد فحص الموقع" : `يمكن إعادة الفحص بعد ${formatDate(data.report.rescanAvailableAt)}`}</button><span aria-live="polite">{rescanMessage}</span></div></div></section>

      {leadOpen && <section className="lead-panel" id="lead-form" aria-labelledby="lead-title"><div className="lead-panel-head"><div><p>مراجعة بشرية للتقرير</p><h2 id="lead-title">حوّل النتيجة إلى خطة تنفيذ</h2></div><button type="button" onClick={() => setLeadOpen(false)} aria-label="إغلاق نموذج المراجعة">×</button></div>{!leadSaved ? <form onSubmit={submitLead}><label htmlFor="lead-name">الاسم</label><input id="lead-name" name="name" type="text" autoComplete="name" placeholder="اسمك الكريم…" required /><label htmlFor="lead-phone">رقم الجوال</label><input id="lead-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="05xxxxxxxx…" required /><label htmlFor="lead-email">البريد الإلكتروني <span>اختياري</span></label><input id="lead-email" name="email" type="email" inputMode="email" autoComplete="email" spellCheck={false} placeholder="name@company.com…" /><label className="check-consent"><input name="consent" type="checkbox" required /><span>أوافق على <a href="/privacy" target="_blank">سياسة الخصوصية</a> واستخدام بياناتي للتواصل بخصوص هذا الطلب.</span></label><label className="check-consent"><input name="marketing" type="checkbox" /><span>أرغب باستقبال تحديثات وعروض مستقبلية.</span></label><button type="submit" disabled={leadSubmitting}>{leadSubmitting ? "جارٍ حفظ الطلب…" : "إرسال طلب المراجعة"}</button><p role="alert" className="lead-error">{leadError}</p></form> : <div className="lead-success"><span aria-hidden="true">✓</span><h3>تم استلام طلبك بنجاح</h3><p>يمكنك الآن متابعة المحادثة عبر WhatsApp.</p><a href={whatsappUrl()} target="_blank" rel="noreferrer" onClick={() => track("whatsapp_clicked", { score, source: "lead_success" })}>فتح WhatsApp</a></div>}</section>}

      {stickyVisible && <div className="sticky-review"><span>تريد تحسين هذه النتيجة؟</span><button type="button" onClick={openLead}>اطلب مراجعة</button></div>}
    </main>
  );
}
