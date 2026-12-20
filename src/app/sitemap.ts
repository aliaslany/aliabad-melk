import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = (process.env.SITE_URL ?? "https://melk.startstar.ir").replace(/\/+$/, "");
  const now = new Date();
  return [
    { url: `${siteUrl}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${siteUrl}/agencies`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/submit/file`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/submit/request`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/guide`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteUrl}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
