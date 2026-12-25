import { useEffect, useRef } from 'react';

const COLORS = ['#FF6B4A', '#6C4CF5', '#2BC7A3', '#FFC83D', '#4BA8FF', '#FF86BD'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  shape: number;
  delay: number;
}

export function Confetti({ fireKey, pieces = 130 }: { fireKey: string | number; pieces?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = window.innerWidth;
    let h = window.innerHeight;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const parts: Particle[] = Array.from({ length: pieces }, (_, i) => ({
      x: w * (0.08 + Math.random() * 0.84),
      y: -24 - Math.random() * h * 0.3,
      vx: (Math.random() - 0.5) * 240,
      vy: 110 + Math.random() * 230,
      size: 6 + Math.random() * 7,
      color: COLORS[i % COLORS.length]!,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 11,
      shape: Math.floor(Math.random() * 3),
      delay: Math.random() * 0.35,
    }));

    const start = performance.now();
    let last = start;
    let raf = 0;

    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const elapsed = (t - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const p of parts) {
        if (elapsed < p.delay) {
          alive = true;
          continue;
        }
        p.vy += 520 * dt;
        p.vx *= 1 - 0.9 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y < h + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, 1.5 - elapsed / 3.6));
        if (p.shape === 0) {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        } else if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.5);
          ctx.lineTo(p.size * 0.5, p.size * 0.45);
          ctx.lineTo(-p.size * 0.5, p.size * 0.45);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (alive && elapsed < 4.4) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [fireKey, pieces]);

  return <canvas ref={canvasRef} className="confetti-canvas" aria-hidden="true" />;
}
