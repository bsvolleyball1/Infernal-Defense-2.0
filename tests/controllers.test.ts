import { describe, expect, it } from 'vitest';
import { BestiaryStore } from '../src/app/bestiary-store';
import { JourneyController } from '../src/app/journey-controller';
import { SettingsController } from '../src/app/settings-controller';
import { reportWrite } from '../src/app/write-report';
import { createDefenseState } from '../src/game/defense-state';
import { createJourney } from '../src/game/journey';
import type { Settings, SlotResult, WriteResult } from '../src/services/storage';

const failure: WriteResult = { ok: false, code: 'failure', message: 'nope' };

describe('reportWrite', () => {
  it('reports only failed writes', () => {
    const shown: string[] = [];
    expect(reportWrite({ ok: true }, (m) => shown.push(m))).toBe(true);
    expect(reportWrite(failure, (m) => shown.push(m))).toBe(false);
    expect(shown).toEqual(['nope']);
  });
});

describe('BestiaryStore', () => {
  it('merges discoveries without duplicates and persists once per record', () => {
    const writes: string[][] = [];
    const store = new BestiaryStore(
      {
        readBestiary: () => ['imp'],
        writeBestiary: (value) => {
          writes.push(value);
          return { ok: true };
        },
      },
      () => {},
    );
    store.record('imp', 'troll');
    expect(store.list).toEqual(['imp', 'troll']);
    expect(writes).toEqual([['imp', 'troll']]);
  });
});

describe('SettingsController', () => {
  function build() {
    const log: string[] = [];
    let written: Settings | null = null;
    const controller = new SettingsController(
      { music: 50, sound: 50, quiet: false },
      {
        writeSettings: (value) => {
          written = value;
          return { ok: true };
        },
      },
      { setSettings: () => log.push('audio'), unlock: () => log.push('unlock') },
      { renderSoundToggle: () => log.push('toggle'), renderOptions: () => log.push('options') },
      () => log.push('report'),
    );
    return { controller, log, written: () => written };
  }

  it('toggles quiet, applies it to audio, shows it and persists it', () => {
    const { controller, log, written } = build();
    controller.toggleQuiet();
    expect(controller.settings.quiet).toBe(true);
    expect(written()?.quiet).toBe(true);
    expect(log).toEqual(['audio', 'unlock', 'report', 'toggle']);
  });

  it('updates a single volume field', () => {
    const { controller } = build();
    controller.setVolume('music', 20);
    expect(controller.settings).toEqual({ music: 20, sound: 50, quiet: false });
  });
});

describe('JourneyController', () => {
  function build(slotResult: SlotResult) {
    const commits: number[] = [];
    const navigated: string[] = [];
    let pendingConfirm: (() => void) | null = null;
    let confirmCalls = 0;
    const controller = new JourneyController({
      session: {
        slot: null,
        journey: createJourney(),
        save: () => true,
        commit: (index: number) => {
          commits.push(index);
          return true;
        },
      } as never,
      engine: {} as never,
      repository: { readSlot: () => slotResult },
      bestiary: { record: () => {} } as never,
      navigation: { navigate: (page: string) => navigated.push(page) } as never,
      notify: () => {},
      confirm: (_text, onConfirm) => {
        confirmCalls++;
        pendingConfirm = onConfirm;
      },
      previewEngine: () => {
        throw new Error('unused');
      },
      onPermanentPurchased: () => {},
      onTestModeStarted: () => {},
    });
    return {
      controller,
      commits,
      navigated,
      confirmCalls: () => confirmCalls,
      accept: () => {
        const fn = pendingConfirm;
        pendingConfirm = null;
        fn?.();
      },
      cancel: () => {
        pendingConfirm = null;
      },
    };
  }

  it('starts immediately on an empty slot without asking to confirm', () => {
    const { controller, commits, navigated, confirmCalls } = build({ status: 'empty' });
    controller.create(0);
    expect(confirmCalls()).toBe(0);
    expect(commits).toEqual([0]);
    expect(navigated).toEqual(['levels']);
  });

  it('asks for in-app confirmation before replacing an existing save slot', () => {
    const existing: SlotResult = {
      status: 'valid',
      migrated: false,
      data: { version: 2, savedAt: 1, state: createDefenseState('level1'), journey: createJourney() },
    };
    const { controller, commits, navigated, confirmCalls, cancel, accept } = build(existing);
    controller.create(1);
    expect(confirmCalls()).toBe(1);
    expect(commits).toEqual([]);

    cancel();
    expect(commits).toEqual([]);
    expect(navigated).toEqual([]);

    controller.create(1);
    expect(confirmCalls()).toBe(2);
    accept();
    expect(commits).toEqual([1]);
    expect(navigated).toEqual(['levels']);
  });
});
