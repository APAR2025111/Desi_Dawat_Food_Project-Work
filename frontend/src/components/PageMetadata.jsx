import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "../Language.jsx";
import { getPageMetadata } from "../utils/pageMetadata.js";

export default function PageMetadata() {
  const { pathname } = useLocation();
  const { language } = useLanguage();
  useEffect(() => {
    const metadata = getPageMetadata(pathname, language);
    document.title = metadata.title;
    for (const [name, content] of Object.entries({ description: metadata.description, robots: metadata.robots })) {
      let tag = document.head.querySelector(`meta[name="${name}"]`);
      if (!tag) {
        tag = document.createElement("meta");
        tag.name = name;
        document.head.appendChild(tag);
      }
      tag.content = content;
    }
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    const canonicalUrl = `${window.location.origin}${cleanPath}`;
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
    for (const [property, content] of Object.entries({
      "og:url": canonicalUrl,
      "og:title": metadata.title,
      "og:description": metadata.description,
    })) {
      let ogTag = document.head.querySelector(`meta[property="${property}"]`);
      if (!ogTag) {
        ogTag = document.createElement("meta");
        ogTag.setAttribute("property", property);
        document.head.appendChild(ogTag);
      }
      ogTag.content = content;
    }
  }, [pathname, language]);
  return null;
}
