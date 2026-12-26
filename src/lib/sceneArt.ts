// The illustrated "Free limit reached" card can itself be a decodable image.
// Match its cream frame and three left-aligned text rows, independent of encoding.
export function isLimitCard(pixels: Uint8ClampedArray, size: number) {
  function fraction(x0: number, y0: number, x1: number, y1: number, dark = false) {
    let count = 0, hits = 0;
    for (let y = Math.floor(y0 * size); y < y1 * size; y++) {
      for (let x = Math.floor(x0 * size); x < x1 * size; x++) {
        const i = (y * size + x) * 4;
        const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        count++;
        if (dark ? Math.max(r,g,b) < 165 :
          r > 238 && g > 232 && b > 211 && b < 248 && r - b > 8) hits++;
      }
    }
    return hits / count;
  }
  return fraction(0,0,1,.075) > .92 && fraction(0,.88,1,1) > .92 &&
    fraction(.65,.75,1,.86) > .9 && fraction(0,.12,1,.63) < .65 &&
    [.70,.765,.825].every(y => fraction(.06,y,.30,y+.03,true) > .04);
}

export async function fetchSceneArt(src: string, signal: AbortSignal) {
  const response = await fetch(src, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok || !/^image\/(png|webp|jpeg|avif|gif)\b/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    return null;
  }
  return response.blob();
}
