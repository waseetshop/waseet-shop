import { parse } from "node-html-parser";

const result = (category, checkKey, passed, title, description, recommendation, severity = "medium", score = 100) => ({
  category,
  check_key: checkKey,
  status: passed ? "passed" : "failed",
  severity: passed ? "passed" : severity,
  confidence: 1,
  score: passed ? score : 0,
  max_score: score,
  title,
  description,
  recommendation: passed ? null : recommendation,
  source: "html-and-headers",
});

export function analyzePage(fetched) {
  const root = parse(fetched.body);
  const text = root.textContent.replace(/\s+/g, " ").trim();
  const title = root.querySelector("title")?.text.trim() ?? "";
  const description = root.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  const h1s = root.querySelectorAll("h1");
  const images = root.querySelectorAll("img");
  const links = root.querySelectorAll("a");
  const viewport = root.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "";
  const lang = root.querySelector("html")?.getAttribute("lang") ?? "";
  const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
  const structuredData = root.querySelectorAll('script[type="application/ld+json"]').length;
  const allSignals = links.map((link) => `${link.text} ${link.getAttribute("href") ?? ""}`).join(" ").toLowerCase();
  const ctaDetected = /(اطلب|ابدأ|تواصل|احجز|اشتر|جرّب|سجل|احصل|start|contact|book|buy|get started|request)/i.test(allSignals);
  const contactDetected = /(wa\.me|whatsapp|tel:|mailto:|واتساب|اتصل|تواصل)/i.test(allSignals);
  const navDetected = Boolean(root.querySelector("nav")) || root.querySelectorAll("header a").length >= 3;
  const footerDetected = Boolean(root.querySelector("footer"));
  const formDetected = Boolean(root.querySelector("form"));
  const https = fetched.finalUrl.startsWith("https://");
  const header = (name) => String(fetched.headers[name] ?? "");

  const checks = [
    result("seo", "seo_title", title.length >= 10 && title.length <= 70, "عنوان الصفحة", title ? `طول العنوان ${title.length} حرفًا.` : "لم نتمكن من اكتشاف عنوان للصفحة.", "أضف عنوانًا وصفيًا واضحًا بين 10 و70 حرفًا.", "high"),
    result("seo", "seo_description", description.length >= 50 && description.length <= 170, "وصف نتائج البحث", description ? `طول الوصف ${description.length} حرفًا.` : "لم نتمكن من اكتشاف Meta Description.", "أضف وصفًا موجزًا يشرح قيمة الصفحة.", "medium"),
    result("seo", "seo_h1", h1s.length === 1, "العنوان الرئيسي H1", `تم اكتشاف ${h1s.length} عنوان H1.`, "استخدم عنوان H1 واحدًا واضحًا للصفحة.", "medium"),
    result("seo", "seo_canonical", Boolean(canonical), "الرابط الأساسي Canonical", canonical || "لم نتمكن من اكتشاف Canonical.", "أضف Canonical صحيحًا لتقليل التكرار.", "low"),
    result("seo", "seo_lang", Boolean(lang), "لغة الصفحة", lang || "لم يتم تعريف لغة الصفحة.", "عرّف خاصية lang على عنصر html.", "low"),
    result("seo", "seo_structured_data", structuredData > 0, "البيانات المنظمة", `تم اكتشاف ${structuredData} كتلة بيانات منظمة.`, "أضف Schema مناسبًا للنشاط والصفحة.", "low"),
    result("mobile", "mobile_viewport", /width\s*=\s*device-width/i.test(viewport), "تهيئة شاشة الجوال", viewport || "لم نتمكن من اكتشاف viewport مناسب.", "أضف viewport بعرض الجهاز.", "high"),
    result("mobile", "mobile_images_alt", images.length === 0 || images.filter((img) => img.hasAttribute("alt")).length / images.length >= 0.8, "وصف الصور", `${images.filter((img) => img.hasAttribute("alt")).length} من ${images.length} صورة لها alt.`, "أضف وصف alt للصور المهمة.", "medium"),
    result("security", "security_https", https, "اتصال HTTPS", https ? "الموقع يعمل عبر HTTPS." : "الموقع لا يستخدم HTTPS.", "فعّل HTTPS وحوّل كل الزيارات إليه.", "critical"),
    result("security", "security_hsts", Boolean(header("strict-transport-security")), "سياسة HSTS", header("strict-transport-security") || "لم نتمكن من اكتشاف HSTS.", "أضف Strict-Transport-Security بعد التأكد من HTTPS.", "medium"),
    result("security", "security_csp", Boolean(header("content-security-policy")), "سياسة أمن المحتوى", header("content-security-policy") ? "تم اكتشاف CSP." : "لم نتمكن من اكتشاف CSP.", "ضع Content-Security-Policy مناسبة للمصادر المستخدمة.", "medium"),
    result("security", "security_content_type", /nosniff/i.test(header("x-content-type-options")), "منع تخمين نوع المحتوى", header("x-content-type-options") || "لم نتمكن من اكتشاف nosniff.", "أضف X-Content-Type-Options: nosniff.", "low"),
    result("ux", "ux_navigation", navDetected, "تنقل واضح", navDetected ? "تم اكتشاف تنقل منظم." : "لم نتمكن من اكتشاف قائمة تنقل واضحة.", "استخدم قائمة تنقل مختصرة وواضحة.", "medium"),
    result("ux", "ux_footer", footerDetected, "تذييل الصفحة", footerDetected ? "تم اكتشاف Footer." : "لم نتمكن من اكتشاف Footer واضح.", "أضف تذييلًا يتضمن الروابط وبيانات التواصل.", "low"),
    result("ux", "ux_activity_clarity", text.length >= 250, "وضوح محتوى الصفحة", `تحتوي الصفحة على نحو ${text.length} حرفًا نصيًا.`, "وضّح النشاط والقيمة المقدمة في الجزء العلوي.", "medium"),
    result("cta", "cta_primary", ctaDetected, "دعوة لاتخاذ إجراء", ctaDetected ? "تم اكتشاف عبارة دعوة لاتخاذ إجراء." : "لم نتمكن من اكتشاف زر دعوة واضح.", "أضف زرًا أساسيًا يوضح الخطوة التالية للزائر.", "high"),
    result("contact", "contact_direct", contactDetected, "وسيلة تواصل مباشرة", contactDetected ? "تم اكتشاف وسيلة تواصل مباشرة." : "لم نتمكن من اكتشاف هاتف أو بريد أو WhatsApp.", "أظهر وسيلة تواصل مباشرة بوضوح.", "high"),
    result("contact", "contact_form", formDetected, "نموذج تواصل", formDetected ? "تم اكتشاف نموذج." : "لم نتمكن من اكتشاف نموذج تواصل.", "أضف نموذجًا قصيرًا لالتقاط الطلبات.", "medium"),
  ];
  return { checks, raw: { title, description, h1Count: h1s.length, imageCount: images.length, linkCount: links.length, viewport, lang, canonical, structuredData, ctaDetected, contactDetected, navDetected, footerDetected, formDetected } };
}

export function performanceChecks(psi) {
  if (!psi || psi.status === "partial") return [];
  const p = psi.performanceScore;
  return [result("performance", "performance_lighthouse", p >= 80, "أداء Lighthouse للجوال", `نتيجة الأداء المعملية ${p}/100.`, "حسّن الصور والموارد الحرجة وJavaScript المؤثر على العرض.", p < 50 ? "high" : "medium", 100)];
}
