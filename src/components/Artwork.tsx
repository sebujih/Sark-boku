import { useState } from 'react';
import type { PublicSong } from '../../shared/types';

export function Artwork({ song, size = 48, className }: { song: Pick<PublicSong, 'artwork' | 'title'>; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!song.artwork || failed) {
    return (
      <span
        className={`artwork artwork-fallback${className ? ` ${className}` : ''}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
        aria-hidden="true"
      >
        🎵
      </span>
    );
  }
  return (
    <img
      className={`artwork${className ? ` ${className}` : ''}`}
      src={song.artwork}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
    />
  );
}
