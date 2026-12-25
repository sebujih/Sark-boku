export interface PreviewAnalysis {
  duration: number;
  /** 0..1 arasına normalize edilmiş kare başına güç (enerji) değerleri */
  powers: number[];
  frameSec: number;
  /** Dalga formu için 0..1 arası yükseklikler */
  bars: number[];
  rms: number;
}

/**
 * 30 sn'lik önizlemenin içinden "dinleme süresi" kadar süren en hareketli bölümü
 * seçer ve o bölümün (hafifçe öncesinden başlayan) başlangıç saniyesini döndürür.
 * Şarkı zaten baştan hareketliyse 0 döner.
 */
export function computeDropStart(analysis: PreviewAnalysis, listenSeconds: number): number {
  const { powers, frameSec, duration } = analysis;
  const n = powers.length;
  if (n === 0 || frameSec <= 0) return 0;
  const maxStart = Math.max(0, duration - listenSeconds - 0.05);
  if (maxStart < 0.1) return 0;

  // 0.3 sn'lik yumuşatma (pencere ortalaması)
  const half = Math.max(1, Math.round(0.3 / frameSec));
  const smooth = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    const a = Math.max(0, i - half);
    const b = Math.min(n - 1, i + half);
    for (let j = a; j <= b; j++) {
      sum += powers[j]!;
      count++;
    }
    smooth[i] = sum / count;
  }

  const wFrames = Math.max(1, Math.round(listenSeconds / frameSec));
  if (n <= wFrames) return 0;
  const maxStartFrame = Math.min(n - wFrames, Math.floor(maxStart / frameSec));
  if (maxStartFrame <= 0) return 0;

  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i]! + smooth[i]!;
  const winMean = (s: number): number => (prefix[Math.min(n, s + wFrames)]! - prefix[s]!) / wFrames;

  let bestS = 0;
  let bestMean = -1;
  for (let s = 0; s <= maxStartFrame; s++) {
    const m = winMean(s);
    if (m > bestMean) {
      bestMean = m;
      bestS = s;
    }
  }
  const firstMean = winMean(0);
  // Başlangıç zaten en iyi pencerenin %95'i kadar hareketliyse baştan çal.
  if (bestMean <= firstMean * 1.05) return 0;

  // En iyi pencerenin başından geriye doğru, enerjinin yükselmeye başladığı yeri bul.
  const threshold = bestMean * 0.42;
  let k = bestS;
  while (k > 0 && smooth[k - 1]! >= threshold) k--;
  const start = Math.max(0, Math.min(k * frameSec - 0.5, maxStart));
  return Math.round(start * 10) / 10;
}
