import { useEffect, useRef, useState } from 'preact/hooks';
import { CLOSE, PING, PONG, type ClientMessage, type RoomError, type ServerMessage } from '../../shared/protocol';
import type { GameId } from '../../shared/games/catalogue';
import type { RoomView } from '../../shared/view';
import { seats, store } from '../lib/store';

export type Status = 'connecting' | 'join' | 'in' | 'gone' | 'replaced' | 'kicked' | 'left';
export interface JoinInfo { full: boolean; playing: boolean; players: number; game: GameId }

export interface Connection {
  status: Status;
  online: boolean;
  view: RoomView | null;
  /** Server clock minus ours. */
  offset: number;
  joinInfo: JoinInfo | null;
  error: { code: RoomError; at: number } | null;
  send: (msg: ClientMessage) => void;
  retry: () => void;
}

const PING_EVERY = 5000;
const PONG_WITHIN = 12_000;
/** A tab hidden this long, with no game on, stops holding a connection until someone looks at it. */
/** How long a new socket may take to answer before we start over. */
const SWAP_WITHIN = 10_000;
const REST_AFTER = 10 * 60_000;

/** Keeps one socket open to the room, and reconnects to the same seat when it drops. */
export function useRoom(code: string): Connection {
  const [state, set] = useState<Omit<Connection, 'send' | 'retry'>>({
    status: 'connecting', online: false, view: null, offset: 0, joinInfo: null, error: null,
  });
  const socket = useRef<WebSocket | null>(null);
  /** What was sent while a new socket was taking over. Null when that is not happening. */
  const held = useRef<ClientMessage[] | null>(null);
  const open = useRef<() => void>(() => {});
  const finish = useRef<() => void>(() => {});

  useEffect(() => {
    let stopped = false;
    let tries = 0;
    let heard = 0;
    /** Largest offset on this socket. A delayed message makes the server's clock look slow, never fast. */
    let offset = -Infinity;
    /** Set once the room is over for this tab, so waking up does not walk back in. */
    let ended = false;
    let timer: number | undefined;
    /** The socket about to take over from the current one. */
    let next: WebSocket | null = null;
    /** When the swap in progress began. Zero once the new socket has answered. */
    let nextSince = 0;
    let hiddenSince = document.visibilityState === 'visible' ? Infinity : Date.now();
    let resting = false;
    /** No game to miss: still on the join form, in the lobby, or looking at the final scores. */
    let quiet = true;
    const patch = (p: Partial<Connection>) => set((s) => ({ ...s, ...p }));

    const dropNext = () => {
      const ws = next;
      next = null;
      ws?.close();
    };
    /** Sends what was held back, now that it is clear which socket is ours. */
    const release = () => {
      const list = held.current ?? [];
      held.current = null;
      for (const msg of list) if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg));
    };
    const promote = (ws: WebSocket) => {
      const old = socket.current;
      next = null;
      socket.current = ws;
      offset = -Infinity;
      old?.close();
    };

    const dial = (): WebSocket => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/ws`);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: seats.get(code) } satisfies ClientMessage));
      ws.onmessage = (e: MessageEvent<string>) => {
        if (ws !== socket.current && ws !== next) return;
        heard = Date.now();
        tries = 0;
        if (e.data === PONG) return;
        const msg = JSON.parse(e.data) as ServerMessage;
        if (msg.type === 'swap') return swap();
        if (ws === next) promote(ws);
        if (msg.type === 'view') {
          offset = Math.max(offset, msg.view.now - Date.now());
          quiet = ['lobby', 'final', 'bridge', 'recap'].includes(msg.view.phase);
          patch({ status: 'in', online: true, view: msg.view, offset });
          seats.touch(code);
        } else if (msg.type === 'welcome') seats.set(code, msg.token);
        else if (msg.type === 'needJoin') patch({ status: 'join', online: true, joinInfo: msg, view: null });
        else patch({ error: { code: msg.error, at: Date.now() } });
        // Our seat is on this socket now, whether we or the old socket's close moved us here.
        if (!next && held.current) {
          nextSince = 0;
          release();
        }
      };
      ws.onclose = (e) => {
        if (stopped) return;
        if (ws === next) {
          // The swap failed. The old socket still works, so carry on with it.
          next = null;
          return release();
        }
        if (socket.current !== ws) return;
        // The new socket has the seat already. Its first message is on the way.
        if (next) return promote(next);
        socket.current = null;
        // We were replaced by our own new socket, which then died. Nobody else has the seat.
        if (e.code === CLOSE.replaced && Date.now() - nextSince < SWAP_WITHIN * 3) return connect();
        ended = e.code === CLOSE.gone || e.code === CLOSE.replaced || e.code === CLOSE.kicked;
        if (e.code === CLOSE.gone) return patch({ status: 'gone', online: false });
        if (e.code === CLOSE.replaced) return patch({ status: 'replaced', online: false });
        if (e.code === CLOSE.kicked) {
          seats.clear(code);
          return patch({ status: 'kicked', online: false });
        }
        patch({ online: false });
        if (forgotten()) {
          resting = true;
          return;
        }
        const wait = Math.min(5000, tries++ === 0 ? 100 : 300 * 2 ** tries) + Math.random() * 200;
        timer = setTimeout(connect, wait);
      };
      return ws;
    };

    const forgotten = () => quiet && Date.now() - hiddenSince > REST_AFTER;

    /** The host cuts long connections. Open the next one first, so the seat is never empty. */
    const swap = () => {
      if (next || stopped || ended) return;
      if (forgotten()) return socket.current?.close();
      held.current = [];
      nextSince = Date.now();
      next = dial();
    };

    /** Starts over. Messages held during a swap stay held, and go out once we are back. */
    const connect = () => {
      clearTimeout(timer);
      if (stopped) return;
      ended = false;
      resting = false;
      offset = -Infinity;
      dropNext();
      nextSince = 0;
      const old = socket.current;
      socket.current = null;
      old?.close();
      heard = Date.now();
      socket.current = dial();
    };
    open.current = connect;
    finish.current = () => { ended = true; clearTimeout(timer); };

    const beat = setInterval(() => {
      // The new socket may have our seat by now, so going back to the old one is not safe.
      if (next && Date.now() - nextSince > SWAP_WITHIN) return connect();
      const ws = socket.current;
      if (!ws) return;
      if (Date.now() - heard > PONG_WITHIN) {
        patch({ online: false });
        connect();
      } else if (ws.readyState === WebSocket.OPEN) ws.send(PING);
    }, PING_EVERY);
    // A phone that wakes up should not wait for the next retry.
    const wake = () => {
      hiddenSince = document.visibilityState === 'visible' ? Infinity : Math.min(hiddenSince, Date.now());
      const ws = socket.current;
      if (document.visibilityState !== 'visible' || ended) return;
      if (resting) return connect();
      if (ws?.readyState === WebSocket.OPEN) ws.send(PING);
      if (Date.now() - heard > PING_EVERY * 1.5 && (ws || timer)) connect();
    };
    document.addEventListener('visibilitychange', wake);
    addEventListener('online', wake);
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(beat);
      document.removeEventListener('visibilitychange', wake);
      removeEventListener('online', wake);
      dropNext();
      socket.current?.close();
    };
  }, [code]);

  const [send] = useState(() => (msg: ClientMessage) => {
    const ws = socket.current;
    if (held.current && msg.type !== 'leave') held.current.push(msg);
    else if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    // Leaving works without a signal too: the room notices the silence by itself.
    if (msg.type !== 'leave') return;
    finish.current();
    seats.clear(code);
    set((s) => ({ ...s, status: 'left' }));
    socket.current = null;
    ws?.close();
  });
  return { ...state, send, retry: () => open.current() };
}

/** Whether this browser was a guest first. Opening a room settles the question, so each guest counts once. */
export const guestHistory = {
  /** This tab is the one opening the room, rather than a guest who ended up alone in it. */
  opening: false,
  played: () => store.get('guest') === '1',
  mark: () => { if (store.get('guest') === null) store.set('guest', '1'); },
  settle: () => store.set('guest', 'done'),
};
