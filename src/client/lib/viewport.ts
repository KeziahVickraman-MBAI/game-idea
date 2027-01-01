/** Tracks the space left above an on-screen keyboard as --screen, for browsers that overlay it. */
export function trackViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const update = () => {
    root.style.setProperty('--screen', `${Math.round(vv.height)}px`);
    root.toggleAttribute('data-keyboard', vv.height < screen.height * 0.62 && document.activeElement instanceof HTMLInputElement);
    // iOS scrolls the page to show a focused box. The layout already fits, so undo it.
    if (vv.offsetTop > 0 && vv.scale === 1) scrollTo(0, 0);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
}
