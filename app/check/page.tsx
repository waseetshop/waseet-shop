import type { Metadata } from "next";
import CheckClient from "./check-client";

export const metadata: Metadata = {
  title: "فحص موقعك مجانًا | Waseet Check — وسيط شوب",
  description: "افحص أداء موقعك وتجربة المستخدم وSEO ومؤشرات الأمان واحصل على توصيات واضحة لأهم فرص التحسين.",
  alternates: { canonical: "/check" },
  openGraph: {
    title: "فحص موقعك مجانًا | Waseet Check",
    description: "تقييم واضح لموقعك من 100 مع أهم فرص التحسين.",
    url: "/check",
    type: "website",
    images: [{ url: "/og.png", width: 1730, height: 909, alt: "Waseet Check — فاحص المواقع الذكي" }],
  },
};

const schema = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Waseet Check",
  alternateName: "فاحص وسيط",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "0", priceCurrency: "SAR" },
  description: "أداة مجانية لفحص أداء الموقع وتجربة المستخدم وSEO ومؤشرات الأمان.",
};

export default function CheckPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <CheckClient />
    </>
  );
}
