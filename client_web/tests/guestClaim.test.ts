import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLAIM_CONFIRM_PATH,
  claimConfirmMessage,
  claimStartMessage,
  takeClaimTokenFromUrl,
} from '../src/lib/net/guestClaim';

// N4, the guest claim (docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md).
const root = resolve(__dirname, '..');
const page = readFileSync(resolve(root, 'src', 'lib', 'ui', 'ClaimGuestPage.svelte'), 'utf8');

describe('the claim link', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubLocation(hash: string) {
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { hash, pathname: '/', search: '' } });
    vi.stubGlobal('history', { replaceState });
    return replaceState;
  }

  it('takes the token from the fragment and removes it from the address bar', () => {
    const replaceState = stubLocation('#claim=abc_DEF-123');
    expect(takeClaimTokenFromUrl()).toBe('abc_DEF-123');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
  });

  it('ignores any other fragment and leaves the address bar alone', () => {
    for (const hash of ['', '#reset=abc', '#claim=', '#claim=a b', '#claim=abc&x=1']) {
      const replaceState = stubLocation(hash);
      expect(takeClaimTokenFromUrl()).toBeNull();
      expect(replaceState).not.toHaveBeenCalled();
    }
  });
});

describe('the claim page', () => {
  // Opening the page must complete nothing: a mail scanner or a link preview
  // loads it too. The confirm request may come only from the Confirm button.
  it('sends the confirm only from the Confirm handler', () => {
    const script = page.slice(0, page.indexOf('</script>'));
    const onMount = script.slice(script.indexOf('onMount('), script.indexOf('async function confirmClaim'));
    expect(onMount).toContain('previewGuestClaim');
    expect(onMount).not.toContain('confirmGuestClaim');
    expect(page.match(/confirmGuestClaim\(/g)?.length).toBe(1);
    expect(page).toContain('onclick={confirmClaim}');
  });

  it('sets no-referrer and loads nothing from another origin', () => {
    expect(page).toContain("meta.content = 'no-referrer'");
    expect(page).not.toMatch(/https?:\/\//);
  });

  it('posts to the confirm route, which has no GET twin', () => {
    expect(CLAIM_CONFIRM_PATH).toBe('/api/v1/auth/claim-guest/confirm');
  });
});

describe('claim wording', () => {
  it('says when to try again after the mail cap', () => {
    expect(claimStartMessage(429, 'TooManyMails', 1800)).toContain('30 minutes');
    expect(claimStartMessage(429, 'TooManyMails', 30)).toContain('1 minute.');
  });

  it('never calls an address taken at the start - that answer is a 202', () => {
    for (const reason of ['InvalidEmail', 'InvalidUsername', 'InvalidPassword', 'UsernameInUse', '']) {
      expect(claimStartMessage(400, reason, 0).toLowerCase()).not.toContain('address is taken');
    }
    expect(claimStartMessage(503, 'MailUnavailable', 0)).toContain('cannot send mail');
  });

  it('tells a dead link from a conflict, and says nothing was changed on a conflict', () => {
    expect(claimConfirmMessage(410, 'LinkInvalidOrExpired')).toContain('expired');
    expect(claimConfirmMessage(409, 'EmailInUse')).toContain('nothing was changed');
    expect(claimConfirmMessage(409, 'UsernameInUse')).toContain('nothing was changed');
    expect(claimConfirmMessage(409, 'AlreadyClaimed')).toContain('Sign in');
  });
});
