<script lang="ts">
  // Modul: N4, "KEEP YOUR GAME" (owner decision 3: Settings only). A guest's
  // only credential is this browser's device id; this attaches an email and a
  // password to the SAME account, in place. Nothing is attached here - the
  // server mails a link, and the address is bound only when the link's page
  // is confirmed (GuestClaimEngine). Two accounts are never merged.
  import { startGuestClaim } from '../net/guestClaim';

  let email = $state('');
  let username = $state('');
  let password = $state('');
  let busy = $state(false);
  let sentTo = $state('');
  let error = $state('');

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      const result = await startGuestClaim(email.trim(), username.trim(), password);
      if (result.ok) {
        sentTo = email.trim();
        password = '';
      } else {
        error = result.message;
      }
    } catch {
      error = 'The server could not be reached. Try again in a moment.';
    } finally {
      busy = false;
    }
  }
</script>

<div class="claim-form" data-testid="guest-claim">
  <p>
    You are playing as a guest, so this game lives only on this device. Attach an email and a
    password to keep it, and to play it anywhere.
  </p>
  {#if sentTo}
    <p data-testid="guest-claim-sent">
      Check your mail at <strong>{sentTo}</strong>. Open the link within 30 minutes and press
      Confirm. Until then you keep playing as a guest; only the latest link works.
    </p>
    <button type="button" class="link" onclick={() => (sentTo = '')}>Use another address</button>
  {:else}
    <form onsubmit={submit}>
      <label>
        <span>Email</span>
        <input type="email" autocomplete="email" required bind:value={email} data-testid="guest-claim-email" />
      </label>
      <label>
        <span>Name shown to others</span>
        <input type="text" autocomplete="username" minlength="3" maxlength="20" required bind:value={username} data-testid="guest-claim-username" />
      </label>
      <label>
        <span>Password (8 characters or more)</span>
        <input type="password" autocomplete="new-password" minlength="8" required bind:value={password} data-testid="guest-claim-password" />
      </label>
      <button type="submit" class="primary" disabled={busy} data-testid="guest-claim-submit">Send the link</button>
    </form>
  {/if}
  {#if error}
    <p class="small error" data-testid="guest-claim-error">{error}</p>
  {/if}
</div>

<style>
  form {
    display: grid;
    gap: 0.6rem;
    max-width: 24rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
  }
  input {
    font-size: 16px;
    min-height: 44px;
  }
  button {
    min-height: 44px;
  }
  .error {
    color: var(--danger-text);
  }
</style>
