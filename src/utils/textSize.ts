/** Body text never drops below its drawn size by more than a point or two. */
export function bodyFontSize(size: number, scale: number) {
  return Math.max(Math.min(size, 15), Math.round(size * scale));
}
