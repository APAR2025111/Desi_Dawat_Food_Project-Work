import React, { useEffect, useState } from "react";
import { API_BASE, API_ORIGIN } from "../api.js";
import { screenImageProps } from "../utils/screenImage.js";

export default function MenuScreenImage({ src, sizes, ...props }) {
  const [failedSource, setFailedSource] = useState(null);
  useEffect(() => setFailedSource(null), [src]);
  const optimized = failedSource === src ? { src } : screenImageProps(src, API_BASE, API_ORIGIN, sizes);
  return <img {...props} {...optimized} decoding="async" onError={event => {
    if (failedSource !== src && optimized.srcSet) setFailedSource(src);
    else event.currentTarget.style.display = "none";
  }} />;
}
