import { useEffect, useRef, useState } from 'react';
import type { PlayerView, RoomState } from '../../shared/types';
import type { Theme } from '../lib/storage';
import { useAudio } from '../lib/audio';
import { cls } from '../lib/format';
import { IconCopy, IconHome, IconMoon, IconSpeakerOff, IconSpeakerOn, IconSun, LogoVinyl } from './icons';
import { VolumeSlider } from './VolumeSlider';

interface HeaderProps {
  state: RoomState | null;
  myPlayer?: PlayerView;
  connected: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  onToggleAudio?: () => void;
  onLeave?: () => void;
  onCopyCode?: () => void;
}

export function SiteHeader({
  state,
  myPlayer,
  connected,
  theme,
  onToggleTheme,
  onToggleAudio,
  onLeave,
  onCopyCode,
}: HeaderProps) {
  const themeLabel = theme === 'dark' ? 'Açık temaya geç' : 'Karanlık temaya geç';
  const audio = useAudio();
  const [volOpen, setVolOpen] = useState(false);
  const volWrapRef = useRef<HTMLDivElement | null>(null);
  const muted = audio.volume <= 0.001;

  useEffect(() => {
    if (!volOpen) return undefined;
    const onDown = (e: PointerEvent) => {
      if (volWrapRef.current && !volWrapRef.current.contains(e.target as Node)) setVolOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVolOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [volOpen]);

  return (
    <header className="site-header">
      <div className={cls('header-inner', state && 'has-room')}>
        <div className="brand" aria-label="Şarkı Düellosu">
          <span className="brand-mark">
            <LogoVinyl size={24} />
          </span>
          <span className="brand-name">
            Şarkı <em>Düellosu</em>
          </span>
        </div>

        <div className="header-actions">
          {state && (
            <>
              {!connected && <span className="conn-pill">bağlanıyor…</span>}
              <button
                type="button"
                className="code-chip"
                onClick={onCopyCode}
                title="Oda kodunu ve davet linkini kopyala"
                aria-label={`Oda kodu ${state.code}. Davet linkini kopyala.`}
              >
                <span className="code-chip-label">Oda</span>
                <strong>{state.code}</strong>
                <IconCopy size={14} />
              </button>
              {myPlayer && onToggleAudio && (
                <button
                  type="button"
                  className={cls('btn btn-sm', myPlayer.audioOn ? 'btn-sun' : 'btn-paper')}
                  onClick={onToggleAudio}
                  title="Bu cihazda sesi aç / kapat (hoparlör)"
                  aria-pressed={myPlayer.audioOn}
                  aria-label={myPlayer.audioOn ? 'Bu cihazın hoparlörü açık' : 'Bu cihazın hoparlörü kapalı'}
                >
                  {myPlayer.audioOn ? <IconSpeakerOn size={16} /> : <IconSpeakerOff size={16} />}
                  <span className="hide-xs">{myPlayer.audioOn ? 'Ses açık' : 'Ses kapalı'}</span>
                </button>
              )}
              {onLeave && (
                <button
                  type="button"
                  className="btn btn-sm btn-paper menu-btn"
                  onClick={onLeave}
                  title="Odadan ayrıl ve ana menüye dön"
                  aria-label="Ana menüye dön"
                >
                  <IconHome size={16} /> <span className="menu-btn-label">Ana menü</span>
                </button>
              )}
            </>
          )}
          {!state && <span className="header-tag">🎉 online parti oyunu</span>}

          <div className="vol-wrap" ref={volWrapRef}>
            <button
              type="button"
              className={cls('btn btn-sm btn-paper vol-btn', muted && 'is-muted')}
              onClick={() => setVolOpen((o) => !o)}
              title="Ses seviyesi"
              aria-label="Ses seviyesi"
              aria-haspopup="dialog"
              aria-expanded={volOpen}
            >
              {muted ? <IconSpeakerOff size={17} /> : <IconSpeakerOn size={17} />}
            </button>
            {volOpen && (
              <div className="vol-popover" role="dialog" aria-label="Ses seviyesi">
                <span className="vol-popover-title">Ses seviyesi</span>
                <VolumeSlider />
                <span className="vol-popover-hint">Tüm seslere uygulanır · bu cihazda hatırlanır</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-sm btn-paper theme-toggle"
            onClick={onToggleTheme}
            title={themeLabel}
            aria-label={themeLabel}
          >
            {theme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
          </button>
        </div>
      </div>
    </header>
  );
}
