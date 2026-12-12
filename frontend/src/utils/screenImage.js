// Resolve only public uploads hosted by our API. Other image sources are unchanged.
export function screenImageProps(original, apiBase, apiOrigin, sizes = "(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 25vw") {
  if (!original) return { src: original };
  try {
    const url = new URL(original, apiOrigin);
    if (url.origin !== apiOrigin || !/^\/uploads\/[^/]+$/.test(url.pathname)) return { src: original };
    const filename = decodeURIComponent(url.pathname.slice("/uploads/".length));
    if (!/^[a-z0-9][a-z0-9._-]{0,180}\.(?:png|jpe?g|webp)$/i.test(filename) || filename.includes("..")) return { src: original };
    const base = `${apiBase}/screen-images/${encodeURIComponent(filename)}`;
    return { src: `${base}?width=960`, srcSet: [480, 960, 1440].map(width => `${base}?width=${width} ${width}w`).join(", "), sizes };
  } catch { return { src: original }; }
}
