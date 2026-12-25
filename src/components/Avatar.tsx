import { EMOJIS } from '../../shared/constants';
import { cls } from '../lib/format';

export function Avatar({
  emoji,
  color,
  size = 44,
  className,
  dim,
  ring,
}: {
  emoji: string;
  color: string;
  size?: number;
  className?: string;
  dim?: boolean;
  ring?: boolean;
}) {
  return (
    <span
      className={cls('avatar', dim && 'is-dim', ring && 'has-ring', className)}
      style={{ background: color, width: size, height: size, fontSize: Math.round(size * 0.52) }}
      aria-hidden="true"
    >
      <span className="avatar-emoji">{emoji}</span>
    </span>
  );
}

export function EmojiPicker({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  return (
    <div className="emoji-grid" role="radiogroup" aria-label="Avatar seç">
      {EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          role="radio"
          aria-checked={value === emoji}
          aria-label={`Avatar ${emoji}`}
          className={cls('emoji-btn', value === emoji && 'is-selected')}
          onClick={() => onChange(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
