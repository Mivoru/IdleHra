import { describe, expect, it } from 'vitest';
import { dismiss, gainMessage, NO_GAIN, noteTotal } from '../src/lib/ui/walletGain';

describe('the amount beside the wallet', () => {
  it('shows nothing for what was paid before the first snapshot', () => {
    expect(noteTotal(NO_GAIN, 900).amount).toBe(0);
  });

  it('shows how far the count rose, and adds close gains together', () => {
    let s = noteTotal(NO_GAIN, 100);
    s = noteTotal(s, 1350);
    expect(s.amount).toBe(1250);
    s = noteTotal(s, 1400);
    expect(s.amount).toBe(1300);
  });

  it('starts from zero again once the amount has gone', () => {
    let s = noteTotal(noteTotal(NO_GAIN, 0), 500);
    s = dismiss(s);
    expect(s.amount).toBe(0);
    expect(noteTotal(s, 540).amount).toBe(40);
  });

  it('does not change for a snapshot without a new reward', () => {
    const s = noteTotal(noteTotal(NO_GAIN, 0), 500);
    expect(noteTotal(s, 500)).toBe(s);
  });

  it('takes a lower count as a new connection, not as a gain', () => {
    const s = noteTotal(noteTotal(noteTotal(NO_GAIN, 700), 0), 30);
    expect(s.amount).toBe(30);
  });

  it('ignores a server that sends no count', () => {
    expect(noteTotal(NO_GAIN, Number(undefined))).toBe(NO_GAIN);
  });

  it('says one sentence for both currencies', () => {
    expect(gainMessage(1250, 1, String)).toBe('Received 1250 gold and 1 diamond');
    expect(gainMessage(0, 5, String)).toBe('Received 5 diamonds');
    expect(gainMessage(0, 0, String)).toBe('');
  });
});
