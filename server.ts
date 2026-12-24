import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { ServerMessage } from './src/services/multiplayer-protocol.ts';

const PORT = Number(process.env.PORT || 3000);
const TICK_MS = 50;

type RoomManagerModule = typeof import('./src/server/multiplayer.ts');

async function loadRoomManager(): Promise<RoomManagerModule> {
  const distPath = path.resolve(process.cwd(), 'dist/multiplayer-core.mjs');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distPath)) {
    return (await import(distPath)) as RoomManagerModule;
  }
  try {
    return await import('./src/server/multiplayer.ts');
  } catch {
    return (await import(distPath)) as RoomManagerModule;
  }
}

async function startServer(): Promise<void> {
  const { MultiplayerRoomManager } = await loadRoomManager();
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const sockets = new Map<string, WebSocket>();

  const manager = new MultiplayerRoomManager((clientId: string, message: ServerMessage) => {
    const socket = sockets.get(clientId);
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const lobby = manager.getLobby(req.params.code);
    if (!lobby) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json({ lobby });
  });

  wss.on('connection', (socket) => {
    const clientId = randomUUID();
    sockets.set(clientId, socket);
    socket.on('message', (data) => {
      try {
        const parsed = JSON.parse(String(data));
        manager.handleMessage(clientId, parsed);
      } catch {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'error', message: 'Invalid JSON payload' } satisfies ServerMessage));
        }
      }
    });
    socket.on('close', () => {
      sockets.delete(clientId);
      manager.disconnect(clientId);
    });
    socket.on('error', () => {
      sockets.delete(clientId);
      manager.disconnect(clientId);
    });
  });

  const tickHandle = setInterval(() => {
    manager.tick(TICK_MS);
  }, TICK_MS);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('close', () => {
    clearInterval(tickHandle);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Infernal Defense server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
