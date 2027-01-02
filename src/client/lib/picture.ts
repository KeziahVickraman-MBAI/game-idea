import { BRAND } from '../../shared/brand';
import { GAMES } from '../../shared/games/catalogue';
import type { RoomView } from '../../shared/view';
import { SEAT_COLOURS, SHAPES } from '../party/art';
import { list } from '../party/ui';

const WIDTH = 1080;
const INK = '#1a1036';
const TONES = ['#ffc824', '#25d3a6', '#d5c4ff'];

/** Breaks a line to fit, by word, and by letter for one long name. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && c.measureText(`${line} ${word}`).width > width) { lines.push(line); line = ''; }
    line = line ? `${line} ${word}` : word;
    while (c.measureText(line).width > width) {
      let n = line.length - 1;
      while (n > 1 && c.measureText(line.slice(0, n)).width > width) n--;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  return [...lines, line];
}

/** A card of the night, drawn on this phone. Nothing is uploaded. Null if the browser cannot. */
export async function recapImage(view: RoomView): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) return null;
  await document.fonts.ready.catch(() => undefined);
  const style = getComputedStyle(document.documentElement);
  const display = (size: number) => { c.font = `400 ${size}px ${style.getPropertyValue('--display')}`; };
  const text = (size: number) => { c.font = `700 ${size}px ${style.getPropertyValue('--text')}`; };
  const { items, games } = view.recap!;
  const seats = view.players.filter((p) => !p.left).map((p) => p.seat);
  const inner = WIDTH - 220;
  const cards = items.map((h) => {
    display(58);
    const title = wrap(c, h.title, inner);
    text(42);
    return { title, body: [...(h.who.length ? wrap(c, list(h.who.map((w) => w.name)), inner) : []), ...wrap(c, h.text, inner)] };
  });
  const tall = (k: (typeof cards)[number]) => 76 + k.title.length * 64 + k.body.length * 54;
  // Setting the size wipes the canvas, so everything is measured first.
  canvas.width = WIDTH;
  canvas.height = Math.max(1080, 640 + cards.reduce((t, k) => t + tall(k) + 28, 0));
  c.fillStyle = '#ff7d8e';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.lineCap = 'round';
  const size = Math.min(150, (WIDTH - 160) / Math.max(1, seats.length) - 12);
  const faces = (list: readonly number[], x: number, y: number) => list.forEach((seat, i) => {
    c.save();
    c.translate(x + i * (size + 12), y);
    c.scale(size / 100, size / 100);
    c.fillStyle = SEAT_COLOURS[seat % 8]!;
    const body = new Path2D(SHAPES[seat % 8]);
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.fill(body);
    c.stroke(body);
    c.fillStyle = INK;
    for (const eye of [36, 64]) { c.beginPath(); c.arc(eye, 46, 5.5, 0, 7); c.fill(); }
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.stroke(new Path2D('M36 62q14 12 28 0'));
    c.restore();
  });
  faces(seats, (WIDTH - seats.length * (size + 12) + 12) / 2, 80);
  c.fillStyle = INK;
  c.textAlign = 'center';
  display(112);
  c.fillText('That’s the night', WIDTH / 2, 370);
  text(40);
  wrap(c, [...new Set(games)].map((g) => GAMES[g].name).join(', '), WIDTH - 160).forEach((l, i) => c.fillText(l, WIDTH / 2, 440 + i * 50));
  c.textAlign = 'left';
  let y = 510;
  cards.forEach((k, i) => {
    c.fillStyle = TONES[i % 3]!;
    c.beginPath();
    // Square corners before Safari 16.
    if ('roundRect' in c) c.roundRect(70, y, WIDTH - 140, tall(k), 44);
    else (c as CanvasRenderingContext2D).rect(70, y, WIDTH - 140, tall(k));
    c.fill();
    c.fillStyle = INK;
    let at = y + 84;
    display(58);
    for (const l of k.title) { c.fillText(l, 110, at); at += 64; }
    text(42);
    for (const l of k.body) { c.fillText(l, 110, at); at += 54; }
    y += tall(k) + 28;
  });
  c.textAlign = 'center';
  display(52);
  c.fillText(BRAND, WIDTH / 2, canvas.height - 64);
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
}

/** Through the share sheet on a phone, which can save to Photos. As a download anywhere else. */
export async function saveImage(image: Blob | null): Promise<'shared' | 'saved' | 'failed'> {
  if (!image) return 'failed';
  const file = new File([image], 'our-night.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'shared';
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(image);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'saved';
}
