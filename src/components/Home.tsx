import { useState, type FormEvent } from 'react';
import type { Profile } from '../lib/storage';
import { cls } from '../lib/format';
import { EmojiPicker } from './Avatar';
import { IconArrowRight, IconDice, IconHeadphones, IconMic, IconSparkles, IconTrophy } from './icons';

const HOW_TO = [
  {
    n: '1',
    emoji: '🔗',
    icon: <IconDice size={22} />,
    title: 'Oda kur, linki paylaş',
    text: 'Arkadaşların telefonundan davet linkine tıklayıp adıyla katılsın. 3–8 kişi yeterli.',
  },
  {
    n: '2',
    emoji: '🎯',
    icon: <IconMic size={22} />,
    title: 'Tema gelir, şarkını seç',
    text: 'Her düelloda iki rakip 30 saniye içinde o temaya uyan şarkıyı arar ve gizlice kilitler.',
  },
  {
    n: '3',
    emoji: '🎧',
    icon: <IconHeadphones size={22} />,
    title: 'Kör dinleme: A mı, B mi?',
    text: 'Şarkılar kimin seçtiği belli olmadan, 30 sn’lik önizlemenin en hareketli yerinden çalar. Diğerleri oylar.',
  },
  {
    n: '4',
    emoji: '🏆',
    icon: <IconTrophy size={22} />,
    title: 'Kazanan tur atlar',
    text: 'En çok oyu alan bir üst tura çıkar. Son ayakta kalan şampiyon olur!',
  },
];

export function HowTo() {
  return (
    <section className="howto" aria-label="Nasıl oynanır">
      <div className="section-head">
        <span className="kicker kicker-sun rotate-neg">🎈 nasıl oynanır?</span>
        <h2>Dört adımda parti hazır</h2>
      </div>
      <div className="howto-grid">
        {HOW_TO.map((step) => (
          <article key={step.n} className="card howto-card">
            <div className="howto-top">
              <span className="howto-num">{step.n}</span>
              <span className="howto-emoji" aria-hidden="true">
                {step.emoji}
              </span>
            </div>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProfileCard({ profile, onProfileChange }: { profile: Profile; onProfileChange: (p: Profile) => void }) {
  return (
    <div className="card play-card">
      <div className="play-card-head">
        <span className="step-dot">1</span>
        <h2>Kendini seç</h2>
      </div>
      <label className="field-label" htmlFor="profile-name">
        Takma adın
      </label>
      <input
        id="profile-name"
        className="text-input text-input-lg"
        value={profile.name}
        maxLength={16}
        placeholder="Örn. Ayşe"
        autoComplete="nickname"
        onChange={(e) => onProfileChange({ ...profile, name: e.target.value })}
      />
      <label className="field-label">Avatarın</label>
      <EmojiPicker value={profile.emoji} onChange={(emoji) => onProfileChange({ ...profile, emoji })} />
    </div>
  );
}

export function Home({
  profile,
  onProfileChange,
  onCreate,
  onJoin,
  busy,
  error,
}: {
  profile: Profile;
  onProfileChange: (p: Profile) => void;
  onCreate: () => void;
  onJoin: (code: string) => void;
  busy: 'create' | 'join' | null;
  error: string | null;
}) {
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const hasName = profile.name.trim().length > 0;

  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) {
      setCodeError('Önce soldaki karttan adını yaz 🙂');
      return;
    }
    if (code.length !== 4) {
      setCodeError('Oda kodu 4 harf olmalı.');
      return;
    }
    setCodeError(null);
    onJoin(code);
  };

  return (
    <div className="page home-page">
      <section className="hero">
        <div className="hero-copy">
          <span className="kicker kicker-coral rotate-1">🎉 arkadaşlarla online parti oyunu</span>
          <h1 className="hero-title">
            Tema gelir,
            <br />
            <span className="hl hl-sun">şarkıyı sen seçersin.</span>
          </h1>
          <p className="hero-lead">
            Her düelloda bir tema çıkar; iki rakip o temaya en çok yakışan şarkıyı kapmak için yarışır. Şarkılar
            kimin seçtiği belli olmadan <strong>A</strong> ve <strong>B</strong> olarak çalar, oda oylar, kazanan tur
            atlar. Son ayakta kalan şampiyon olur!
          </p>
          <div className="hero-chips">
            <span className="mini-chip">👥 3–8 oyuncu</span>
            <span className="mini-chip">🎧 30 sn’lik önizleme</span>
            <span className="mini-chip">📱 telefon yeterli</span>
            <span className="mini-chip">⚡ kurulum yok</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-blob" />
          <div className="vinyl vinyl-big">
            <div className="vinyl-label">🎵</div>
          </div>
          <span className="sticker sticker-a">🎤</span>
          <span className="sticker sticker-b">🎸</span>
          <span className="sticker sticker-c">🪩</span>
          <span className="sticker sticker-d">💥</span>
          <span className="sticker sticker-vs">VS</span>
        </div>
      </section>

      <section className="play-grid" aria-label="Oyuna başla">
        <ProfileCard profile={profile} onProfileChange={onProfileChange} />
        <div className="card play-card play-card-room">
          <div className="play-card-head">
            <span className="step-dot step-dot-coral">2</span>
            <h2>Masaya otur</h2>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-xl btn-block"
            onClick={onCreate}
            disabled={!hasName || busy !== null}
          >
            {busy === 'create' ? (
              'Oda kuruluyor…'
            ) : (
              <>
                <IconSparkles size={20} /> Yeni Oda Kur
              </>
            )}
          </button>
          <div className="divider">
            <span>ya da kodla katıl</span>
          </div>
          <form className="join-row" onSubmit={submitJoin}>
            <input
              className="text-input code-input"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
                setCodeError(null);
              }}
              placeholder="QNUH"
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Oda kodu"
              inputMode="text"
            />
            <button type="submit" className="btn btn-sun btn-xl" disabled={!hasName || busy !== null}>
              {busy === 'join' ? 'Katılınıyor…' : 'Katıl'}
            </button>
          </form>
          {(codeError || error) && (
            <p className="form-error" role="alert">
              {codeError ?? error}
            </p>
          )}
          {!hasName && <p className="field-hint">Önce soldaki karttan adını yaz 🙂</p>}
          <p className="field-hint">
            Oda kurunca 4 harflik bir kod ve davet linki alırsın; linki arkadaşlarına yollaman yeterli.
          </p>
        </div>
      </section>

      <HowTo />

      <p className="home-note">
        🎵 Oyun içi sesler 30 saniyelik önizlemelerdir (iTunes / Deezer) ve şarkının en hareketli yerinden başlar. Tam
        şarkıyı dinlemek istersen tek dokunuşla YouTube Music’te açılır. Bu site Spotify ya da başka bir markayla
        bağlantılı değildir.
      </p>
    </div>
  );
}

export function JoinGate({
  code,
  profile,
  onProfileChange,
  onJoin,
  onBack,
  busy,
  error,
}: {
  code: string;
  profile: Profile;
  onProfileChange: (p: Profile) => void;
  onJoin: () => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
}) {
  const hasName = profile.name.trim().length > 0;
  return (
    <div className="gate-wrap">
      <div className="card gate-card">
        <span className="kicker kicker-grape rotate-neg">🎟️ davetlisin</span>
        <h1>Odaya katıl</h1>
        <div className="gate-code" aria-label={`Oda kodu ${code}`}>
          <span>Oda kodu</span>
          <strong>{code}</strong>
        </div>
        <ProfileCard profile={profile} onProfileChange={onProfileChange} />
        <button
          type="button"
          className={cls('btn btn-primary btn-xl btn-block')}
          onClick={onJoin}
          disabled={!hasName || busy}
        >
          {busy ? 'Katılınıyor…' : 'Odaya Katıl'} <IconArrowRight size={20} />
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn-ghost btn-sm gate-back" onClick={onBack}>
          ← Ana sayfaya dön
        </button>
      </div>
    </div>
  );
}
