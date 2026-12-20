const WIDTHS = [480, 960, 1440];
export function screenImageProps(original, apiBase, apiOrigin, sizes = "(max-width: 760px) 100vw, 480px") {
  if (!original || !apiBase || !apiOrigin) return { src: original };
  try {
    const u = new URL(original, apiOrigin);
    if (u.origin !== apiOrigin) return { src: original };
    const m = u.pathname.match(/^\/uploads\/([a-z0-9][a-z0-9._-]{0,180}\.(?:png|jpe?g|webp))$/i);
    if (!m || m[1].includes("..")) return { src: original };
    const b = String(apiBase).replace(/\/+$/, "");
    const url = (w) => `${b}/screen-images/${w}/${m[1]}`;
    return { src: url(960), srcSet: WIDTHS.map((w) => `${url(w)} ${w}w`).join(", "), sizes };
  } catch { return { src: original }; }
}
