import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { ServerMessage } from '../../src/shared/protocol';
import type { RoomView } from '../../src/shared/view';
import { clean, closeAll, fits, NAMES, watch, type Seat } from './helpers';

// Plays whole nights by itself, as the app set them up. Every screen is checked on every phone for
// fit and accessibility, and everything each phone is sent is checked for secrets that aren't its own.
// AUDIT=1 plays every group size at every screen size, and SHOTS=1 keeps pictures.
const SIZES = { 360: { width: 360, height: 640 }, 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 800 } };
type Size = keyof typeof SIZES;

interface Phone extends Seat { view: RoomView; done: Set<string>; size: Size }
const KEPT = 'zqkept words';

/** What one phone must never be sent, whatever it does with it. */
function secrets(v: RoomView, name: string, answers: Map<string, string>, clues: Map<string, string>): void {
  const all = JSON.stringify(v);
  const where = `${name} in ${v.phase}`;
  const c = v.charades;
  if (c?.word !== undefined) expect(c.performer, `${where}: a word meant for someone else`).toBe(v.you);
  if (c && ['ready', 'countdown', 'acting'].includes(v.phase)) expect(c.words, where).toBeUndefined();
  const d = v.deep;
  if (d && v.phase === 'deepAsk' && d.spotlight !== v.you) expect([d.question, d.card], `${where}: a question before its time`).toEqual([undefined, undefined]);
  if (d && v.phase !== 'deepShow') expect(d.guesses, where).toBeUndefined();
  if (d?.canKeep) expect(d.spotlight, where).toBe(v.you);
  if (v.phase !== 'bonus' && v.phase !== 'bonusReveal' && !v.notes.length) expect(all.includes(KEPT) && d?.spotlight !== v.you, `${where}: words somebody kept`).toBe(false);
  if (v.phase === 'bonus') expect([v.bonus!.answer, v.bonus!.picks], where).toEqual([undefined, undefined]);
  if (v.crack && v.phase !== 'cracked' && v.phase !== 'final') expect(v.crack.answer, where).toBeUndefined();
  for (const clue of v.phase === 'cracking' ? v.crack!.clues! : []) {
    const key = `${v.step} ${clue.text}`;
    expect(clues.get(key) ?? v.you, `${where}: somebody else's clue`).toBe(v.you);
    clues.set(key, v.you);
  }
  if (v.phase === 'modeCard') expect(v.round!.text, where).toBeUndefined();
  if (v.round && v.phase !== 'reveal' && v.phase !== 'scores') expect(v.round.result, where).toBeUndefined();
  if (v.phase === 'answering') for (const [id, text] of answers) if (id !== v.you) expect(all.includes(text), `${where}: somebody else's answer`).toBe(false);
}

async function seat(page: Page, name: string, size: Size, phones: Phone[], answers: Map<string, string>, clues: Map<string, string>, leaks: unknown[]): Promise<Phone> {
  const phone: Phone = { name, page, context: page.context(), view: undefined as unknown as RoomView, done: new Set(), size };
  watch(page);
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    if (typeof payload !== 'string' || !payload.startsWith('{')) return;
    const m = JSON.parse(payload) as ServerMessage;
    if (m.type !== 'view') return;
    phone.view = m.view;
    try { secrets(m.view, name, answers, clues); } catch (e) { leaks.push(e); }
  }));
  await page.setViewportSize(SIZES[size]);
  phones.push(phone);
  return phone;
}

const nights = [2, 3, 5, 8].flatMap((count) => (process.env.AUDIT ? [[360], [390], [1280]] : [[360, 390, 1280]]).map((sizes) => ({ count, sizes: sizes as Size[] })));

for (const { count, sizes } of nights) {
  test(`a whole night for ${count} at ${sizes.join(', ')}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const phones: Phone[] = [];
    const answers = new Map<string, string>();
    const clues = new Map<string, string>();
    const leaks: unknown[] = [];
    for (let i = 0; i < count; i++) {
      const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
      const p = await seat(page, NAMES[i]!, sizes[i % sizes.length]!, phones, answers, clues, leaks);
      if (i === 0) {
        await page.goto('/');
        await page.getByRole('button', { name: 'Start a night' }).click();
      } else await page.goto(phones[0]!.page.url());
      await page.getByLabel('Nickname').fill(p.name);
      await page.getByRole('button', { name: /(Open|Join) the room/ }).click();
      await expect.poll(() => p.view?.phase).toBe('lobby');
    }
    const host = phones[0]!;
    for (const pick of ['Close friends', 'Surprise us', '45 min']) await host.page.getByText(pick, { exact: true }).click();
    await expect.poll(() => host.view.night!.lineup.length).toBeGreaterThan(1);
    const games = new Set(host.view.night!.lineup.map((x) => x.game));

    const seen = new Set<string>();
    /** Each kind of screen, once for the person it is about and once for everyone else. */
    const look = async () => {
      const { phase, game } = host.view;
      const act = (p: Phone) => [p.view.charades?.performer, p.view.deep?.spotlight].includes(p.view.you);
      const fresh = phones.filter((p) => p.view.phase === phase && p.view.step === host.view.step && !seen.has(`${game} ${phase} ${p.view.round?.mode ?? ''} ${act(p)} ${p.size} ${p === host}`));
      await Promise.all(fresh.map(async (p) => {
        const key = `${game} ${phase} ${p.view.round?.mode ?? ''} ${act(p)} ${p.size} ${p === host}`;
        if (seen.has(key)) return;
        seen.add(key);
        await p.page.waitForTimeout(80);
        // Some screens come and go in a second. Only judge one that is still there.
        if (p.view.phase !== phase) { seen.delete(key); return; }
        await fits(p.page, `${count} players, ${key}`);
        if (process.env.SHOTS) {
          mkdirSync(`.shots/nights/${count}-${p.size}`, { recursive: true });
          await p.page.screenshot({ path: `.shots/nights/${count}-${p.size}/${`${seen.size}`.padStart(2, '0')}-${key.replaceAll(' ', '-')}.png` });
        }
        // The bottom bar floats over long pages, which scroll. Seeing it all at once judges the page, not the scroll.
        if (!['countdown', 'modeCard', 'deepLevel', 'puzzleCard'].includes(phase)) {
          await p.page.setViewportSize({ width: SIZES[p.size].width, height: 2000 });
          await clean(p.page, `${count} players, ${key}`);
          await p.page.setViewportSize(SIZES[p.size]);
        }
      }));
    };
    const press = async (p: Phone, name: string | RegExp) => {
      const b = p.page.getByRole('button', { name }).first();
      // The clock can move the game on under a slow finger. That is fine. Being stuck is not, and the loop notices.
      if (await b.isVisible() && await b.isEnabled()) await b.click({ timeout: 2000 }).catch(() => {});
    };
    const act = async (p: Phone) => {
      const v = p.view;
      const key = `${v.step} ${v.phase}${v.deep?.card ?? ''}${v.charades?.card ?? ''}${v.crack?.wrong ?? ''}${v.round?.guessItems?.filter((g) => g.guess).length ?? ''}`;
      if (p.done.has(key)) return;
      const mine = v.deep?.spotlight === v.you;
      const acting = v.charades?.performer === v.you;
      const isHost = p === host;
      switch (v.phase) {
        case 'lobby': case 'bridge': if (isHost) await press(p, /^Start /); break;
        case 'final': if (isHost) await press(p, /What’s next|Wrap up/); break;
        case 'bonus': await p.page.getByRole('group', { name: 'Pick someone' }).getByRole('button').first().click({ timeout: 2000 }).catch(() => {}); break;
        case 'bonusReveal': if (isHost) await press(p, 'Carry on'); break;
        case 'answering': {
          // Only Bluff answers are all different, so only they can prove whose phone got whose.
          const text = v.round!.mode === 'bluff' ? `zq ${p.name} ${v.round!.index}` : 'phone';
          if (v.round!.mode === 'bluff') answers.set(v.you, text);
          await p.page.getByLabel('Your answer').fill(text, { timeout: 2000 }).catch(() => {});
          await press(p, 'Lock it in');
          break;
        }
        case 'guessing': await p.page.getByRole('group', { name: 'Who wrote this?' }).getByRole('button').first().click({ timeout: 1000 }).catch(() => {}); break;
        case 'reveal': answers.clear(); if (isHost) await press(p, /Show scores|Skip ahead/); return;
        case 'ready': if (acting) await press(p, 'Start my 45 seconds'); break;
        case 'acting': if (acting) await press(p, v.charades!.card! % 3 ? 'Got it' : 'Pass'); break;
        case 'turnOver': if (isHost) await press(p, /Next up|See how we did/); break;
        case 'cracking': await press(p, /ready/i); break;
        case 'cracked': if (isHost) await press(p, /Next puzzle|See how we did/); break;
        case 'deepAsk': if (mine) await press(p, v.deep!.card! % 4 === 3 ? 'Pass' : /^Answer$/); break;
        case 'deepGuess': if (!mine) { await p.page.getByLabel(/What will/).fill('a guess', { timeout: 2000 }).catch(() => {}); await press(p, 'Send guess'); } break;
        case 'deepTalk': if (mine) await press(p, /Show what they guessed|I’m done/); break;
        case 'deepShow':
          if (mine) {
            if (v.deep!.canKeep && !phones.some((x) => x.view.notes.length)) {
              await press(p, 'Use this later');
              await p.page.getByLabel('A few words to bring back later').fill(KEPT, { timeout: 2000 }).catch(() => {});
            }
            await press(p, 'I’m done');
          }
          break;
        case 'deepVote': await press(p, 'Yes'); break;
        default: return;
      }
      p.done.add(key);
    };

    let since = Date.now();
    let last = '';
    while (host.view.phase !== 'recap') {
      const now = `${host.view.step} ${host.view.phase} ${host.view.round?.lockedIn.length ?? ''}`;
      if (now !== last) { last = now; since = Date.now(); }
      if (Date.now() - since > 45_000) throw new Error(`stuck at ${host.view.game} ${now}`);
      if (Date.now() - since > 8_000) for (const p of phones) p.done.clear();
      await look();
      if (leaks.length) throw leaks[0];
      await Promise.all(phones.map(act));
      await host.page.waitForTimeout(60);
    }
    await expect.poll(() => phones.every((p) => p.view.phase === 'recap')).toBe(true);
    await look();
    expect(new Set(host.view.recap!.games)).toEqual(games);
    expect(JSON.stringify(phones.map((p) => p.view))).not.toContain('zq');
    if (leaks.length) throw leaks[0];
    await closeAll(phones);
  });
}
