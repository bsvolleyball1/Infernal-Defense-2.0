import { element, setText } from './dom';
import type { BattleViewModel, RenderBattleMeta } from './battle-view-model';

/** Binds the result dialog. It does not read simulation rules. */
export class ResultsView {
  render(view: BattleViewModel, meta?: RenderBattleMeta): void {
    element('#gameOver').classList.toggle('show', view.showResults);
    element<HTMLElement>('#resultWaveRow').hidden = !view.resultWave;
    element<HTMLElement>('#resultRematch').hidden = !meta?.resultOverride?.showRematch;
    setText('#resultContinue', meta?.resultOverride?.continueLabel ?? 'Continue to upgrades');
    if (view.ended) {
      setText('#resultKicker', view.resultKicker);
      setText('#resultTitle', view.resultTitle);
      setText('#resultEnemies', view.resultEnemies);
      setText('#resultEggs', view.resultEggs);
      setText('#resultWave', view.resultWave);
      setText('#resultGold', view.resultGold);
    }
    setText('#bankedGold', view.bankedGold);
  }
}
