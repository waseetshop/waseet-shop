import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.waseet-shop.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/check/report/", "/check/admin/"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
