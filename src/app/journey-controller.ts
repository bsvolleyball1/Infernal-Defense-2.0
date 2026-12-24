import { newBattleProfile } from '../content/battle-profiles';
import { formUpgradeCost, formUpgrades, type FormUpgradeId } from '../content/upgrades';
import { createDefenseState, highestUpgradeTree } from '../game/defense-state';
import { createJourney, importJourney } from '../game/journey';
import type { GameCommand, GameState, SimulationEngine, MobileMapLayout } from '../game/types';
import type { RecoverResult, SlotResult } from '../services/storage';
import type { BestiaryStore } from './bestiary-store';
import { copy } from './copy';
import type { NavigationController } from './navigation';
import type { GameSession } from './session';

export interface JourneyRepository {
  readSlot(index: number, adopt?: boolean): SlotResult;
  recoverSlot?(index: number, mapLayout?: MobileMapLayout): RecoverResult;
}

export interface JourneyHooks {
  mapLayout?: () => MobileMapLayout;
  session: GameSession;
  engine: SimulationEngine;
  repository: JourneyRepository;
  bestiary: BestiaryStore;
  navigation: NavigationController;
  notify(text: string): void;
  confirm(text: string, onConfirm: () => void, options?: { title?: string; confirmLabel?: string }): void;
  /** Builds a throwaway engine used to price a permanent upgrade before committing it. */
  previewEngine(state: GameState): SimulationEngine;
  onPermanentPurchased(): void;
  onTestModeStarted(): void;
  onSlotOpened?(): void;
  onSlotClosed?(): void;
  onBattleStarted?(state: GameState): void;
}

/** Owns the journey lifecycle: creating, loading, leaving and upgrading a player save. */
export class JourneyController {
  constructor(private readonly hooks: JourneyHooks) {}

  private startFresh(index: number): void {
    const { session, repository } = this.hooks;
    repository.readSlot(index, true);
    if (
      session.commit(
        index,
        createDefenseState('level1', undefined, false, newBattleProfile, this.hooks.mapLayout?.()),
        createJourney(),
      )
    ) {
      this.hooks.onSlotOpened?.();
      this.hooks.navigation.navigate('levels');
    }
  }

  create(index: number): void {
    const { session, repository } = this.hooks;
    if (session.slot !== null && session.slot !== index && !session.save()) return;
    const existing = repository.readSlot(index);
    if (existing.status === 'error') {
      this.hooks.notify(existing.message);
      return;
    }
    if (existing.status === 'valid') {
      this.hooks.confirm(copy.confirmNewJourney(index), () => this.startFresh(index), {
        title: 'New journey',
        confirmLabel: 'New journey',
      });
      return;
    }
    this.startFresh(index);
  }

  load(index: number): void {
    const { session, engine, repository, bestiary, navigation } = this.hooks;
    if (session.slot !== null && session.slot !== index && !session.save()) return;
    const read = repository.readSlot(index, true);
    if (read.status !== 'valid') {
      if (read.status === 'error') this.hooks.notify(read.message);
      return;
    }
    session.slot = index;
    engine.restore(read.data.state);
    session.journey = read.data.journey ?? importJourney(engine.state);
    if (session.journey.activeBattle) engine.dispatch({ type: 'pause' });
    bestiary.record(...engine.state.knownMonsters);
    this.hooks.notify(copy.slotLoaded(index, engine.state.paused));
    this.hooks.onSlotOpened?.();
    if (session.journey.activeBattle) this.hooks.onBattleStarted?.(engine.state);
    navigation.navigate('levels');
    if (read.migrated || !read.data.journey) session.save();
  }

  recover(index: number): void {
    const { session, engine, repository, bestiary, navigation } = this.hooks;
    if (!repository.recoverSlot) return;
    if (session.slot !== null && session.slot !== index && !session.save()) return;
    this.hooks.confirm(
      'This battle was saved on an older map layout. Reset the active battle to keep all cleared levels, banked gold, permanent upgrades, and bestiary entries?',
      () => {
        const result = repository.recoverSlot!(index, this.hooks.mapLayout?.());
        if (!result.ok) {
          this.hooks.notify(result.message);
          return;
        }
        session.slot = index;
        engine.restore(result.data.state);
        session.journey = result.data.journey ?? importJourney(engine.state);
        bestiary.record(...engine.state.knownMonsters);
        this.hooks.onSlotOpened?.();
        navigation.navigate('levels');
        this.hooks.notify('Progress recovered. Choose a level to continue.');
      },
      { title: 'Reset active battle', confirmLabel: 'Keep progress & reset' },
    );
  }

  continueLatest(): void {
    const slot = this.hooks.navigation.continueSlot;
    if (slot !== null) this.load(slot);
  }

  /** Close the open slot after saving it. */
  exit(): void {
    if (!this.hooks.session.save()) return;
    this.hooks.session.slot = null;
    this.hooks.onSlotClosed?.();
    this.hooks.navigation.navigate('home');
  }

  openUpgrades(): void {
    if (this.hooks.session.save()) this.hooks.navigation.navigate('upgrades');
  }

  buyPermanent(command: GameCommand): void {
    const { session, engine } = this.hooks;
    if (session.slot === null || session.journey.activeBattle) return;
    const current = engine.snapshot();
    const preview =
      current.defense?.ruleset === 'defense-1'
        ? createDefenseState(current.activeLevel, current, false, newBattleProfile)
        : current;
    const candidate = this.hooks.previewEngine(preview);
    if (!candidate.dispatch(command).length) return;
    const state =
      candidate.state.phase === 'ready'
        ? createDefenseState(candidate.state.activeLevel, candidate.state)
        : candidate.snapshot();
    if (!session.commit(session.slot, state, session.journey)) return;
    this.hooks.onPermanentPurchased();
    this.hooks.notify(copy.permanentPurchased);
  }

  buyFormUpgrade(form: FormUpgradeId): void {
    const { session, engine } = this.hooks;
    if (session.slot === null || session.journey.activeBattle) return;
    const d = engine.state.defense;
    const entry = formUpgrades.find((item) => item.form === form);
    if (!d || !entry || d.formUpgrades?.includes(form) || engine.state.bankedGold < formUpgradeCost) return;
    const colorNames = { fire: 'Red', ice: 'Blue', poison: 'Yellow' } as const;
    const highest = highestUpgradeTree(engine.state);
    const message =
      highest.total > 0
        ? `Unlock ${entry.name} (${entry.effect}) for 5,000 gold? This will reset all ${colorNames[highest.dragon]} upgrades (${highest.total} ${highest.total === 1 ? 'rank' : 'ranks'}).`
        : `Unlock ${entry.name} (${entry.effect}) for 5,000 gold?`;
    this.hooks.confirm(
      message,
      () => {
        if (session.slot === null || session.journey.activeBattle) return;
        const current = engine.snapshot();
        const preview =
          current.defense?.ruleset === 'defense-1'
            ? createDefenseState(current.activeLevel, current, false, newBattleProfile)
            : current;
        const candidate = this.hooks.previewEngine(preview);
        const events = candidate.dispatch({ type: 'buyFormUpgrade', form });
        if (!events.length) return;
        const state =
          candidate.state.phase === 'ready'
            ? createDefenseState(candidate.state.activeLevel, candidate.state)
            : candidate.snapshot();
        if (!session.commit(session.slot, state, session.journey)) return;
        this.hooks.onPermanentPurchased();
        const note = events.find((event) => event.type === 'message');
        this.hooks.notify(note?.text ?? `${entry.name} mastery unlocked`);
      },
      { title: 'Unlock mastery upgrade', confirmLabel: 'Unlock & reset' },
    );
  }

  startTestMode(): void {
    const { session, engine } = this.hooks;
    engine.dispatch({ type: 'pause' });
    if (!session.save()) return;
    session.slot = null;
    session.journey = createJourney();
    this.hooks.onSlotClosed?.();
    engine.restore(createDefenseState('tutorial', undefined, true, newBattleProfile, this.hooks.mapLayout?.()));
    this.hooks.onTestModeStarted();
    this.hooks.navigation.showBattleScreen();
  }

  resumeBattle(): void {
    if (this.hooks.session.slot !== null) this.hooks.navigation.showBattleScreen();
  }
}
