import { syncEvolutionChoices } from './evolution-controls';
import { getMap } from '../content/catalog';
import type { GameState, Point, Projectile } from '../game/types';
import { battlefieldArtwork, battlefieldScenery } from './battlefield';
import { BattlefieldViewport } from './battlefield-viewport';
import {
  presentBattle,
  presentEggs,
  presentEnemies,
  presentPlacedTowers,
  presentSelectionRange,
  type EggSprite,
  type EnemySprite,
  type PlacedTowerView,
  type RenderBattleMeta,
} from './battle-view-model';
import { DefenseEffects } from './defense-effects';
import { dragonPortrait } from './dragon-art';
import { element } from './dom';
import { createEggSprite, updateEggSprite } from './egg-view';
import { EnemyDeathLayer } from './enemy-death-view';
import { createEnemySprite, enemySpriteStale, updateEnemySprite } from './enemy-view';
import { HudView } from './hud-view';
import { KeyedLayer } from './keyed-layer';
import { PlacementView } from './placement-view';
import { createProjectileSprite, ProjectileBurstLayer, updateProjectileSprite } from './projectile-view';
import { ResultsView } from './results-view';
import { SummonView } from './summon-view';
import { attr, node, setPortrait } from './svg';
import { TowerActionsPopover } from './tower-actions';
import { TowerUpgradeLayer } from './tower-upgrade-view';

export interface Renderer {
  render(state: GameState, showResults: boolean, meta?: RenderBattleMeta): void;
  renderPlacement(point: Point | null, state: GameState): void;
  /** Closes the selected dragon's popover and range until it is chosen again. */
  dismissTowerActions(): void;
  reopenTowerActions(): void;
  /** Closes the popover after an upgrade or sale and returns focus to the dragon. */
  afterTowerAction(): void;
}

const chargeOrbitRadius = 23;
const towerMarkup =
  '<circle class="tower-aura" r="19" fill="#18221d" stroke="#f0d58b" stroke-width="2"/><image class="tower-icon" x="-17" y="-17" width="34" height="34" preserveAspectRatio="xMidYMid meet"/><g class="tower-charge-indicator" visibility="hidden" aria-hidden="true" pointer-events="none"><circle class="tower-charge-ring" r="23" fill="none"/><g class="tower-charge-orbit"><g class="tower-charge-orb" data-slot="0" visibility="hidden"><circle class="tower-charge-orb-glow" r="5.5"/><circle class="tower-charge-orb-core" r="3"/></g><g class="tower-charge-orb" data-slot="1" visibility="hidden"><circle class="tower-charge-orb-glow" r="5.5"/><circle class="tower-charge-orb-core" r="3"/></g><g class="tower-charge-orb" data-slot="2" visibility="hidden"><circle class="tower-charge-orb-glow" r="5.5"/><circle class="tower-charge-orb-core" r="3"/></g></g><circle class="tower-charge-badge" cx="16" cy="-17" r="8"/><text class="tower-charge-count" x="16" y="-14">0</text></g><circle class="tower-hit" r="24" fill="transparent" pointer-events="all"/>';

/** Draws the battlefield from simulation state. Input handling lives in BattlefieldInput. */
export class SvgRenderer implements Renderer {
  private readonly viewport = new BattlefieldViewport();
  private readonly placement = new PlacementView();
  private readonly summon = new SummonView();
  private readonly range = node('circle');
  private activeLevel: string | null = null;
  private state: GameState | null = null;
  private readonly popover = new TowerActionsPopover();
  private readonly defenseEffects = new DefenseEffects();
  private readonly bursts = new ProjectileBurstLayer();
  private readonly enemyDeaths = new EnemyDeathLayer();
  private readonly towerUpgrades = new TowerUpgradeLayer();
  private readonly prevShotPositions = new Map<number, Point>();
  private readonly hud = new HudView();
  private readonly results = new ResultsView();
  private readonly towers = new KeyedLayer<PlacedTowerView, SVGGElement>({
    key: (item) => item.index,
    create: (item) => this.createTower(item.index),
    update: (group, item) => this.updateTower(group, item),
  });
  private readonly enemies = new KeyedLayer<EnemySprite>({
    key: (enemy) => enemy.id,
    create: createEnemySprite,
    update: updateEnemySprite,
    stale: enemySpriteStale,
    ordered: true,
  });
  private readonly shots = new KeyedLayer<Projectile>({
    key: (shot) => shot.id,
    create: (shot) => createProjectileSprite(shot),
    update: (sprite, shot) => {
      updateProjectileSprite(sprite, shot, this.prevShotPositions.get(shot.id), this.current().simulationTime);
      this.prevShotPositions.set(shot.id, { x: shot.x, y: shot.y });
    },
  });
  private readonly eggs = new KeyedLayer<EggSprite>({
    key: (egg) => egg.id,
    create: () => createEggSprite(),
    update: updateEggSprite,
  });

  constructor() {
    attr(this.range, 'fill', 'none');
    attr(this.range, 'stroke-dasharray', '4 5');
    attr(this.range, 'opacity', '.4');
    element('#effects').append(this.range);
  }

  render(state: GameState, showResults: boolean, meta?: RenderBattleMeta): void {
    this.state = state;
    const view = presentBattle(state, showResults, meta);
    this.ensureBattlefield(state);
    this.popover.sync(state);
    this.hud.render(view);
    const towerViews = presentPlacedTowers(state, meta?.towerOwners);
    this.towers.sync(towerViews, element('#towers'));
    this.placement.render(state);
    this.summon.render(state);
    const enemyViews = presentEnemies(state);
    this.enemies.sync(enemyViews, element('#enemies'));
    const effects = element('#effects');
    const floaters = element('#floaters');
    this.shots.sync(state.projectiles, effects);
    this.pruneShotPositions(state.projectiles);
    this.bursts.sync(state, effects);
    this.towerUpgrades.sync(towerViews, floaters);
    this.enemyDeaths.sync(state, enemyViews, floaters);
    this.eggs.sync(presentEggs(state), element('#eggObjects'));
    this.renderSelectionRange(state);
    this.results.render(view, meta);
    this.defenseEffects.render(state);
    this.popover.position();
    const canEditSelected = !(state.selected !== null && meta?.towerOwners?.[state.selected] === 'partner');
    syncEvolutionChoices(state, this.popover.isOpenFor(state.selected), canEditSelected);
    this.popover.position();
  }

  renderPlacement(point: Point | null, state: GameState): void {
    this.placement.setPoint(point);
    this.placement.render(state);
  }

  dismissTowerActions(): void {
    this.popover.dismiss();
    this.range.setAttribute('visibility', 'hidden');
  }

  reopenTowerActions(): void {
    this.popover.reopen();
  }

  afterTowerAction(): void {
    this.popover.dismissAfterAction();
  }

  /** Redraws terrain only when the level changes; entity nodes are rebuilt with it. */
  private ensureBattlefield(state: GameState): void {
    const mapKey = `${state.activeLevel}:${state.defense?.ruleset ?? 'legacy'}:${JSON.stringify(state.defense?.mobileLayout)}`;
    if (this.activeLevel === mapKey) return;
    this.activeLevel = mapKey;
    const geometry = getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout);
    const map = element<SVGSVGElement>('#map');
    map.innerHTML = battlefieldArtwork(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout);
    map.setAttribute(
      'aria-label',
      `${geometry.name}. ${geometry.description} ${state.defense?.ruleset === 'defense-2' ? 'Choose an empty, open grid cell.' : 'Dragons can be placed on clear ground away from the road.'}`,
    );
    element('#battleScenery').innerHTML = battlefieldScenery(geometry);
    this.viewport.setMap(geometry);
    for (const layer of [this.enemies, this.eggs, this.shots, this.towers]) layer.clear();
    this.prevShotPositions.clear();
    this.bursts.clear();
    this.enemyDeaths.clear();
    this.towerUpgrades.clear();
    element('#effects').append(this.range);
  }

  private createTower(index: number): SVGGElement {
    const group = node<SVGGElement>('g', towerMarkup);
    group.classList.add('tower-marker');
    group.setAttribute('role', 'button');
    group.dataset.id = String(index);
    return group;
  }

  private updateTower(group: SVGGElement, tower: PlacedTowerView): void {
    attr(group, 'transform', `translate(${tower.x} ${tower.y})`);
    attr(group, 'aria-label', tower.label);
    attr(group, 'aria-disabled', String(tower.inactive));
    attr(group, 'tabindex', tower.inactive ? -1 : 0);
    if (tower.owner) group.dataset.owner = tower.owner;
    else delete group.dataset.owner;
    attr(group.querySelector('.tower-aura')!, 'fill', tower.color);
    setPortrait(
      group.querySelector('.tower-icon')!,
      dragonPortrait(tower.type, tower.level, tower.evolved, tower.form),
    );
    const indicator = group.querySelector<SVGGElement>('.tower-charge-indicator')!;
    const chargeCount = tower.chargeCount;
    const chargeCapacity = tower.chargeCapacity;
    const hasCharges = chargeCount !== undefined && chargeCapacity !== undefined;
    indicator.setAttribute('visibility', hasCharges ? 'visible' : 'hidden');
    const orbs = indicator.querySelectorAll<SVGGElement>('.tower-charge-orb');
    if (hasCharges) {
      indicator.querySelector('.tower-charge-count')!.textContent = String(chargeCount);
      indicator.classList.toggle('has-charges', chargeCount > 0);
      indicator.classList.toggle('at-capacity', chargeCount >= chargeCapacity);
      orbs.forEach((orb, slot) => {
        if (slot >= chargeCapacity) {
          orb.setAttribute('visibility', 'hidden');
          orb.classList.remove('is-charged', 'is-empty');
          return;
        }
        const angle = -Math.PI / 2 + (slot * Math.PI * 2) / chargeCapacity;
        const ox = Math.cos(angle) * chargeOrbitRadius;
        const oy = Math.sin(angle) * chargeOrbitRadius;
        orb.setAttribute('visibility', 'visible');
        attr(orb, 'transform', `translate(${ox.toFixed(2)} ${oy.toFixed(2)})`);
        orb.classList.toggle('is-charged', slot < chargeCount);
        orb.classList.toggle('is-empty', slot >= chargeCount);
      });
    } else {
      indicator.querySelector('.tower-charge-count')!.textContent = '0';
      indicator.classList.remove('has-charges', 'at-capacity');
      orbs.forEach((orb) => {
        orb.setAttribute('visibility', 'hidden');
        orb.classList.remove('is-charged', 'is-empty');
      });
    }
    const state = this.current();
    group.style.filter =
      tower.index === state.selected && !this.popover.isDismissed(tower.index) ? 'drop-shadow(0 0 7px #ffdd82)' : '';
  }

  private pruneShotPositions(projectiles: readonly Projectile[]): void {
    const active = new Set(projectiles.map((shot) => shot.id));
    for (const id of this.prevShotPositions.keys()) if (!active.has(id)) this.prevShotPositions.delete(id);
  }

  private renderSelectionRange(state: GameState): void {
    const range = presentSelectionRange(state);
    const shown = range !== null && state.selected !== null && !this.popover.isDismissed(state.selected);
    attr(this.range, 'visibility', shown ? 'visible' : 'hidden');
    if (!range) return;
    attr(this.range, 'cx', range.x);
    attr(this.range, 'cy', range.y);
    attr(this.range, 'r', range.radius);
    attr(this.range, 'stroke', range.color);
  }

  /** The state of the render in progress; layers only update during render. */
  private current(): GameState {
    if (!this.state) throw new Error('Renderer used before its first render.');
    return this.state;
  }
}
