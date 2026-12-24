import { entityPosition } from '../game/geometry';
import type { GameState, Point } from '../game/types';

/**
 * Resolves display coordinates along each monster's exact path position so normal
 * monsters pass cleanly through each other without bunching sideways.
 */
export function visualEnemyPositions(state: GameState): Map<number, Point> {
  const positions = new Map<number, Point>();
  for (const enemy of state.enemies) {
    const [x, y] = entityPosition(state, enemy);
    positions.set(enemy.id, { x, y });
  }
  return positions;
}
