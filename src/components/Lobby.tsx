import { useState, type FormEvent } from 'react';
import { LISTEN_OPTIONS, MAX_CUSTOM_TOPICS, MAX_PLAYERS, MIN_PLAYERS, PICK_OPTIONS, VOTE_OPTIONS } from '../../shared/constants';
import type { PlayerView, RoomState, Settings } from '../../shared/types';
import type { PushToast, RoomActions } from '../lib/actions';
import { cls, copyText, inviteLink, whatsappInvite } from '../lib/format';
import { Avatar } from './Avatar';
import {
  IconCheck,
  IconCrown,
  IconLink,
  IconLock,
  IconSpeakerOn,
  IconUsers,
  IconWhatsApp,
  IconX,
} from './icons';

export function Lobby({ state, actions, pushToast }: { state: RoomState; actions: RoomActions; pushToast: PushToast }) {
  const me = state.players.find((p) => p.id === state.you);
  const host = state.players.find((p) => p.id === state.hostId);
  const isHost = state.hostId === state.you;
  const connectedCount = state.players.filter((p) => p.connected).length;
  const canStart = isHost && connectedCount >= MIN_PLAYERS;

  const [topicText, setTopicText] = useState('');
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const link = inviteLink(state.code);

  const copyInvite = async () => {
    const ok = await copyText(link);
    pushToast(ok ? 'Davet linki kopyalandı! 🎉' : `Kopyalanamadı, adresi elle kopyala: ${link}`, ok ? 'success' : 'error');
  };

  const submitTopic = async (e: FormEvent) => {
    e.preventDefault();
    const text = topicText.trim();
    if (text.length < 2) {
      pushToast('Tema en az 2 karakter olmalı.', 'error');
      return;
    }
    setAdding(true);
    const res = await actions.addTopic(text);
    setAdding(false);
    if (res.ok) {
      setTopicText('');
      pushToast('Tema havuza eklendi ✨', 'success');
    }
  };

  const start = async () => {
    setStarting(true);
    await actions.startGame();
    setStarting(false);
  };

  return (
    <main className="page lobby-page">
      <div className="lobby-grid">
        <div className="lobby-col">
          <section className="card invite-card">
            <span className="kicker kicker-grape rotate-neg">📣 davet</span>
            <h2>Arkadaşlarını çağır</h2>
            <p className="card-sub">Oda kodunu söyle ya da linki paylaş; linke tıklayan doğrudan odaya gelir.</p>
            <div className="code-tiles" aria-label={`Oda kodu ${state.code}`}>
              {state.code.split('').map((ch, i) => (
                <span key={i} className="code-tile" style={{ animationDelay: `${i * 70}ms` }}>
                  {ch}
                </span>
              ))}
            </div>
            <div className="invite-actions">
              <button type="button" className="btn btn-primary" onClick={copyInvite}>
                <IconLink size={18} /> Linki kopyala
              </button>
              <a className="btn btn-mint" href={whatsappInvite(state.code)} target="_blank" rel="noreferrer">
                <IconWhatsApp size={18} /> WhatsApp
              </a>
            </div>
            <p className="invite-url" title={link}>
              {link}
            </p>
          </section>

          <SettingsCard state={state} isHost={isHost} actions={actions} />
        </div>

        <div className="lobby-col">
          <section className="card players-card">
            <div className="card-head">
              <h2>
                <IconUsers size={20} /> Oyuncular
              </h2>
              <span className="count-badge">
                {connectedCount}/{MAX_PLAYERS}
              </span>
            </div>
            <ul className="players-list">
              {state.players.map((p) => (
                <PlayerRow key={p.id} p={p} isSelf={p.id === state.you} actions={actions} />
              ))}
              {Array.from({ length: Math.max(0, Math.min(MIN_PLAYERS, MAX_PLAYERS) - state.players.length) }).map((_, i) => (
                <li key={`empty-${i}`} className="player-row player-empty">
                  <span className="empty-plus">+</span>
                  <span>Boş yer — davet linkini paylaş</span>
                </li>
              ))}
            </ul>
            <div className="audio-hint">
              <IconSpeakerOn size={17} />
              <p>
                <strong>Hoparlör:</strong> Aynı odadaysanız sesi tek cihazda (genelde oda sahibinde) açık bırakın.
                Uzaktan oynuyorsanız herkes sağ üstteki <em>Ses kapalı</em> düğmesine basıp kendi cihazında açsın.
              </p>
            </div>
          </section>

          <TopicsCard
            state={state}
            isHost={isHost}
            topicText={topicText}
            setTopicText={setTopicText}
            adding={adding}
            submitTopic={submitTopic}
            actions={actions}
          />
        </div>
      </div>

      <div className={cls('start-bar card', isHost && 'is-host')}>
        {isHost ? (
          <>
            <div className="start-copy">
              <strong>
                {connectedCount >= MIN_PLAYERS
                  ? 'Her şey hazır!'
                  : `Birkaç kişi daha lazım (${connectedCount}/${MIN_PLAYERS})`}
              </strong>
              <span>
                {connectedCount >= MIN_PLAYERS
                  ? 'Başlatınca kura çekilir ve ilk tema gelir. Tek elemeli turnuva; en fazla 8 oyuncu.'
                  : 'En az 3 oyuncu gerekli — şarkıları oylayacak birileri de olmalı 😄'}
              </span>
            </div>
            <button type="button" className="btn btn-primary btn-xl" onClick={start} disabled={!canStart || starting}>
              {starting ? 'Kura çekiliyor…' : 'Turnuvayı Başlat 🏁'}
            </button>
          </>
        ) : (
          <div className="waiting-row">
            <span className="waiting-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <div>
              <strong>{host ? `Oda sahibi ${host.emoji} ${host.name}` : 'Oda sahibi'} bekleniyor…</strong>
              <span>Başlatınca kura çekilir, turnuva ağacı belli olur ve ilk tema gelir.</span>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function PlayerRow({ p, isSelf, actions }: { p: PlayerView; isSelf: boolean; actions: RoomActions }) {
  return (
    <li className={cls('player-row', !p.connected && 'is-offline', p.isHost && 'is-host-row')}>
      <Avatar emoji={p.emoji} color={p.color} size={42} />
      <div className="player-info">
        <strong>
          {p.name}
          {isSelf && <span className="you-tag">sen</span>}
        </strong>
        <div className="player-badges">
          {p.isHost && (
            <span className="badge badge-sun">
              <IconCrown size={12} /> oda sahibi
            </span>
          )}
          {!p.connected && <span className="badge badge-coral">bağlantı koptu</span>}
          {p.connected && p.audioOn && (
            <span className="badge badge-mint">
              <IconSpeakerOn size={12} /> hoparlör
            </span>
          )}
        </div>
      </div>
      {isSelf && (
        <button
          type="button"
          className={cls('btn btn-sm', p.audioOn ? 'btn-sun' : 'btn-paper')}
          onClick={() => void actions.setAudio(!p.audioOn)}
          aria-pressed={p.audioOn}
          title="Bu cihazda sesi aç / kapat"
        >
          <IconSpeakerOn size={15} /> {p.audioOn ? 'Ses açık' : 'Sesi aç'}
        </button>
      )}
    </li>
  );
}

const SETTING_ROWS: Array<{ key: keyof Settings; label: string; hint: string; options: readonly number[] }> = [
  { key: 'pickSeconds', label: 'Şarkı seçme', hint: 'Rakiplerin şarkı bulup kilitleme süresi', options: PICK_OPTIONS },
  { key: 'listenSeconds', label: 'Dinleme', hint: 'Her şarkının kaç saniye çalacağı', options: LISTEN_OPTIONS },
  { key: 'voteSeconds', label: 'Oylama', hint: 'Herkes oy vermezse süre bitince kapanır', options: VOTE_OPTIONS },
];

function SettingsCard({ state, isHost, actions }: { state: RoomState; isHost: boolean; actions: RoomActions }) {
  return (
    <section className="card settings-card">
      <div className="card-head">
        <h2>⚙️ Oyun ayarları</h2>
        {!isHost && (
          <span className="locked-note">
            <IconLock size={14} /> sadece oda sahibi
          </span>
        )}
      </div>
      <div className="settings-list">
        {SETTING_ROWS.map((row) => (
          <div key={row.key} className="setting-row">
            <div className="setting-label">
              <strong>{row.label}</strong>
              <span>{row.hint}</span>
            </div>
            <div className="segmented" role="group" aria-label={row.label}>
              {row.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={cls('segment', state.settings[row.key] === opt && 'is-active')}
                  disabled={!isHost || state.settings[row.key] === opt}
                  onClick={() => void actions.updateSettings({ [row.key]: opt })}
                >
                  {opt} sn
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function TopicsCard({
  state,
  isHost,
  topicText,
  setTopicText,
  adding,
  submitTopic,
  actions,
}: {
  state: RoomState;
  isHost: boolean;
  topicText: string;
  setTopicText: (v: string) => void;
  adding: boolean;
  submitTopic: (e: FormEvent) => void;
  actions: RoomActions;
}) {
  const total = state.topics.builtInCount + state.topics.custom.length;
  const full = state.topics.custom.length >= MAX_CUSTOM_TOPICS;
  return (
    <section className="card topics-card">
      <div className="card-head">
        <h2>💡 Tema havuzu</h2>
        <span className="count-badge">{total} tema</span>
      </div>
      <div className="topic-chips">
        {state.topics.sample.map((t) => (
          <span key={t.text} className="topic-chip">
            {t.emoji} {t.text}
          </span>
        ))}
        <span className="topic-chip topic-chip-more">
          +{Math.max(0, state.topics.builtInCount - state.topics.sample.length)} hazır tema daha
        </span>
      </div>
      {state.topics.custom.length > 0 && (
        <div className="custom-topics">
          <span className="field-label">Senin eklediklerin</span>
          <div className="topic-chips">
            {state.topics.custom.map((t) => (
              <span key={t.id} className="topic-chip topic-chip-custom">
                {t.emoji} {t.text}
                {isHost && (
                  <button
                    type="button"
                    className="chip-remove"
                    onClick={() => void actions.removeTopic(t.id)}
                    aria-label={`${t.text} temasını kaldır`}
                    title="Temayı kaldır"
                  >
                    <IconX size={12} />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
      <form className="topic-form" onSubmit={submitTopic}>
        <input
          className="text-input"
          value={topicText}
          maxLength={40}
          placeholder="Kendi temanı ekle: örn. “Kahvaltıda kavga”"
          aria-label="Yeni tema"
          onChange={(e) => setTopicText(e.target.value)}
        />
        <button type="submit" className="btn btn-sun" disabled={adding || full || topicText.trim().length < 2}>
          {adding ? '…' : 'Ekle'}
        </button>
      </form>
      <p className="field-hint">
        Her düelloya havuzdan rastgele bir tema çıkar; aynı tema turnuvada bir kez kullanılır.
        {full ? ' Havuz doldu (en fazla 20 özel tema).' : ''}
      </p>
    </section>
  );
}

/** Lobi dışından da kullanılabilecek küçük onay ikonu. */
export function ReadyMark() {
  return (
    <span className="ready-mark">
      <IconCheck size={14} /> hazır
    </span>
  );
}
