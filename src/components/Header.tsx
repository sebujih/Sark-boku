import type { PlayerView, RoomState } from '../../shared/types';
import type { Theme } from '../lib/storage';
import { cls } from '../lib/format';
import { IconCopy, IconMoon, IconSpeakerOff, IconSpeakerOn, IconSun, LogoVinyl } from './icons';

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
                  title="Bu cihazda sesi aç / kapat"
                  aria-pressed={myPlayer.audioOn}
                >
                  {myPlayer.audioOn ? <IconSpeakerOn size={16} /> : <IconSpeakerOff size={16} />}
                  <span className="hide-xs">{myPlayer.audioOn ? 'Ses açık' : 'Ses kapalı'}</span>
                </button>
              )}
              {onLeave && (
                <button type="button" className="btn btn-sm btn-paper" onClick={onLeave} title="Odadan ayrıl">
                  Çık
                </button>
              )}
            </>
          )}
          {!state && <span className="header-tag">🎉 online parti oyunu</span>}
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
