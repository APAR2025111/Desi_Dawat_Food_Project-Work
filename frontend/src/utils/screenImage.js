// Serve direct image URLs cleanly without triggering failing /api/screen-images requests on Hostinger.
export function screenImageProps(original) {
  return { src: original };
}
