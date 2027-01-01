import { reducedMotion } from './fx';

const COLOURS = ['#ff6b7f', '#4db2ff', '#43cf78', '#c08dff', '#ff8f4a', '#ffffff', '#1a1036'];

/** Throws a handful of shapes out of an element. Decoration only, and skipped for reduced motion. */
export function burst(from: Element | null | undefined, count: number): void {
  if (!from || reducedMotion()) return;
  const box = from.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  let left = count;
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    bit.className = 'bit';
    bit.style.background = COLOURS[i % COLOURS.length]!;
    bit.style.left = `${box.x + box.width * (0.15 + 0.7 * Math.random())}px`;
    bit.style.top = `${box.y + box.height / 2}px`;
    layer.append(bit);
    const x = (Math.random() - 0.5) * 340;
    const up = 90 + Math.random() * 170;
    bit.animate(
      [
        { transform: 'translate(0, 0) scale(0.4)', opacity: 1 },
        { transform: `translate(${x * 0.7}px, ${-up}px) rotate(${x}deg) scale(1.1)`, opacity: 1, offset: 0.4, easing: 'ease-in' },
        { transform: `translate(${x}px, ${260 - up}px) rotate(${x * 3}deg) scale(0.9)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.4,1)', fill: 'forwards' },
    ).onfinish = () => { if (--left === 0) layer.remove(); };
  }
  document.body.append(layer);
}
