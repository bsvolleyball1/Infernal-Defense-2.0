import { trophies, trophyGoldReward } from '../content/trophies';
import type { TrophyProgress } from '../game/journey';
import { formatGold } from './currency-format';
import { element, setText } from './dom';

export function renderTrophiesMenuCount(unlockedCount: number): void {
  const host = document.querySelector('#trophiesMenuCount');
  if (host) host.textContent = `${unlockedCount} / ${trophies.length}`;
}

export function renderTrophies(snapshot: TrophyProgress): void {
  const unlocked = new Set(snapshot.unlocked);
  renderTrophiesMenuCount(unlocked.size);
  const host = element('#trophiesContent');
  host.replaceChildren();

  const totalEarned = unlocked.size * trophyGoldReward;
  const maxReward = trophies.length * trophyGoldReward;

  const summary = document.createElement('div');
  summary.className = 'trophies-summary';
  const progress = document.createElement('span');
  progress.textContent = `${unlocked.size} / ${trophies.length} unlocked`;
  const gold = document.createElement('strong');
  gold.textContent = `${formatGold(totalEarned)} / ${formatGold(maxReward)} bonus gold`;
  summary.append(progress, gold);
  host.append(summary);

  const grid = document.createElement('div');
  grid.className = 'trophies-grid';
  grid.setAttribute('role', 'list');

  for (const trophy of trophies) {
    const isUnlocked = unlocked.has(trophy.id);
    const card = document.createElement('article');
    card.className = isUnlocked ? 'trophy-card trophy-unlocked' : 'trophy-card trophy-locked';
    card.setAttribute('role', 'listitem');

    const icon = document.createElement('span');
    icon.className = 'trophy-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = isUnlocked ? trophy.icon : '?';

    const body = document.createElement('div');
    body.className = 'trophy-body';

    const title = document.createElement('strong');
    title.textContent = isUnlocked ? trophy.name : 'Hidden objective';

    const desc = document.createElement('small');
    desc.textContent = isUnlocked
      ? trophy.description
      : 'Complete this secret challenge to reveal it.';

    const reward = document.createElement('span');
    reward.className = 'trophy-reward';
    reward.textContent = isUnlocked
      ? `Unlocked · +${formatGold(trophy.rewardGold)} gold`
      : `Reward: +${formatGold(trophy.rewardGold)} gold`;

    body.append(title, desc, reward);
    card.append(icon, body);
    grid.append(card);
  }

  host.append(grid);
  setText('#trophiesMenuCount', `${unlocked.size} / ${trophies.length}`);
}
