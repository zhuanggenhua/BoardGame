import { expect, type Locator, type Page } from '@playwright/test';
import { getMatchState } from '../../helpers/state-injection';

// A single physical click avoids replaying an accepted command when its DOM node
// is replaced by the next server snapshot. The authoritative postcondition is
// checked separately; an obscured control still fails the hit test.
export async function clickVisible(page: Page, target: Locator) {
  await expect(target).toBeVisible({ timeout: 30000 });
  let point: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    point = await target.evaluate(node => {
      const r = node.getBoundingClientRect();
      for (const [rx, ry] of [[.5,.5],[.25,.5],[.75,.5],[.5,.25],[.5,.75]]) {
        const x = r.left + r.width * rx, y = r.top + r.height * ry;
        if (node.contains(document.elementFromPoint(x,y))) return { x,y };
      }
      return null;
    });
    return point;
  }, { timeout: 30000 }).toBeTruthy();
  await page.mouse.click(point!.x, point!.y);
}

export async function commandClick(page: Page, target: Locator, matchId: string) {
  const before = (await getMatchState(matchId, page)).core.commandHistory.length;
  await clickVisible(page, target);
  await expect.poll(async () => (await getMatchState(matchId, page)).core.commandHistory.length,
    { timeout: 30000 }).toBeGreaterThan(before);
}

export async function chooseOnlineOption(page: Page, option: Locator, matchId: string) {
  const dialog = option.locator('xpath=ancestor::dialog');
  await clickVisible(page, option);
  await commandClick(page, dialog.locator('footer button[data-prefab="btn_Default"]').last(), matchId);
}

type Nearest = (page: Page, selector: string, enemy: string) => Promise<{ target: Locator } | null>;

export async function startOnlineMatch(matchId: string, pages: Page[]) {
  for (let seat = 0; seat < pages.length; seat++) {
    await clickVisible(pages[seat], pages[seat].locator('[data-fe-action="confirm-online-ready"]'));
    await expect.poll(async () => (await getMatchState(matchId, pages[0])).core.seats[seat].ready,
      { timeout: 30000 }).toBe(true);
  }
  const start = pages[0].locator('[data-fe-action="start-online-match"]');
  await expect(start).toBeEnabled({ timeout: 30000 });
  await clickVisible(pages[0], start);
  await expect.poll(async () => (await getMatchState(matchId, pages[0])).core.phase,
    { timeout: 30000 }).toBe('playing');
}

// Drive only the engine's public legal choices, submitting each through its
// rendered control. No rule commands or state injection are used here.
export async function attackThroughOnlineUi(matchId: string, pages: Page[], nearest: Nearest) {
  let moved = false;
  for (let step = 0; step < 100; step++) {
    const core = (await getMatchState(matchId, pages[0])).core;
    const seat = core.activeSeatId;
    const page = pages[Number(seat)];
    const snap = core.views[seat];
    const pending = snap?.pendingSelection;
    if (!pending) throw new Error(`No legal choice at seat ${seat}, step ${step}`);
    const enemy = seat === '0' ? 'P2' : 'P1';
    if (pending.type === 'ChooseAction') {
      moved = false;
      const attack = seat === '0' && pending.options.find((option: any) => option.kind === 'attack');
      if (attack) {
        const card = page.locator(`#hand-list .u-card[data-instance-id="${attack.cardId}"]`);
        const name = (await card.locator('.u-card-title').first().innerText()).trim();
        await clickVisible(page, card);
        const target = attack.targets[0];
        const origin = snap.spaces.find((space: any) => space.fighterId === target.attackerIds[0]);
        const destination = snap.spaces.find((space: any) => space.fighterId === target.defenderId);
        const defender = page.locator(`#board-svg .space-node.attackable[data-space-index="${destination.index}"]`);
        if (!(await defender.count())) await clickVisible(page, page.locator(`#board-svg .space-node.selectable[data-space-index="${origin.index}"]`));
        await commandClick(page, defender, matchId);
        await expect.poll(async () => (await getMatchState(matchId, pages[0])).core.views['1']?.pendingSelection?.type,
          { timeout: 30000 }).toBe('ChooseDefense');
        return { id: attack.cardId as string, name };
      }
      await commandClick(page, page.locator('#maneuver-deck'), matchId);
    } else if (pending.type === 'ManeuverStep') {
      if (moved || !pending.movableFighters.length) {
        await commandClick(page, page.locator('#primary-hex-btn'), matchId);
        moved = false;
      } else {
        const fighter = await nearest(page, '#board-svg .space-node.movable-fighter', enemy);
        if (!fighter) throw new Error('No hittable movable fighter');
        await clickVisible(page, fighter.target);
        const destination = await nearest(page, '#board-svg .space-node.selectable', enemy);
        if (!destination) throw new Error('No hittable destination');
        await commandClick(page, destination.target, matchId);
        moved = true;
      }
    } else if (pending.type === 'DiscardExtras') {
      for (let i = 0; i < pending.requiredCount; i++) await clickVisible(page,
        page.locator('.selection-prefab[open] .selection-prefab-grid button[aria-pressed="false"]').first());
      await commandClick(page, page.locator('.selection-prefab[open] footer button:not(:disabled)').first(), matchId);
    } else if (pending.type === 'ConfirmEndTurn') {
      await commandClick(page, page.locator('#primary-hex-btn'), matchId);
    } else if (pending.type === 'ChoicePrompt') {
      await chooseOnlineOption(page, page.locator(`#action-controls [data-option-id="${pending.options[0].id}"]`), matchId);
    } else throw new Error(`Uncovered legal choice: ${pending.type}`);
  }
  throw new Error('No attack reached within 100 legal choices');
}
