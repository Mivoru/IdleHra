<script lang="ts">
  // Modul: N4, THE PAGE A CLAIM LINK OPENS. Loading it changes nothing: it
  // asks the server what the link would attach (a POST that writes nothing)
  // and waits. Only the Confirm button binds the address - a mail scanner or
  // a link preview that loads this page completes nothing (design 4.4a). The
  // token came out of the fragment before this rendered (takeClaimTokenFromUrl)
  // and lives only in memory.
  import { onMount } from 'svelte';
  import { confirmGuestClaim, previewGuestClaim, type ClaimPreview } from '../net/guestClaim';

  interface Props {
    token: string;
    /** Leaves the page: to the sign-in screen, or back into the game. */
    onDone: () => void;
  }

  const { token, onDone }: Props = $props();

  type Phase = 'loading' | 'ready' | 'dead' | 'confirming' | 'done' | 'failed';
  let phase = $state<Phase>('loading');
  let preview = $state<ClaimPreview | null>(null);
  let message = $state('');
  let boundEmail = $state('');

  onMount(() => {
    // No Referer leaves this page, even though the token is not in its URL.
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);

    previewGuestClaim(token)
      .then((p) => {
        preview = p;
        phase = p ? 'ready' : 'dead';
      })
      .catch(() => (phase = 'dead'));

    return () => meta.remove();
  });

  async function confirmClaim() {
    phase = 'confirming';
    try {
      const result = await confirmGuestClaim(token);
      if (result.ok) {
        boundEmail = result.email;
        phase = 'done';
      } else {
        message = result.message;
        phase = 'failed';
      }
    } catch {
      message = 'The server could not be reached. Nothing was changed; try again.';
      phase = 'failed';
    }
  }
</script>

<section class="claim panel" data-testid="claim-page" data-phase={phase}>
  <h1>Keep your guest game</h1>

  {#if phase === 'loading'}
    <p>Checking the link&hellip;</p>
  {:else if phase === 'ready' && preview}
    <p>
      Attach <strong data-testid="claim-email">{preview.Email}</strong> and the name
      <strong>{preview.Username}</strong> to the game you have been playing as a guest?
    </p>
    <p class="dim">
      Your progress stays exactly as it is. Afterwards the guest sign-in stops working on every
      device, and you sign in with this address and the password you chose.
    </p>
    <div class="row">
      <button class="primary" data-testid="claim-confirm" onclick={confirmClaim}>Confirm</button>
      <button class="quiet" onclick={onDone}>Not now</button>
    </div>
  {:else if phase === 'confirming'}
    <p>Attaching the address&hellip;</p>
  {:else if phase === 'done'}
    <p data-testid="claim-done">
      Done. Your game now belongs to <strong>{boundEmail}</strong>. Sign in with that address and
      your new password - on this device and any other.
    </p>
    <div class="row">
      <button class="primary" data-testid="claim-sign-in" onclick={onDone}>Go to sign-in</button>
    </div>
  {:else if phase === 'dead'}
    <p data-testid="claim-dead">
      This link has expired, has already been used, or a newer one was sent. Only the latest link
      works, for 30 minutes. You can ask for a new one in Settings while playing as the guest.
    </p>
    <div class="row"><button onclick={onDone}>Continue</button></div>
  {:else}
    <p class="error" data-testid="claim-failed">{message}</p>
    <div class="row"><button onclick={onDone}>Continue</button></div>
  {/if}
</section>

<style>
  .claim {
    max-width: 30rem;
    margin: 12vh auto 0;
    padding: 1.5rem;
  }
  h1 {
    margin-top: 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 1rem;
  }
  .row button {
    min-height: 44px;
  }
  .dim {
    opacity: 0.85;
  }
  .error {
    color: var(--danger-text);
  }
</style>
