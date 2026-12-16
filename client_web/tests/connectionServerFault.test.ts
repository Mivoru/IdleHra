// Modul: WHICH CLOSE MEANS WHAT, AND WHEN TO STOP (2026-12-15, R1).
//
// The server used to close every kick with 1008 "... token no longer valid",
// so a fault on its own side (a login dispatch or a tick that threw) sent the
// player to the sign-in screen. It now closes those with 1011 and a reason
// without the word "token" (server DisconnectReasons.ServerFault). This file
// pins what the client does with each kind:
//
//   - a security close (1008 + token) still signs out and never retries;
//   - a takeover by another window (1008 "Superseded by a new login") waits
//     for the player instead of taking the session back on a timer;
//   - a server fault (1011) reconnects, but only MAX_SERVER_FAULT_RETRIES
//     times in a row before it stops with 'failed' and a "Try again" button;
//   - an ordinary drop (1006) keeps retrying as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameConnection, MAX_SERVER_FAULT_RETRIES, interpretClose } from '../src/lib/net/connection';
import { describeConnection } from '../src/lib/ui/connectionMessage';

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

let opened: FakeSocket[] = [];

class FakeSocket {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSED = CLOSED;

  readyState = CONNECTING;
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: unknown[] = [];

  constructor(readonly url: string) {
    opened.push(this);
  }

  send(data: unknown): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.onclose?.({ code: 1006, reason: '' });
  }

  /** The server closes this socket. */
  serverClose(code: number, reason: string): void {
    this.readyState = CLOSED;
    this.onclose?.({ code, reason });
  }

  serverOpen(): void {
    this.readyState = OPEN;
    this.onopen?.();
  }
}

beforeEach(() => {
  opened = [];
  vi.useFakeTimers();
  (globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket;
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { WebSocket?: unknown }).WebSocket;
});

function connect() {
  const phases: string[] = [];
  const conn = new GameConnection();
  conn.connect('a.jwt.token', { onStatus: (s) => phases.push(s.phase) });
  return { conn, phases };
}

/**
 * Advances fake time just until the reconnect opens its next socket (the
 * backoff is at most 15 s). Advancing a fixed 16 s instead would also fire the
 * new socket's connect timeout and add drops the test did not ask for.
 */
function waitOutBackoff(): void {
  const before = opened.length;
  for (let t = 0; t < 16_000 && opened.length === before; t += 50) vi.advanceTimersByTime(50);
}

/** Advances fake time a long way, for "nothing else happens" checks. */
function waitLong(): void {
  vi.advanceTimersByTime(60_000);
}

describe('interpretClose, the four kinds', () => {
  it('keeps a security close strict: sign out, no retry', () => {
    const o = interpretClose(1008, 'Violent termination - token no longer valid');
    expect(o.phase).toBe('signedout');
    expect(o.reconnect).toBe(false);
    expect(o.serverFault).toBeFalsy();
  });

  it('keeps a revoked or invalid token strict', () => {
    expect(interpretClose(1008, 'Session revoked - token no longer valid').reconnect).toBe(false);
    expect(interpretClose(1008, 'Invalid or expired token').reconnect).toBe(false);
  });

  it('does not take a session back from another window on its own', () => {
    const o = interpretClose(1008, 'Superseded by a new login');
    expect(o.phase).toBe('superseded');
    expect(o.reconnect).toBe(false);
  });

  it('reconnects after a server fault and marks it as one', () => {
    const o = interpretClose(1011, 'Server error - reconnecting');
    expect(o.phase).toBe('reconnecting');
    expect(o.reconnect).toBe(true);
    expect(o.serverFault).toBe(true);
    expect(o.detail).not.toMatch(/sign in/i);
  });

  it('never reads a 1011 that names the token as a harmless fault', () => {
    // A token problem is not something a retry cures, whatever the code; it must
    // not be counted as a server fault and must not be described as one.
    expect(interpretClose(1011, 'token no longer valid').serverFault).toBeFalsy();
  });

  it('still retries an ordinary drop without counting it as a server fault', () => {
    const o = interpretClose(1006, '');
    expect(o.reconnect).toBe(true);
    expect(o.serverFault).toBeFalsy();
  });
});

describe('a server that keeps failing', () => {
  it(`stops after ${MAX_SERVER_FAULT_RETRIES} server faults in a row and offers Try again`, () => {
    const { phases } = connect();

    for (let i = 0; i < MAX_SERVER_FAULT_RETRIES; i++) {
      opened[opened.length - 1].serverOpen();
      opened[opened.length - 1].serverClose(1011, 'Server error - reconnecting');
      expect(phases[phases.length - 1]).toBe('reconnecting');
      waitOutBackoff();
    }
    const socketsBefore = opened.length;

    opened[opened.length - 1].serverOpen();
    opened[opened.length - 1].serverClose(1011, 'Server error - reconnecting');

    expect(phases[phases.length - 1]).toBe('failed');
    waitLong();
    expect(opened.length).toBe(socketsBefore); // no further socket on its own
    expect(phases[phases.length - 1]).toBe('failed');
    expect(describeConnection('failed', 0, true).showRetry).toBe(true);
  });

  it('starts counting again after the player presses Try again', () => {
    const { conn, phases } = connect();
    for (let i = 0; i <= MAX_SERVER_FAULT_RETRIES; i++) {
      opened[opened.length - 1].serverOpen();
      opened[opened.length - 1].serverClose(1011, 'Server error - reconnecting');
      if (i < MAX_SERVER_FAULT_RETRIES) waitOutBackoff();
    }
    expect(phases[phases.length - 1]).toBe('failed');

    const before = opened.length;
    conn.resumeFromBackground();
    expect(opened.length).toBe(before + 1);
    opened[opened.length - 1].serverOpen();
    opened[opened.length - 1].serverClose(1011, 'Server error - reconnecting');
    expect(phases[phases.length - 1]).toBe('reconnecting');
  });

  it('does not cap ordinary drops', () => {
    const { phases } = connect();
    for (let i = 0; i < MAX_SERVER_FAULT_RETRIES + 5; i++) {
      opened[opened.length - 1].serverOpen();
      opened[opened.length - 1].serverClose(1006, '');
      waitOutBackoff();
    }
    expect(phases).not.toContain('failed');
  });
});

describe('a takeover by another window', () => {
  it('waits for the player, then takes the session back on Try again', () => {
    const { conn, phases } = connect();
    opened[0].serverOpen();
    opened[0].serverClose(1008, 'Superseded by a new login');

    expect(phases[phases.length - 1]).toBe('superseded');
    waitLong();
    expect(opened).toHaveLength(1); // no automatic reconnect

    const message = describeConnection('superseded', 0, true);
    expect(message.showRetry).toBe(true);
    expect(message.body).toMatch(/another (tab, )?window/i);

    conn.resumeFromBackground();
    expect(opened).toHaveLength(2);
  });
});
