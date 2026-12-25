import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { handleAudio, handleSearch } from './music';
import { RoomManager } from './rooms';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, '../..');
const clientDist = path.join(rootDir, 'dist', 'client');
const indexHtml = path.join(clientDist, 'index.html');
const hasBuild = existsSync(indexHtml);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});
app.get('/api/search', (req, res) => {
  void handleSearch(req, res);
});
app.get('/api/audio', (req, res) => {
  void handleAudio(req, res);
});

if (hasBuild) {
  app.use(
    express.static(clientDist, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
} else {
  app.get('/', (_req, res) => {
    res
      .status(200)
      .type('text/plain; charset=utf-8')
      .send('Şarkı Düellosu API çalışıyor. Geliştirme arayüzü için: http://localhost:5173');
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: true, credentials: true },
  pingInterval: 10000,
  pingTimeout: 10000,
  maxHttpBufferSize: 100_000,
});
const manager = new RoomManager(io);

type AckFn = (res: unknown) => void;
type SocketData = { code?: string; playerId?: string };

function reply(cb: unknown, res: unknown): void {
  if (typeof cb === 'function') (cb as AckFn)(res);
}

function onEvent(socket: Socket, event: string, handler: (payload: unknown, cb?: unknown) => void): void {
  socket.on(event, (payload: unknown, cb?: unknown) => {
    try {
      handler(payload, cb);
    } catch (err) {
      console.error(`[socket] ${event} failed:`, err);
      reply(cb, { ok: false, error: 'INTERNAL' });
    }
  });
}

/** Soketi (varsa) eski odasından çıkarır. */
function detach(socket: Socket): void {
  const data = socket.data as SocketData;
  if (data.code && data.playerId) {
    manager.get(data.code)?.leave(data.playerId, socket.id);
  }
  socket.data = {};
}

function roomCtx(socket: Socket): { room: NonNullable<ReturnType<RoomManager['get']>>; playerId: string } | null {
  const data = socket.data as SocketData;
  if (!data.code || !data.playerId) return null;
  const room = manager.get(data.code);
  if (!room) return null;
  return { room, playerId: data.playerId };
}

io.on('connection', (socket) => {
  onEvent(socket, 'room:create', (payload, cb) => {
    const body = (payload ?? {}) as { name?: unknown; emoji?: unknown };
    const stale = (socket.data as SocketData).code;
    if (stale) detach(socket);
    const room = manager.create();
    if (!room) {
      reply(cb, { ok: false, error: 'SERVER_FULL' });
      return;
    }
    const res = room.addPlayer(body, socket.id);
    if (!res.ok) {
      manager.dispose(room.code);
      reply(cb, { ok: false, error: res.error });
      return;
    }
    socket.data = { code: room.code, playerId: res.player.id };
    reply(cb, { ok: true, code: room.code, playerId: res.player.id, token: res.player.token });
    room.commit();
  });

  onEvent(socket, 'room:join', (payload, cb) => {
    const body = (payload ?? {}) as { code?: unknown; token?: unknown; name?: unknown; emoji?: unknown };
    const code = String(body.code ?? '').toUpperCase().trim();
    const token = typeof body.token === 'string' ? body.token : '';
    const room = manager.get(code);
    if (!room) {
      reply(cb, { ok: false, error: 'ROOM_NOT_FOUND' });
      return;
    }
    // Aynı soket zaten bu odada mı?
    const current = socket.data as SocketData;
    if (current.code === room.code && current.playerId) {
      const me = room.players.get(current.playerId);
      if (me && !me.left && me.connected && (!token || me.token === token)) {
        reply(cb, { ok: true, code: room.code, playerId: me.id, token: me.token });
        room.commit(); // durumu tekrar gönder (kaçırılmış olabilir)
        return;
      }
      detach(socket);
    } else if (current.code) {
      detach(socket);
    }

    let player = token ? room.rejoin(token, socket.id) : null;
    if (!player) {
      if (token) {
        reply(cb, { ok: false, error: 'INVALID_TOKEN' });
        return;
      }
      const res = room.addPlayer(body, socket.id);
      if (!res.ok) {
        reply(cb, { ok: false, error: res.error });
        return;
      }
      player = res.player;
    }
    socket.data = { code: room.code, playerId: player.id };
    reply(cb, { ok: true, code: room.code, playerId: player.id, token: player.token });
    room.commit();
  });

  onEvent(socket, 'room:leave', (_payload, cb) => {
    const d = socket.data as SocketData;
    if (d.code && d.playerId) {
      manager.get(d.code)?.leave(d.playerId, socket.id);
    }
    socket.data = {};
    reply(cb, { ok: true });
  });

  onEvent(socket, 'lobby:settings', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.updateSettings(ctx.playerId, payload));
  });

  onEvent(socket, 'lobby:audio', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    const audioOn = !!(payload as { audioOn?: unknown } | null)?.audioOn;
    reply(cb, ctx.room.setAudio(ctx.playerId, audioOn));
  });

  onEvent(socket, 'lobby:topic:add', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.addTopic(ctx.playerId, (payload as { text?: unknown } | null)?.text));
  });

  onEvent(socket, 'lobby:topic:remove', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.removeTopic(ctx.playerId, (payload as { id?: unknown } | null)?.id));
  });

  onEvent(socket, 'game:start', (_payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.startGame(ctx.playerId));
  });

  onEvent(socket, 'game:pick', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.submitPick(ctx.playerId, payload));
  });

  onEvent(socket, 'game:vote', (payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.submitVote(ctx.playerId, (payload as { side?: unknown } | null)?.side));
  });

  onEvent(socket, 'game:skipPreview', (_payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.skipPreview(ctx.playerId));
  });

  onEvent(socket, 'game:skipReveal', (_payload, cb) => {
    const ctx = roomCtx(socket);
    if (!ctx) return reply(cb, { ok: false, error: 'NOT_IN_ROOM' });
    reply(cb, ctx.room.skipReveal(ctx.playerId));
  });

  socket.on('disconnect', () => {
    const d = socket.data as SocketData;
    if (d.code && d.playerId) {
      try {
        manager.get(d.code)?.handleDisconnect(d.playerId, socket.id);
      } catch (err) {
        console.error('[socket] disconnect failed:', err);
      }
    }
  });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' });
});

const port = Number(process.env.PORT) || 3001;
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`🎧 Şarkı Düellosu sunucusu http://localhost:${port} adresinde çalışıyor${hasBuild ? '' : ' (istemci: Vite dev sunucusu)'}`);
});

process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});
