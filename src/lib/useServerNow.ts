import { useEffect, useState } from 'react';
import { getServerNow } from './socket';

/** Sunucu saatine göre periyodik olarak güncellenen "şimdi" değeri (ms). */
export function useServerNow(intervalMs = 100): number {
  const [now, setNow] = useState<number>(() => getServerNow());
  useEffect(() => {
    setNow(getServerNow());
    const id = window.setInterval(() => setNow(getServerNow()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
