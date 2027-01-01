import { copyText } from './lib/copy';

// Small extras for server-rendered pages. Everything still reads without this file.
document.documentElement.classList.add('js');

for (const el of document.querySelectorAll<HTMLElement>('[data-countdown]')) {
  // The page says how long is left, so a wrong clock on this device does not matter.
  // Date rather than performance.now(), which can stop while a phone sleeps.
  const end = Date.now() + Number(el.dataset.countdown);
  const two = (n: number) => String(n).padStart(2, '0');
  const tick = () => {
    const s = Math.max(0, Math.round((end - Date.now()) / 1000));
    el.textContent = s ? `New prompts in ${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m` : 'New prompts are ready.';
  };
  tick();
  setInterval(tick, 15_000);
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.addEventListener('click', () => {
    void copyText(button.dataset.copy!).then((ok) => {
      const note = document.querySelector('[data-copy-note]');
      if (note) note.textContent = ok ? 'Result copied' : 'Could not copy on this browser';
    });
  });
}
