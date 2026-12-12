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
  }, [pathname, language]);
  return null;
}
