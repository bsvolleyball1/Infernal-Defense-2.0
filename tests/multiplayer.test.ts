import { describe, expect, it } from 'vitest';
import { getMap, routesFor } from '../src/content/catalog';
import { coopLevels, vsLevels, type ServerMessage } from '../src/services/multiplayer-protocol';
import { createDefenseState } from '../src/game/defense-state';
import { GameEngine } from '../src/game/engine';
import { isValidTowerGridPosition } from '../src/game/geometry';
import { MultiplayerRoomManager } from '../src/server/multiplayer';
import { deviceMapLayout } from '../src/ui/mobile-map-layout';
import type { MultiplayerLevel } from '../src/domain/model';

function createHarness() {
  const outbox = new Map<string, ServerMessage[]>();
  const manager = new MultiplayerRoomManager((clientId, message) => {
    const queue = outbox.get(clientId) ?? [];
    queue.push(message);
    outbox.set(clientId, queue);
  });
  const take = (clientId: string) => {
    const messages = outbox.get(clientId) ?? [];
    outbox.set(clientId, []);
    return messages;
  };
  const lastSnapshot = (clientId: string) => {
    const msgs = take(clientId);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.type === 'snapshot') return m.snapshot;
    }
    return null;
  };
  return { manager, take, lastSnapshot };
}

function findValidCell(level: MultiplayerLevel) {
  const map = getMap(level, 'defense-2', deviceMapLayout());
  return map.bonusAreas[0];
}

describe('multiplayer arenas', () => {
  const allMultiplayerLevels: MultiplayerLevel[] = [...coopLevels, ...vsLevels];

  it.each(allMultiplayerLevels)('composes %s cleanly for portrait and landscape mobile layouts', (level) => {
    const layout = deviceMapLayout();
    const base = getMap(level);
    for (const route of routesFor(base)) {
      expect(route.at(-1)).toEqual([base.nest.x, base.nest.y + 21]);
    }
    const map = getMap(level, 'defense-2', layout);
    expect(map.width).toBe(888);
    expect(map.height).toBe(500);
    expect(map.bonusAreas.length).toBe(5);
    for (const area of map.bonusAreas) {
      expect(isValidTowerGridPosition(area, map)).toBe(true);
    }

    const state = createDefenseState(level, undefined, false, 'defense-2', layout);
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'choose', dragon: 'fire' });
    engine.dispatch({ type: 'place', point: findValidCell(level) });
    expect(engine.state.towers.filter(Boolean)).toHaveLength(1);
    engine.dispatch({ type: 'startWave' });
    expect(engine.state.phase).toBe('battle');
    engine.step(200);
    expect(engine.state.enemies.length).toBeGreaterThan(0);
  });
});

describe('MultiplayerRoomManager', () => {
  it('runs a Co-op match with independent wallets, ownership enforcement, and reconnect', () => {
    const { manager, take, lastSnapshot } = createHarness();
    manager.handleMessage('c1', { type: 'createRoom', mode: 'coop', level: 'coopTwinBastion', name: 'Alice' });
    const joined1 = take('c1').find((m) => m.type === 'joined');
    expect(joined1?.type).toBe('joined');
    if (joined1?.type !== 'joined') return;
    const code = joined1.lobby.code;
    const token1 = joined1.reconnectToken;

    manager.handleMessage('c2', { type: 'joinRoom', code, name: 'Bob' });
    const joined2 = take('c2').find((m) => m.type === 'joined');
    expect(joined2?.type).toBe('joined');
    expect(manager.getLobby(code)?.players).toHaveLength(2);

    manager.handleMessage('c1', { type: 'startMatch' });
    const s1 = lastSnapshot('c1');
    const s2 = lastSnapshot('c2');
    expect(s1?.mode).toBe('coop');
    expect(s1?.seat).toBe('p1');
    expect(s2?.seat).toBe('p2');
    expect(s1?.state.gold).toBe(120);
    expect(s2?.state.gold).toBe(120);

    const openCell = findValidCell('coopTwinBastion');
    manager.handleMessage('c1', { type: 'command', command: { type: 'place', dragon: 'fire', point: openCell } });
    const afterPlace1 = lastSnapshot('c1');
    const afterPlace2 = lastSnapshot('c2');
    expect(afterPlace1?.state.gold).toBeLessThan(120);
    expect(afterPlace2?.state.gold).toBe(120);

    const placedIndex = afterPlace1!.state.towers.findIndex(Boolean);
    expect(placedIndex).toBeGreaterThanOrEqual(0);
    expect(afterPlace1!.towerOwners![placedIndex]).toBe('p1');

    // Partner (c2) cannot sell c1's dragon
    manager.handleMessage('c2', { type: 'command', command: { type: 'sell', towerIndex: placedIndex } });
    const c2Messages = take('c2');
    expect(c2Messages.some((m) => m.type === 'event' && m.message?.includes('your own'))).toBe(true);
    expect(lastSnapshot('c1')?.state.towers[placedIndex]).not.toBeNull();

    // Ticking accrues independent mana cleanly for both players
    manager.handleMessage('c1', { type: 'command', command: { type: 'startWave' } });
    manager.tick(500);
    const tickSnap1 = lastSnapshot('c1');
    const tickSnap2 = lastSnapshot('c2');
    expect(tickSnap1?.state.phase).toBe('battle');
    expect(tickSnap1?.state.defense?.mana).toBeGreaterThan(0);
    expect(tickSnap2?.state.defense?.mana).toBeGreaterThan(0);

    // Reconnect restores c1's seat and sends snapshot
    manager.disconnect('c1');
    expect(lastSnapshot('c2')?.partnerConnected).toBe(false);
    manager.handleMessage('c1-new', { type: 'joinRoom', code, name: 'Alice', reconnectToken: token1 });
    const reconnected = take('c1-new');
    expect(reconnected.some((m) => m.type === 'joined' && m.seat === 'p1')).toBe(true);
    expect(reconnected.some((m) => m.type === 'snapshot')).toBe(true);
  });

  it('runs a Versus match with sendRaider, win condition on rival defeat, and rematch', () => {
    const { manager, take, lastSnapshot } = createHarness();
    manager.handleMessage('p1', { type: 'createRoom', mode: 'vs', level: 'vsMirrorGorge', name: 'Rex' });
    const joined = take('p1').find((m) => m.type === 'joined');
    if (joined?.type !== 'joined') throw new Error('Expected joined');
    const code = joined.lobby.code;

    manager.handleMessage('p2', { type: 'joinRoom', code, name: 'Vex' });
    manager.handleMessage('p1', { type: 'startMatch' });
    lastSnapshot('p1');
    lastSnapshot('p2');

    // Both start waves so battles are active
    manager.handleMessage('p1', { type: 'command', command: { type: 'startWave' } });
    manager.handleMessage('p2', { type: 'command', command: { type: 'startWave' } });
    manager.tick(150);
    const preSend1 = lastSnapshot('p1');
    const preSend2 = lastSnapshot('p2');
    const initialSummoned2 = preSend2!.state.enemiesSummoned;
    expect(preSend1?.opponent?.name).toBe('Vex');

    // p1 sends Imps (25 food, 3 imps) to p2
    manager.handleMessage('p1', { type: 'command', command: { type: 'sendRaider', raider: 'imp' } });
    const postSend1 = lastSnapshot('p1');
    const postSend2 = lastSnapshot('p2');
    expect(postSend1!.state.gold).toBe(preSend1!.state.gold - 25);
    expect(postSend2!.state.enemiesSummoned).toBe(initialSummoned2 + 3);

    // Let undefended nests run until one/both fall (accelerated ticks)
    let endSnap1 = postSend1;
    for (let i = 0; i < 1200 && endSnap1?.status === 'playing'; i++) {
      manager.tick(200);
      endSnap1 = lastSnapshot('p1') ?? endSnap1;
    }
    expect(endSnap1?.status).toBe('finished');
    expect(endSnap1?.winnerSeat).toBeTruthy();

    // Rematch resets both arenas back to playing wave 0
    manager.handleMessage('p1', { type: 'rematch' });
    const rematch1 = lastSnapshot('p1');
    const rematch2 = lastSnapshot('p2');
    expect(rematch1?.status).toBe('playing');
    expect(rematch2?.status).toBe('playing');
    expect(rematch1?.state.wave).toBe(0);
    expect(rematch2?.state.wave).toBe(0);
    expect(rematch1?.state.gold).toBe(120);
  });
});
