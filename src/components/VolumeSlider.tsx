import { setVolume, toggleMute, useAudio } from '../lib/audio';
import { cls } from '../lib/format';
import { IconSpeakerOff, IconSpeakerOn } from './icons';

/**
 * Ana ses seviyesi kaydırıcısı: tüm seslere (düello, tekrar dinle, önizleme) uygulanır
 * ve cihazda hatırlanır. 0'a çekince sessize alınmış olur.
 */
export function VolumeSlider({ compact = false, label = 'Ses seviyesi' }: { compact?: boolean; label?: string }) {
  const audio = useAudio();
  const pct = Math.round(audio.volume * 100);
  return (
    <div className={cls('volume-row', compact && 'is-compact')}>
      <button
        type="button"
        className="volume-mute-btn"
        onClick={(e) => {
          e.stopPropagation();
          toggleMute();
        }}
        aria-label={pct === 0 ? 'Sesi aç' : 'Sessize al'}
        title={pct === 0 ? 'Sesi aç' : 'Sessize al'}
      >
        {pct === 0 ? <IconSpeakerOff size={17} /> : <IconSpeakerOn size={17} />}
      </button>
      <input
        className="volume-range"
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        onChange={(e) => setVolume(Number(e.target.value) / 100)}
        aria-label={label}
      />
      <span className="volume-pct" aria-hidden="true">
        {pct}%
      </span>
    </div>
  );
}
