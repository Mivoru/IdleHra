import { describe, it, expect } from 'vitest';
import { isTechnicalMessage, playerMessage } from '../src/lib/ui/playerError';

describe('playerMessage', () => {
  it('replaces a request line with the fallback', () => {
    const err = new Error('POST /api/v1/guilds/kick failed (HTTP 409)');
    expect(playerMessage(err, 'Failed to kick.')).toBe('Failed to kick.');
  });

  it('replaces the client plumbing messages too', () => {
    for (const text of ['not signed in', 'POST /api/v1/chests/open answered nothing', 'Failed to fetch', 'NetworkError when attempting to fetch resource.']) {
      expect(isTechnicalMessage(text)).toBe(true);
    }
  });

  it('keeps a sentence the server wrote for the player', () => {
    const err = new Error('Only the guild leader can do that.');
    expect(playerMessage(err, 'Failed to kick.')).toBe('Only the guild leader can do that.');
  });

  it('falls back on an empty or non-error value', () => {
    expect(playerMessage(new Error(''), 'Fallback.')).toBe('Fallback.');
    expect(playerMessage(undefined, 'Fallback.')).toBe('Fallback.');
  });
});
