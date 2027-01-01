/** Tells the server that something broke, by kind only. At most three times a page. */
export function reportErrors(screen: 'party' | 'daily'): void {
  let left = 3;
  const send = (error: unknown) => {
    if (left-- <= 0) return;
    const name = error instanceof Error || error instanceof DOMException ? error.name : 'Other';
    navigator.sendBeacon?.('/api/oops', JSON.stringify({ name, screen }));
  };
  addEventListener('error', (e) => { if (e.error) send(e.error); });
  addEventListener('unhandledrejection', (e) => send(e.reason));
}
