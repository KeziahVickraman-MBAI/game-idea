import type { Mode } from '../../shared/prompts';

/** Eight seats: each has its own outline and face as well as its own colour. */
export const SHAPES = [
  'M50 4a46 46 0 1 1 0 92a46 46 0 1 1 0-92z',
  'M22 6h56a16 16 0 0 1 16 16v56a16 16 0 0 1-16 16H22A16 16 0 0 1 6 78V22A16 16 0 0 1 22 6z',
  'M50 5c5 0 9 3 12 8l32 62c5 10-1 20-12 20H18C7 95 1 85 6 75l32-62c3-5 7-8 12-8z',
  'M50 4l37 20c5 3 7 6 7 11v30c0 5-2 8-7 11L50 96 13 76c-5-3-7-6-7-11V35c0-5 2-8 7-11z',
  'M50 3c9 0 14 6 17 13 8-3 16-2 22 5 6 6 7 14 4 22 7 3 6 11 4 16-2 6-7 8-11 9 3 8 1 15-5 20-6 6-14 5-21 2-3 7-8 9-14 8-7 0-11-4-13-10-8 3-15 2-21-4-5-6-5-13-2-20C3 61 1 54 3 47c2-6 6-8 11-10-3-8-2-15 4-21 6-5 13-5 20-2C41 7 44 3 50 3z',
  'M50 3c5 0 8 2 12 6l29 29c8 8 8 16 0 24L62 91c-8 8-16 8-24 0L9 62c-8-8-8-16 0-24L38 9c4-4 7-6 12-6z',
  'M50 8c26 0 45 20 45 48v24c0 8-5 12-12 12H17C10 92 5 88 5 80V56C5 28 24 8 50 8z',
  'M30 6h40c10 0 14 4 17 13l9 32c2 7 1 12-4 17L72 88c-5 5-9 6-15 6H43c-6 0-10-1-15-6L8 68c-5-5-6-10-4-17l9-32C16 10 20 6 30 6z',
];
/** The same as `.seat-*` in style.css, for the one place that draws without it. */
export const SEAT_COLOURS = ['#ff6b7f', '#4db2ff', '#ffae1a', '#43cf78', '#c08dff', '#ff8f4a', '#35d0cf', '#f4e04a'];
const FACES = [
  <path d="M36 62q14 12 28 0" />, <path d="M38 64h24" />, <path d="M42 70q8 7 16 0" />, <path d="M36 66q7-7 14 0t14 0" />,
  <circle cx="50" cy="66" r="6" />, <path d="M38 62q12 16 24 0z" fill="currentColor" />, <path d="M40 68q10-9 20 0" />, <path d="M40 64l20 4" />,
];

/** Sizes are in rem so the art grows with the text on big screens. */
const box = (size: number) => ({ width: `${size / 16}rem`, height: `${size / 16}rem` });

export function Avatar({ seat, size = 40, off = false }: { seat: number; size?: number; off?: boolean }) {
  const i = seat % 8;
  return (
    <svg class={`avatar seat-${i}${off ? ' off' : ''}`} style={box(size)} viewBox="0 0 100 100" aria-hidden="true">
      <path class="avatar-body" d={SHAPES[i]} />
      <g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
        {off ? <path d="M30 46h10M60 46h10" /> : <g fill="currentColor" stroke="none"><circle cx="36" cy="46" r="5.5" /><circle cx="64" cy="46" r="5.5" /></g>}
        {FACES[i]}
      </g>
    </svg>
  );
}

/** The three modes, told apart by shape and movement as well as colour. */
export function ModeArt({ mode, size = 200 }: { mode: Mode; size?: number }) {
  return (
    <svg class={`mode-art art-${mode}`} style={box(size)} viewBox="0 0 200 200" aria-hidden="true">
      {mode === 'match' && (
        <g>
          <circle class="m1" cx="100" cy="72" r="44" /><circle class="m2" cx="72" cy="122" r="44" />
          <circle class="m3" cx="128" cy="122" r="44" /><circle class="m4" cx="100" cy="106" r="22" />
        </g>
      )}
      {mode === 'hide' && (
        <g>
          {Array.from({ length: 8 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 45} 100 100)`}><path class="h1" d="M100 14l17 34h-34z" /></g>
          ))}
          <circle class="h2" cx="100" cy="100" r="17" />
        </g>
      )}
      {mode === 'bluff' && (
        <g>
          <path class="b1" d="M100 14c50 0 82 36 82 88s-28 84-82 84-82-32-82-84 32-88 82-88z" />
          <g class="b2">
            <path d="M28 76c0-9 6-14 15-14h38c10 0 15 6 19 14 4-8 9-14 19-14h38c9 0 15 5 15 14 0 27-13 42-34 42-20 0-32-12-35-30h-6c-3 18-15 30-35 30-21 0-34-15-34-42z" />
            <path d="M100 126c10-9 24-9 33-2 7 5 14 6 20 2-3 17-18 26-33 23-9-2-15-6-20-12-5 6-11 10-20 12-15 3-30-6-33-23 6 4 13 3 20-2 9-7 23-7 33 2z" />
          </g>
          <g class="b3"><circle cx="64" cy="88" r="10" /><circle cx="136" cy="88" r="10" /></g>
        </g>
      )}
    </svg>
  );
}

export const MODES: Record<Mode, { name: string; goal: string; how: string }> = {
  match: { name: 'Match', goal: 'Say what they’ll say', how: 'Points for every player with your answer' },
  hide: { name: 'Hide', goal: 'Be the only one', how: '100 points if nobody else says it' },
  bluff: { name: 'Bluff', goal: 'Don’t sound like you', how: 'Guess who wrote what, and fool the rest' },
};
