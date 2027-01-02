// Shows drafts one at a time and moves the ones a person approves into the game. Usage: npm run review [-- charades]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { pathToFileURL } from 'node:url';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const rows = (list, indent) => `[${list.length ? `\n${list.map((x) => `${indent}  ${JSON.stringify(x)}`).join(',\n')}\n${indent}` : ''}]`;

/** Sameish drafts share one file, sorted by kind. The other games have a file each. */
function load(dir) {
  const shared = read(join(dir, 'review/drafts.json'));
  return { ...shared, charades: read(join(dir, 'review/charades.json')), deep: read(join(dir, 'review/deep.json')) };
}
function save(dir, kind, list, all) {
  if (kind === 'charades' || kind === 'deep') return writeFileSync(join(dir, `review/${kind}.json`), `${rows(list, '')}\n`);
  const shared = Object.keys(all).filter((k) => k !== 'charades' && k !== 'deep');
  writeFileSync(join(dir, 'review/drafts.json'), `{\n${shared.map((k) => `  "${k}": ${rows(k === kind ? list : all[k], '  ')}`).join(',\n')}\n}\n`);
}

export const KINDS = ['match', 'hide', 'bluff', 'charades', 'deep'];
export function waiting(dir, kinds = KINDS) {
  const all = load(dir);
  return kinds.flatMap((kind) => all[kind].filter((d) => d.status === 'draft').map((d) => ({ kind, ...d })));
}

/** Yes moves it into the game, marked with the day a person said so. No marks it, so it never comes up again. */
export function decide(dir, kind, id, yes, day) {
  const all = load(dir);
  const draft = all[kind].find((d) => d.id === id);
  if (!draft) throw new Error(`No draft called ${id}`);
  if (!yes) return save(dir, kind, all[kind].map((d) => (d === draft ? { ...d, status: 'rejected' } : d)), all);
  const prompt = { ...draft };
  delete prompt.status;
  if (kind === 'match') {
    // Drafts list each answer with its other wordings. The game wants it the other way round.
    prompt.aliases = Object.fromEntries(Object.entries(draft.also ?? {}).flatMap(([answer, others]) => others.map((o) => [o, answer])));
    delete prompt.also;
    if (!Object.keys(prompt.aliases).length) throw new Error(`${id} needs answers under "also", or bots have nothing to say`);
  }
  const file = join(dir, `${kind}.json`);
  const live = read(file);
  if (live.some((p) => p.id === id || p.text === prompt.text)) throw new Error(`${id} is already in the game`);
  // Into the game first. If this stops halfway, the draft is still there and nothing is lost.
  writeFileSync(file, `${rows([...live, { ...prompt, approved: day }], '')}\n`);
  save(dir, kind, all[kind].filter((d) => d !== draft), all);
}

const LABEL = { match: 'Sameish, Match', hide: 'Sameish, Hide', bluff: 'Sameish, Bluff', charades: 'Charades', deep: 'Deep' };

async function main() {
  const kinds = process.argv.slice(2);
  if (kinds.some((k) => !KINDS.includes(k))) return console.log(`Pick from: ${KINDS.join(', ')}`);
  if (!process.stdin.isTTY) return console.log('Run this in a terminal window.');
  const list = waiting('content', kinds.length ? kinds : KINDS);
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  const key = () => new Promise((done) => process.stdin.once('keypress', (_, k) => done(k.ctrl && k.name === 'c' ? 'q' : k.name)));
  console.log(`${list.length} drafts to look at.\n  y  put it in the game\n  n  reject it\n  s  decide later\n  q  stop. Everything so far is saved.\n`);
  const count = { y: 0, n: 0 };
  for (const [i, d] of list.entries()) {
    console.log(`${i + 1} of ${list.length}  ${LABEL[d.kind]}${d.pack ? `, ${d.pack}` : ''}${d.level ? `, level ${d.level}` : ''}\n    ${d.text}`);
    if (d.accepted) console.log(`    Accepted answers: ${d.accepted.join(', ')}`);
    for (const [answer, others] of Object.entries(d.also ?? {})) console.log(`    “${answer}” also counts as: ${others.join(', ')}`);
    let k = '';
    while (!'ynsq'.includes(k) || k.length !== 1) k = (await key()) ?? '';
    if (k === 'q') break;
    if (k !== 's') { decide('content', d.kind, d.id, k === 'y', new Date().toISOString().slice(0, 10)); count[k]++; }
    console.log(`    ${{ y: 'In the game', n: 'Rejected', s: 'Later' }[k]}\n`);
  }
  process.stdin.setRawMode(false);
  process.stdin.pause();
  console.log(`${count.y} approved, ${count.n} rejected.${count.y ? ' Now run npm test, then commit the content folder.' : ''}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
