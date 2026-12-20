import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (process.env.SITE_URL ?? "https://melk.startstar.ir").replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/about", "/contact", "/guide", "/agencies", "/agency/", "/submit/"],
        disallow: ["/admin", "/customer", "/agent", "/api/", "/agency/listings", "/agency/customers", "/agency/inbox", "/agency/matching", "/agency/agents", "/agency/activities", "/agency/sms", "/agency/deals", "/agency/settings"],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
