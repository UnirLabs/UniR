import type { MetadataRoute } from "next";

import { env } from "@/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${env.NEXT_PUBLIC_SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${env.NEXT_PUBLIC_SITE_URL}/vault`, changeFrequency: "daily", priority: 0.9 },
    { url: `${env.NEXT_PUBLIC_SITE_URL}/portfolio`, changeFrequency: "daily", priority: 0.7 }
  ];
}
