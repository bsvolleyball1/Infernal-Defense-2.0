import { newBattleProfile } from '../content/battle-profiles';
import { createDefenseState } from '../game/defense-state';
import { mountApplication } from '../ui/mount';
import { bindBattleControls } from '../ui/controls';
import { bindBattlefieldInput } from '../ui/battlefield-input';
import {
  renderBestiary,
  renderTowerary,
  renderTrophies,
  renderTrophiesMenuCount,
  renderContinue,
  renderJourney,
  renderOptions,
  renderSaveSlots,
  renderSoundToggle,
  showBattle,
  showConfirmDialog,
  showMenu,
} from '../ui/menus';
import { GameEngine } from '../game/engine';
import { bindTestWaveInputs, readTestWaveCounts, renderDefenseControls, renderPermanent } from '../ui/defense-controls';
import { initPresentation } from '../services/presentation';
import { deviceMapLayout } from '../ui/mobile-map-layout';
import type { GameCommand, GameEvent, SimulationEngine } from '../game/types';
import { SaveRepository } from '../services/storage';
import { AudioService } from '../services/audio';
import { initPwa } from '../services/pwa';
import type { PwaController } from '../services/pwa';
import { element, elements, setText } from '../ui/dom';
import { formatGold } from '../ui/currency-format';
import { renderMultiplayerBattleHud } from '../ui/multiplayer-view';
import { SvgRenderer, type Renderer } from '../ui/renderer';
import type { RenderBattleMeta } from '../ui/battle-view-model';
import { BestiaryStore } from './bestiary-store';
import { TrophyStore } from './trophy-store';
import type { TrophyDefinition } from '../content/trophies';
import { bindMenuControls } from './bindings';
import { copy } from './copy';
import { applyEngineEvents } from './engine-events';
import { JourneyController } from './journey-controller';
import { MultiplayerController } from './multiplayer-controller';
import { NavigationController } from './navigation';
import { shouldPersist } from './persist-policy';
import { startRuntime } from './runtime';
import { GameSession } from './session';
import { SettingsController } from './settings-controller';
import { reportWrite } from './write-report';

export function startApplication(): void {
  mountApplication();
  const engine: SimulationEngine = new GameEngine();
  const repository = new SaveRepository({
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  });
  const audio = new AudioService();
  const renderer: Renderer = new SvgRenderer();
  let pwa: PwaController = { onJourneySaved: () => {}, checkPendingUpdate: () => {} };
  let showResults = true;
  let saveFailure: string | null = null;
  let toastTimer = 0;

  function showMessage(text: string): void {
    // Background PWA notices must not hide an unresolved journey-save failure.
    const toast = element('#toast');
    setText('#toastText', saveFailure ?? text);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3500);
  }

  const reportResult = (result: Parameters<typeof reportWrite>[0]) => reportWrite(result, showMessage);
  let multiplayer: MultiplayerController | null = null;
  const renderBattle = (meta?: RenderBattleMeta) => {
    const resolvedMeta = meta ?? (multiplayer?.inMatch ? multiplayer.currentMeta() : undefined);
    renderer.render(engine.state, showResults, resolvedMeta);
    renderDefenseControls(engine.state);
    if (!multiplayer?.inMatch) renderMultiplayerBattleHud(null);
  };
  const settings = new SettingsController(
    repository.readSettings(),
    repository,
    audio,
    { renderSoundToggle, renderOptions },
    reportResult,
  );
  const bestiary = new BestiaryStore(repository, reportResult);
  const trophies = new TrophyStore();
  const session: GameSession = new GameSession({
    readState: () => engine.state,
    snapshot: () => engine.snapshot(),
    restore: (state) => engine.restore(state),
    pause: () => {
      engine.dispatch({ type: 'pause' });
    },
    saveSlot: (index, state, progress) => repository.saveSlot(index, state, progress),
    onSaved: () => pwa.onJourneySaved(),
    onReported: (index) => showMessage(copy.journeySaved(index)),
    onWriteSuccess: () => {
      saveFailure = null;
      setText('#saveNotice', '');
    },
    onWriteFailure: (result) => {
      saveFailure = result.message;
      if (result.code === 'conflict' && navigation.battleVisible) renderBattle();
      showMessage(result.message);
      setText('#saveNotice', result.message);
    },
  });

  function creditBankedGold(amount: number): void {
    if (amount <= 0) return;
    const next = engine.snapshot();
    next.bankedGold += amount;
    engine.restore(next);
  }

  function rewardUnlockedTrophies(unlocked: TrophyDefinition[]): boolean {
    if (!unlocked.length || session.slot === null) return false;
    const totalGold = unlocked.reduce((sum, entry) => sum + entry.rewardGold, 0);
    creditBankedGold(totalGold);
    renderTrophiesMenuCount(trophies.unlocked.length);
    const label =
      unlocked.length === 1
        ? `Trophy unlocked: ${unlocked[0].name} (+${formatGold(totalGold)} gold)`
        : `${unlocked.length} trophies unlocked: ${unlocked.map((entry) => entry.name).join(', ')} (+${formatGold(totalGold)} gold)`;
    showMessage(label);
    return true;
  }

  function syncTrophiesToJourney(): void {
    session.journey = { ...session.journey, trophies: trophies.snapshot() };
  }

  function persistEvents(command: GameCommand | null, events: GameEvent[]): void {
    let trophyNeedsSave = false;
    const requested = applyEngineEvents(events, {
      bestiary,
      notify: showMessage,
      playSound: (dragon, form, attack) => audio.play(dragon, form, attack),
      playSpellSound: (spell) => audio.playSpell(spell),
      playMonsterDeath: (monster) => audio.playMonsterDeath(monster),
      onTrophyStat: (stat, value) => {
        if (session.slot === null) return;
        const result = trophies.recordStat(stat, value);
        if (result.dirty) {
          syncTrophiesToJourney();
          trophyNeedsSave = true;
        }
        if (rewardUnlockedTrophies(result.unlocked)) trophyNeedsSave = true;
      },
      onResult: () => {
        showResults = true;
      },
    });
    if (session.slot !== null) {
      const unlocked = trophies.checkState(engine.state, session.journey);
      if (unlocked.length) {
        syncTrophiesToJourney();
        rewardUnlockedTrophies(unlocked);
        trophyNeedsSave = true;
      }
    }
    if (shouldPersist(command, requested || trophyNeedsSave)) session.save();
  }

  function dispatchGameCommand(command: GameCommand): void {
    if (presentation?.blocked) return;
    if (multiplayer?.inMatch) {
      multiplayer.dispatchBattleCommand(command);
      return;
    }
    void audio.unlock();
    persistEvents(command, engine.dispatch(command));
    renderBattle();
    pwa.checkPendingUpdate();
  }

  const navigation: NavigationController = new NavigationController({
    mapLayout: deviceMapLayout,
    session,
    engine,
    renderBattle,
    persistEvents,
    notify: showMessage,
    confirm: showConfirmDialog,
    unlockAudio: () => {
      void audio.unlock();
    },
    setSaveIntro: (text) => setText('#saveIntro', text),
    onBattleShown: () => {
      showResults = true;
    },
    onBattleStarted: (state) => {
      trophies.beginBattle(state);
    },
    views: {
      showMenu,
      showBattle,
      renderHome: () => renderContinue((index) => repository.readSlot(index)),
      renderLevels: renderJourney,
      renderSaves: () => renderSaveSlots((index) => repository.readSlot(index)),
      renderBestiary: () => renderBestiary(bestiary.list),
      renderTowerary,
      renderTrophies: () => renderTrophies(trophies.snapshot()),
      renderOptions: () => renderOptions(settings.settings),
      renderUpgrades: (state) => {
        setText('#bankedGold', `${formatGold(state.bankedGold)} gold`);
        renderPermanent(
          state.defense && !session.journey.activeBattle
            ? createDefenseState(state.activeLevel, state, false, newBattleProfile)
            : state,
        );
      },
      renderMultiplayer: () => multiplayer?.renderMenu(),
    },
  });

  const presentation = initPresentation();
  const journeys = new JourneyController({
    mapLayout: deviceMapLayout,
    session,
    engine,
    repository,
    bestiary,
    navigation,
    notify: showMessage,
    confirm: showConfirmDialog,
    previewEngine: (state) => new GameEngine(state),
    onPermanentPurchased: () => {
      renderPermanent(engine.state);
      setText('#bankedGold', `${formatGold(engine.state.bankedGold)} gold`);
    },
    onTestModeStarted: () => {
      elements<HTMLInputElement>('[data-test-count]').forEach((input) => {
        input.value = input.dataset.testCount === 'imp' ? '3' : '0';
      });
    },
    onSlotOpened: () => {
      trophies.load(session.journey.trophies);
      const unlocked = trophies.checkState(engine.state, session.journey);
      if (unlocked.length) {
        syncTrophiesToJourney();
        rewardUnlockedTrophies(unlocked);
        session.save();
      }
    },
    onSlotClosed: () => {
      trophies.load(undefined);
    },
    onBattleStarted: (state) => {
      trophies.beginBattle(state);
    },
  });
  multiplayer = new MultiplayerController({
    engine,
    isMultiplayerMenuActive: () => !navigation.battleVisible && navigation.currentPage === 'multiplayer',
    isBattleVisible: () => navigation.battleVisible,
    showMultiplayerMenu: () => navigation.navigate('multiplayer'),
    showBattleScreen: () => navigation.showBattleScreen(),
    renderBattle,
    notify: showMessage,
    unlockAudio: () => {
      void audio.unlock();
    },
    playSound: (dragon, form, attack) => audio.play(dragon, form, attack),
    playSpellSound: (spell) => audio.playSpell(spell),
    playMonsterDeath: (monster) => audio.playMonsterDeath(monster),
  });

  bindTestWaveInputs(dispatchGameCommand);
  bindBattlefieldInput({
    dispatch: dispatchGameCommand,
    readState: () => engine.state,
    view: {
      previewPlacement: (point) => renderer.renderPlacement(point, engine.state),
      dismissTowerActions: () => renderer.dismissTowerActions(),
      reopenTowerActions: () => renderer.reopenTowerActions(),
      afterTowerAction: () => renderer.afterTowerAction(),
    },
  });
  bindBattleControls({
    afterChoicesChange: renderBattle,
    canEvolve: () => multiplayer?.canEditSelected() ?? true,
    dispatch: dispatchGameCommand,
    readState: () => engine.state,
    isVisible: () => navigation.battleVisible && !presentation?.blocked,
    resume: () => {
      void audio.resume();
      dispatchGameCommand({ type: 'resume' });
      if (engine.state.defense?.mode === 'sandbox')
        dispatchGameCommand({ type: 'testWave', counts: readTestWaveCounts() });
    },
    returnHome: () => {
      if (multiplayer?.inMatch) multiplayer.exitToMenu();
      else navigation.returnHome();
    },
    save: () => {
      session.save(true);
    },
  });
  bindMenuControls({
    navigation,
    journeys,
    multiplayer,
    settings,
    unlockAudio: () => {
      void audio.unlock();
    },
    setSaveIntro: (text) => setText('#saveIntro', text),
    continueFromResults: () => {
      if (multiplayer?.inMatch) {
        showResults = false;
        multiplayer.leaveRoom();
        return;
      }
      if (!session.save()) return;
      showResults = false;
      navigation.navigate('upgrades');
    },
  });
  startRuntime({
    engine,
    isVisible: () =>
      !multiplayer?.inMatch &&
      navigation.battleVisible &&
      !presentation?.blocked &&
      !element('#gameScreen').hasAttribute('data-pause-open'),
    onEvents: (events) => persistEvents(null, events),
    onRender: () => {
      renderBattle();
      pwa.checkPendingUpdate();
    },
    onSave: () => {
      session.save();
    },
    onBackground: () => {
      void audio.suspend();
    },
  });
  pwa = initPwa({
    onMessage: showMessage,
    canAutoUpdate: () =>
      !document.hidden &&
      !multiplayer?.inMatch &&
      !(
        navigation.battleVisible &&
        (engine.state.phase === 'battle' || engine.state.defense?.countdown != null) &&
        !engine.state.paused
      ),
    beforeUpdate: () => {
      if (multiplayer?.inMatch) return false;
      engine.dispatch({ type: 'pause' });
      if (navigation.battleVisible) renderBattle();
      return session.save();
    },
  });
  settings.init();
  renderBattle();
  navigation.navigate(multiplayer.initialRoomCode ? 'multiplayer' : 'home');
}
