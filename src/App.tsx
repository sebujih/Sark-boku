import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Ack, PickPayload, RoomState, Settings, Side } from '../shared/types';
import { Finished } from './components/Finished';
import { Game } from './components/Game';
import { SiteHeader } from './components/Header';
import { Home, JoinGate } from './components/Home';
import { Lobby } from './components/Lobby';
import type { PushToast, RoomActions, ToastTone } from './lib/actions';
import { installAudioUnlock, stopAllAudio } from './lib/audio';
import { copyText, errorText, inviteLink } from './lib/format';
import { emitAck, setServerTime, socket } from './lib/socket';
import { clearSession, loadProfile, loadSession, loadTheme, saveProfile, saveSession, saveTheme, type Profile, type Theme } from './lib/storage';

type Route = { name: 'home' } | { name: 'room'; code: string };

function parseRoute(pathname: string): Route {
  const m = /^\/r\/([A-Za-z0-9]{1,8})\/?$/.exec(pathname);
  if (m) return { name: 'room', code: m[1]!.toUpperCase() };
  return { name: 'home' };
}

interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const route = useMemo(() => parseRoute(pathname), [pathname]);
  const [state, setState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState<boolean>(socket.connected);
  const [replaced, setReplaced] = useState(false);
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [joinPhase, setJoinPhase] = useState<'idle' | 'joining' | 'gate'>('idle');
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setTheme] = useState<Theme>(() => loadTheme());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#141028' : '#fff4de');
    saveTheme(theme);
  }, [theme]);

  const toastSeq = useRef(0);
  const routeRef = useRef(route);
  const stateRef = useRef<RoomState | null>(state);
  const pendingCodeRef = useRef<string | null>(null);
  routeRef.current = route;
  stateRef.current = state;

  const pushToast = useCallback<PushToast>((text, tone = 'info') => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const changeProfile = useCallback((p: Profile) => {
    setProfile(p);
    saveProfile(p);
  }, []);

  const navigate = useCallback((path: string) => {
    window.history.pushState({}, '', path);
    setPathname(window.location.pathname);
  }, []);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Sekme arka plana geçince veya sayfadan çıkılırken ses kesilir; arkada çalmaya devam etmez.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') stopAllAudio();
    };
    const onPageHide = () => stopAllAudio();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Socket olayları (bir kez bağlanır)
  useEffect(() => {
    const uninstallAudio = installAudioUnlock();

    const onState = (s: RoomState) => {
      const r = routeRef.current;
      const accepted = (r.name === 'room' && r.code === s.code) || pendingCodeRef.current === s.code;
      if (!accepted) return;
      setServerTime(s.serverNow);
      pendingCodeRef.current = null;
      setState(s);
      setJoinPhase('idle');
      setJoinErr(null);
      setHomeError(null);
      if (r.name === 'room' && r.code === s.code) {
        const existing = loadSession(s.code);
        if (existing?.token) saveSession(s.code, { token: existing.token, playerId: s.you });
      }
    };

    const onConnect = () => {
      setConnected(true);
      const r = routeRef.current;
      if (r.name !== 'room') return;
      // Yalnızca sayfa yenilemeden kaynaklanan yeniden bağlanmalarda sessizce geri katıl.
      if (stateRef.current?.code !== r.code) return;
      const session = loadSession(r.code);
      if (!session?.token) return;
      void emitAck('room:join', { code: r.code, token: session.token }).then((res) => {
        if (res.ok && res.token) {
          saveSession(r.code, { token: res.token, playerId: res.playerId });
          return;
        }
        // Sunucu sıfırlanmış ya da oturum düşmüş olabilir.
        clearSession(r.code);
        setState(null);
        setJoinPhase('gate');
        setJoinErr(res.error === 'ROOM_NOT_FOUND' ? errorText('ROOM_NOT_FOUND') : null);
      });
    };

    const onDisconnect = () => setConnected(false);
    const onReplaced = () => {
      stopAllAudio();
      stateRef.current = null;
      setState(null);
      setReplaced(true);
    };

    socket.on('state', onState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('replaced', onReplaced);
    setConnected(socket.connected);

    return () => {
      uninstallAudio();
      socket.off('state', onState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('replaced', onReplaced);
    };
  }, []);

  // Rota değişince: odadan çıkıldıysa ayrıl; odaya girildiyse oturumla otomatik katıl ya da davet kapısını göster.
  useEffect(() => {
    const current = stateRef.current;
    if (current && (route.name !== 'room' || route.code !== current.code)) {
      stopAllAudio();
      stateRef.current = null;
      void emitAck('room:leave');
      setState(null);
    }
    if (route.name !== 'room') {
      setJoinPhase('idle');
      setJoinErr(null);
      setHomeError(null);
      return;
    }
    if (stateRef.current?.code === route.code) {
      setJoinPhase('idle');
      return;
    }
    const session = loadSession(route.code);
    if (!session?.token) {
      setJoinPhase('gate');
      setJoinErr(null);
      return;
    }
    let cancelled = false;
    setJoinPhase('joining');
    setJoinErr(null);
    void emitAck('room:join', { code: route.code, token: session.token }).then((res) => {
      if (cancelled) return;
      const r = routeRef.current;
      if (r.name !== 'room' || r.code !== route.code) return;
      if (res.ok && res.token) {
        saveSession(route.code, { token: res.token, playerId: res.playerId });
        return;
      }
      clearSession(route.code);
      setJoinPhase('gate');
      setJoinErr(res.error === 'ROOM_NOT_FOUND' ? errorText('ROOM_NOT_FOUND') : null);
    });
    return () => {
      cancelled = true;
    };
  }, [route]);

  const leaveRoom = useCallback(async () => {
    stopAllAudio();
    const s = stateRef.current;
    if (s) clearSession(s.code);
    stateRef.current = null;
    setState(null);
    setReplaced(false);
    setJoinPhase('idle');
    await emitAck('room:leave');
    navigate('/');
  }, [navigate]);

  const handleCreate = useCallback(async () => {
    const name = profile.name.trim();
    if (!name) {
      setHomeError('Önce adını yaz 🙂');
      return;
    }
    setBusy('create');
    setHomeError(null);
    const res = await emitAck('room:create', { name, emoji: profile.emoji });
    setBusy(null);
    if (!res.ok || !res.code || !res.token) {
      setHomeError(errorText(res.error));
      return;
    }
    saveProfile({ ...profile, name });
    saveSession(res.code, { token: res.token, playerId: res.playerId });
    pendingCodeRef.current = res.code;
    navigate(`/r/${res.code}`);
  }, [navigate, profile]);

  const handleJoin = useCallback(
    async (code: string) => {
      const name = profile.name.trim();
      if (!name) {
        setHomeError('Önce adını yaz 🙂');
        return;
      }
      setBusy('join');
      setHomeError(null);
      const res = await emitAck('room:join', { code, name, emoji: profile.emoji });
      setBusy(null);
      if (!res.ok || !res.code || !res.token) {
        setHomeError(errorText(res.error));
        return;
      }
      saveProfile({ ...profile, name });
      saveSession(res.code, { token: res.token, playerId: res.playerId });
      pendingCodeRef.current = res.code;
      navigate(`/r/${res.code}`);
    },
    [navigate, profile],
  );

  const gateJoin = useCallback(async () => {
    const r = routeRef.current;
    if (r.name !== 'room') return;
    const name = profile.name.trim();
    if (!name) return;
    setJoinPhase('joining');
    setJoinErr(null);
    const res = await emitAck('room:join', { code: r.code, name, emoji: profile.emoji });
    if (!res.ok || !res.token) {
      setJoinPhase('gate');
      setJoinErr(errorText(res.error));
      return;
    }
    saveProfile({ ...profile, name });
    saveSession(r.code, { token: res.token, playerId: res.playerId });
  }, [profile]);

  const resumeHere = useCallback(async () => {
    const r = routeRef.current;
    if (r.name !== 'room') return;
    const session = loadSession(r.code);
    if (!session?.token) {
      setReplaced(false);
      return;
    }
    const res = await emitAck('room:join', { code: r.code, token: session.token });
    if (res.ok) {
      setReplaced(false);
    } else {
      setReplaced(false);
      setState(null);
      stateRef.current = null;
      setJoinPhase('gate');
      setJoinErr(res.error === 'ROOM_NOT_FOUND' ? errorText('ROOM_NOT_FOUND') : null);
    }
  }, []);

  const abandonHere = useCallback(() => {
    stopAllAudio();
    const r = routeRef.current;
    // Karşı cihaz oyunda kalabilir; bu cihazdan odadan "ayrılma" göndermiyoruz.
    if (r.name === 'room') clearSession(r.code);
    stateRef.current = null;
    setState(null);
    setReplaced(false);
    setJoinPhase('idle');
    navigate('/');
  }, [navigate]);

  const act = useCallback(
    async (event: string, payload: unknown, opts?: { silent?: boolean }): Promise<Ack> => {
      const res = await emitAck(event, payload);
      if (!res.ok && !opts?.silent) pushToast(errorText(res.error), 'error');
      return res;
    },
    [pushToast],
  );

  const actions = useMemo<RoomActions>(
    () => ({
      startGame: () => act('game:start', {}),
      skipPreview: () => act('game:skipPreview', {}),
      skipReveal: () => act('game:skipReveal', {}),
      pick: (payload: PickPayload) => act('game:pick', payload, { silent: true }),
      vote: (side: Side) => act('game:vote', { side }, { silent: true }),
      updateSettings: (patch: Partial<Settings>) => act('lobby:settings', patch),
      setAudio: (on: boolean) => act('lobby:audio', { audioOn: on }),
      addTopic: (text: string) => act('lobby:topic:add', { text }),
      removeTopic: (id: string) => act('lobby:topic:remove', { id }),
      leave: leaveRoom,
    }),
    [act, leaveRoom],
  );

  const inRoom = route.name === 'room' && state?.code === route.code;
  const me = inRoom && state ? state.players.find((p) => p.id === state.you) : undefined;

  let content: ReactNode;
  if (route.name === 'home') {
    content = (
      <Home
        profile={profile}
        onProfileChange={changeProfile}
        onCreate={() => void handleCreate()}
        onJoin={(code) => void handleJoin(code)}
        busy={busy}
        error={homeError}
      />
    );
  } else if (inRoom && state) {
    if (state.phase === 'lobby') content = <Lobby state={state} actions={actions} pushToast={pushToast} />;
    else if (state.phase === 'playing') content = <Game state={state} actions={actions} />;
    else content = <Finished state={state} actions={actions} pushToast={pushToast} />;
  } else if (joinPhase === 'gate') {
    content = (
      <JoinGate
        code={route.code}
        profile={profile}
        onProfileChange={changeProfile}
        onJoin={() => void gateJoin()}
        onBack={() => navigate('/')}
        busy={false}
        error={joinErr}
      />
    );
  } else {
    content = (
      <div className="gate-wrap">
        <div className="card gate-card gate-loading">
          <span className="waiting-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <h2>Odaya bağlanılıyor…</h2>
          <p className="field-hint">Oda kodu: {route.code}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <SiteHeader
        state={inRoom ? state : null}
        myPlayer={me}
        connected={connected}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleAudio={me ? () => void actions.setAudio(!me.audioOn) : undefined}
        onLeave={inRoom ? () => void actions.leave() : undefined}
        onCopyCode={
          inRoom && state
            ? () => {
                void copyText(inviteLink(state.code)).then((ok) => {
                  pushToast(ok ? `Davet linki kopyalandı! Oda kodu: ${state.code}` : 'Kopyalanamadı.', ok ? 'success' : 'error');
                });
              }
            : undefined
        }
      />

      {!connected && (
        <div className="conn-banner" role="status">
          📡 Bağlantı koptu — yeniden bağlanıyor…
        </div>
      )}

      {content}

      {replaced && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="replaced-title">
          <div className="card modal-card">
            <span className="kicker kicker-coral rotate-neg">📱 başka cihaz</span>
            <h2 id="replaced-title">Odaya başka bir sekmeden girildi</h2>
            <p>
              Aynı oyuncuyla başka bir sekme ya da cihazdan bağlanıldı. Buradan devam edersen diğer cihaz oyundan
              düşer.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => void resumeHere()}>
                Bu cihazda devam et
              </button>
              <button type="button" className="btn btn-paper btn-lg" onClick={abandonHere}>
                Ana sayfaya dön
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
