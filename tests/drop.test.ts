import { describe, expect, it } from 'vitest';
import { computeDropStart, type PreviewAnalysis } from '../shared/drop';

function analysis(powers: number[], frameSec = 0.05): PreviewAnalysis {
  return { duration: powers.length * frameSec, powers, frameSec, bars: [], rms: 0.1 };
}

describe('computeDropStart (patlama noktası)', () => {
  it('düz enerjili şarkı baştan başlar', () => {
    expect(computeDropStart(analysis(new Array(600).fill(0.5)), 15)).toBe(0);
  });

  it('sessiz girişten sonra patlayan bölümün başını bulur', () => {
    const n = 600; // 30 sn
    const p = new Array<number>(n).fill(0.05);
    for (let i = 185; i < 200; i++) p[i] = 0.05 + ((i - 185) / 15) * 0.95; // yükselme 9.25–10 sn
    for (let i = 200; i < 520; i++) p[i] = 1; // 10–26 sn yüksek
    const start = computeDropStart(analysis(p), 15);
    expect(start).toBeGreaterThanOrEqual(8.5);
    expect(start).toBeLessThanOrEqual(10);
    // Pencere gerçekten yüksek enerjili bölgede kalmalı
    expect(start + 15).toBeGreaterThan(23);
  });

  it('enerji geç patlıyorsa pencereyi dinleme süresine göre kısıtlar', () => {
    const n = 600;
    const p = new Array<number>(n).fill(0.05);
    for (let i = 560; i < 600; i++) p[i] = 1; // yalnızca son 2 sn yüksek
    const start = computeDropStart(analysis(p), 15);
    expect(start).toBeLessThanOrEqual(15); // 30 - 15 sınırı
    expect(start).toBeGreaterThan(13.5);
  });

  it('dinleme süresi 30 sn ise tam önizleme çalar, başlangıç 0 olur', () => {
    const p = new Array<number>(600).fill(0.05);
    for (let i = 100; i < 400; i++) p[i] = 1;
    expect(computeDropStart(analysis(p), 30)).toBe(0);
  });

  it('başlangıç zaten en hareketli bölümse baştan başlar', () => {
    const p = new Array<number>(600).fill(0.2);
    for (let i = 0; i < 200; i++) p[i] = 1;
    expect(computeDropStart(analysis(p), 15)).toBe(0);
  });

  it('boş veya kısa veride güvenli davranır', () => {
    expect(computeDropStart(analysis([]), 15)).toBe(0);
    expect(computeDropStart(analysis([0.1, 0.2, 0.3]), 15)).toBe(0);
  });
});
