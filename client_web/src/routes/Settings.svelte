<script lang="ts">
  import { onMount } from 'svelte';
  import { language, setLanguage, translations, loadTranslations, coverage, LANGUAGES, t } from '../lib/ui/i18n';
  import { APP_VERSION, BUILD_ID, pendingNotes } from '../lib/stores/version';
  import { RELEASE_NOTES } from '../lib/ui/releaseNotes';

  // Modul: reading the notes again on purpose. Sets the SAME store the
  // start-up path fills, so there is one window rather than a second copy of
  // it living on this screen - and dismissing it re-records the version, which
  // is already what the player wanted.
  function showNotesAgain() {
    pendingNotes.set([RELEASE_NOTES[0]]);
  }
  import { volume, muted, unlockAudio, play, preloadAll, CLIPS, type ClipName } from '../lib/ui/audio';
  import {
    musicVolume,
    musicMode,
    musicOneTrack,
    musicExcluded,
    musicTracks,
    nowPlaying,
    playNow,
    startMusic,
  } from '../lib/ui/music';
  import { tutorialPrompt, skipTutorial, unskipTutorial, onboardingDismissed } from '../lib/stores/tutorial';
  import { DISCOVERY_MOMENTS } from '../lib/stores/tutorialDiscoveries';
  import { ALL_OBJECTIVES } from '../lib/stores/tutorialObjectives';
  import { seenExplanations, forgetSeen, forgetAllSeen } from '../lib/stores/tutorialSeen';
  import { connection } from '../lib/net/connection';
  import { CommandType } from '../lib/net/protocol.generated';
  import { playerState, pushLocalNotice, commandResults, connectionStatus } from '../lib/stores/game';
  import { triggerGdprPurge } from '../lib/net/commands';
  import { requestScreen, requestSignOut } from '../lib/stores/navigation';
  import { enablePushNotifications, pushUnavailableReason } from '../lib/net/push';
  import { hapticsEnabled } from '../lib/net/haptics';
  import { enableLocalNotifications, localNotifyUnavailableReason } from '../lib/net/localNotify';
  import { submitSupportTicket, scrubTrace, fetchAdminStatus, adminToggleProfanity, adminAnnounce, adminBan, adminUnban, adminSendMail, fetchEmailConsent, setEmailConsent } from '../lib/net/rest';
  import { createQuery } from '@tanstack/svelte-query';
  import { runningBundleVersion } from '../lib/net/liveUpdate';
  import ItemIdPicker from '../lib/ui/ItemIdPicker.svelte';
  import SettingsFold from '../lib/ui/SettingsFold.svelte';
  import GuestClaimForm from '../lib/ui/GuestClaimForm.svelte';
  import { schemeChoice, seasonalLook, setSchemeChoice, setSeasonalLook } from '../lib/ui/appearance';
  import { devThemeOverride, devThemeUnlocked, setDevThemeOverride, type DevThemeOverride } from '../lib/ui/eventTheme';
  import ConfirmButton from '../lib/ui/ConfirmButton.svelte';
  import DisabledReason from '../lib/ui/DisabledReason.svelte';

  const snap = $derived($playerState);

  // Modul: WHICH PANELS ARE OPEN (task 96). Every panel starts closed - the
  // page was 7,417 px at 390 with Sign out at the bottom - and a panel the
  // player opened stays open on their next visit. Browser storage is right
  // for this: it is a per-viewer convenience, and losing it (a private
  // window, cleared site data) only means the panels start closed again.
  //
  // Every key is present from the start, because `bind:open` onto an
  // undefined property of a prop with a fallback throws at runtime.
  const PANEL_KEYS = ['keepGame', 'appearance', 'language', 'sound', 'notify', 'gameplay', 'access', 'tutorial', 'support', 'devTheme', 'dev'] as const;
  type PanelKey = (typeof PANEL_KEYS)[number];
  const OPEN_PANELS_KEY = 'folkidle.settings.openPanels';

  function readOpenPanels(): Record<PanelKey, boolean> {
    const result = Object.fromEntries(PANEL_KEYS.map((k) => [k, false])) as Record<PanelKey, boolean>;
    try {
      const stored = JSON.parse(localStorage.getItem(OPEN_PANELS_KEY) ?? '{}');
      for (const key of PANEL_KEYS) if (stored?.[key] === true) result[key] = true;
    } catch {
      // Unreadable or blocked storage: everything starts closed.
    }
    return result;
  }

  const panels = $state(readOpenPanels());
  $effect(() => {
    const json = JSON.stringify(panels);
    try {
      localStorage.setItem(OPEN_PANELS_KEY, json);
    } catch {
      // Storage refused; the panels still work for this visit.
    }
  });

  // Dark first: it is the default since task 138 (2026-11-29), and the order
  // of a radio group reads as a recommendation.
  const SCHEME_LABELS = { dark: 'Dark', light: 'Light', system: 'Follow device' } as const;

  const currentLanguageName = $derived(LANGUAGES.find((l) => l.code === $language)?.name ?? '');

  onMount(() => {
    void loadTranslations();
    void loadEmailConsent();
    void runningBundleVersion().then((v) => (bundleVersion = v));
  });

  // Modul: WHICH OVER-THE-AIR BUNDLE THIS PHONE IS ON. BUILD_ID says when the
  // bundle was built; this says which one the updater thinks it installed.
  // When it disagrees with the server's manifest the phone is stale - which is
  // how a fixed stopwatch kept spinning on a phone for eleven days (task 28).
  // Null on the web, where the line is simply not drawn.
  let bundleVersion = $state<string | null>(null);

  // Modul: email is a PERMISSION, not a preference, so it is stored on the
  // account rather than in this browser - a background job decides to mail
  // somebody hours after the tab closed, and a flag in localStorage would be a
  // flag nobody can ask. Off for every account until the player turns it on.
  let emailConsent = $state(false);
  let emailAddressOnAccount = $state(false);
  // N4: a pure guest is offered "keep your game" (the server decides who is one).
  let canClaimGuest = $state(false);
  let emailBusy = $state(false);
  let emailError = $state('');

  /*
    Modul: NOTIFICATIONS ARE ASKED FOR HERE AND NOWHERE ELSE.

    The OS remembers a refusal. An app that prompts on first launch - before it
    has shown the player anything worth being notified about - gets denied once
    and never gets to ask again, on either platform. A control the player
    deliberately pressed is the moment that earns the prompt.

    Declining is a normal outcome and is reported as one. The game does not
    change; nothing here asks a second time.
  */
  let pushBusy = $state(false);
  let pushMessage = $state('');
  const pushBlocked = $derived(pushUnavailableReason());

  async function turnOnNotifications() {
    pushBusy = true;
    pushMessage = '';
    try {
      const outcome = await enablePushNotifications();
      pushMessage =
        outcome.kind === 'registered'
          ? 'This device is registered. You will be told when your characters stop earning.'
          : outcome.kind === 'denied'
            ? 'Notifications are turned off for FolkIdle in your device settings. Turn them on there first - the app cannot ask again.'
            : outcome.reason;
    } finally {
      pushBusy = false;
    }
  }

  // Modul: task 45. The resting reminder's permission is asked HERE, on a
  // press, never at launch - the same reasoning as push above. The reminder
  // itself is scheduled by lifecycle.ts when the app goes to the background.
  let reminderBusy = $state(false);
  let reminderMessage = $state('');
  const reminderBlocked = $derived(localNotifyUnavailableReason());

  async function turnOnReminder() {
    reminderBusy = true;
    reminderMessage = '';
    try {
      const outcome = await enableLocalNotifications();
      reminderMessage =
        outcome === 'granted'
          ? 'Done. When you leave the app, it will remind you an hour before your characters stop earning.'
          : outcome === 'denied'
            ? 'Notifications are turned off for FolkIdle in your device settings. Turn them on there first.'
            : (reminderBlocked ?? 'Reminders are not available here.');
    } finally {
      reminderBusy = false;
    }
  }

  async function loadEmailConsent() {
    try {
      const state = await fetchEmailConsent();
      emailConsent = state.Consented;
      emailAddressOnAccount = state.HasEmailAddress;
      canClaimGuest = state.CanClaimGuest === true;
    } catch {
      // A guest has no account row to read; the toggle stays off and says why.
      emailAddressOnAccount = false;
    }
  }


  async function toggleEmailConsent(next: boolean) {
    emailBusy = true;
    emailError = '';
    try {
      const state = await setEmailConsent(next);
      if (state) {
        emailConsent = state.Consented;
        emailAddressOnAccount = state.HasEmailAddress;
      } else {
        emailError = 'That did not save. Try again in a moment.';
      }
    } catch {
      emailError = 'That did not save. Try again in a moment.';
    } finally {
      emailBusy = false;
    }
  }

  function pickLanguage(code: (typeof LANGUAGES)[number]['code'], wireId: number) {
    setLanguage(code);

    // Modul: TargetLanguageId is 1-4 on the wire while LocalizationMatrix
    // indexes 0-3. Sending the index would be rejected outright for English
    // (0 is invalid) and would select the wrong language for the rest, so the
    // wire id is carried explicitly on each entry rather than derived.
    //
    // ValidateLanguageSwitchRequest also demands that ~25 other fields are
    // zero, so nothing else may ride along with this.
    connection.send({ Command: CommandType.SwitchLanguage, TargetLanguageId: wireId });
  }

  function testSound(name: ClipName) {
    unlockAudio();
    play(name);
  }

  // Music (owner, 2026-09-28): take a track out of the cycle, or loop one.
  function toggleInCycle(file: string, include: boolean) {
    musicExcluded.update((list) => (include ? list.filter((f) => f !== file) : [...new Set([...list, file])]));
  }

  $effect(() => {
    // The list comes from the server; ask for it when Settings opens, so the
    // controls exist even before the first track has started.
    void startMusic();
  });

  async function enableAudio() {
    unlockAudio();
    await preloadAll();
    play('windowOpen');
  }

  function skip() {
    skipTutorial();
    pushLocalNotice('Tutorial skipped.', 'info');
  }

  function showAgain() {
    unskipTutorial();
  }

  // Modul: RE-OPENABLE, because an idle game gets replayed by people who
  // already know it - and by people who dismissed something on the way past
  // and then wanted it. Every explanation the player has SEEN is listed here
  // with its full text, so nothing is reachable exactly once.
  //
  // Only the seen ones (task 96). Listing all 27 in full showed a guest every
  // future system in one wall - the opposite of introducing each one when the
  // player reaches it. The unseen remainder is a count, never a title or body.
  const explanations = $derived(
    // Modul: BOTH reactive tiers. An objective the player dismissed is as
    // unreachable afterwards as a discovery they dismissed, so leaving tier
    // three out of this list would make it the one thing in the game that can
    // be lost by clicking "Got it" once.
    [...DISCOVERY_MOMENTS, ...ALL_OBJECTIVES].map((moment) => ({
      ...moment,
      seen: $seenExplanations.has(moment.id),
    })),
  );
  const seenExplanationList = $derived(explanations.filter((e) => e.seen));
  const seenCount = $derived(seenExplanationList.length);
  const lockedCount = $derived(explanations.length - seenCount);
  let showSeenExplanations = $state(false);

  const clipNames = Object.keys(CLIPS) as ClipName[];

  // ---------------------------------------------------------------------------
  // Admin / Dev Settings
  // ---------------------------------------------------------------------------

  const adminQuery = createQuery(() => ({
    queryKey: ['adminStatus'],
    queryFn: fetchAdminStatus,
    retry: false // don't retry 403s
  }));

  const isAdmin = $derived(adminQuery.data?.isAdmin === true);
  let devTheme = $state<DevThemeOverride>(devThemeOverride());
  const devThemeVisible = $derived(import.meta.env.DEV || isAdmin || devThemeUnlocked());
  let devProfanity = $state(true);
  $effect(() => {
    if (adminQuery.data !== undefined) {
      devProfanity = adminQuery.data.profanityEnabled;
    }
  });

  let devAnnounceMsg = $state('');
  let devBanUsername = $state('');
  let devMailUsername = $state('');
  let devMailItem = $state('');
  let devMailQty = $state(1);
  let devMailGold = $state(0);
  let devMailMsg = $state('');
  let devMailDiamonds = $state(0);
  let devMailTitle = $state('');
  let devMailEmail = $state(false);
  let devMailSubject = $state('');
  
  async function toggleProfanity() {
    devProfanity = !devProfanity;
    await adminToggleProfanity(devProfanity);
    pushLocalNotice('Profanity filter ' + (devProfanity ? 'enabled' : 'disabled'), 'info');
  }

  async function doAnnounce() {
    if (!devAnnounceMsg) return;
    await adminAnnounce(devAnnounceMsg);
    devAnnounceMsg = '';
    pushLocalNotice('Announcement sent!', 'info');
  }

  async function doBan() {
    if (!devBanUsername) return;
    await adminBan(devBanUsername);
    devBanUsername = '';
    pushLocalNotice('Player banned.', 'info');
  }

  async function doUnban() {
    if (!devBanUsername) return;
    await adminUnban(devBanUsername);
    devBanUsername = '';
    pushLocalNotice('Player unbanned.', 'info');
  }

  async function doMail() {
    let result;
    try {
      result = await adminSendMail({
        TargetUsername: devMailUsername || null,
        BaseItemId: devMailItem || null,
        QualityTier: 0,
        Quantity: devMailQty,
        Gold: devMailGold,
        Diamonds: devMailDiamonds,
        TitleSlug: devMailTitle.trim() || null,
        SenderName: 'Dev',
        MessageText: devMailMsg || null,
        SendEmail: devMailEmail,
        EmailSubject: devMailSubject || null
      });
    } catch {
      // 400: diamonds/title with no named recipient, or an unknown title slug.
      // 404: a name that matches no player - then NOTHING was sent.
      pushLocalNotice('Mail refused - check the names and the title slug. Nothing was sent.', 'error');
      return;
    }
    devMailUsername = '';
    devMailItem = '';
    devMailQty = 1;
    devMailGold = 0;
    devMailMsg = '';
    devMailDiamonds = 0;
    devMailTitle = '';
    devMailEmail = false;
    devMailSubject = '';
    pushLocalNotice(
      `Admin mail sent to ${result?.Mailed ?? '?'} player(s)` + (result?.Emailed ? `, ${result.Emailed} email(s).` : '.'),
      'info'
    );
  }

  // ---------------------------------------------------------------------------
  // Support
  // ---------------------------------------------------------------------------

  let supportMessage = $state('');
  let supportSent = $state(false);
  let showTrace = $state(false);

  /**
   * The diagnostic bundle. Deliberately assembled from things this client
   * already knows rather than scraping the page: connection phase, the last
   * few command result codes, and the player's own id. Nothing else in this
   * app has a legitimate reason to appear in a support log.
   */
  function buildTrace(): string {
    const lines = [
      `player=${snap?.PlayerId ?? 'unknown'}`,
      `phase=${$connectionStatus.phase} attempt=${$connectionStatus.attempt}`,
      `epoch=${connection.currentEpoch}`,
      `agent=${navigator.userAgent}`,
      `language=${$language}`,
      '--- recent command results ---',
      ...$commandResults.slice(-8).map((entry) => `code=${entry.code} tick=${entry.tick}`),
      '--- message ---',
      supportMessage,
    ];
    return scrubTrace(lines.join('\n'));
  }

  const tracePreview = $derived(buildTrace());

  async function sendSupport() {
    try {
      await submitSupportTicket(buildTrace());
      supportSent = true;
      // Modul: the handler logs the message as one `[support]` line and
      // returns 200. It does not store a ticket or assign an id, so this must
      // not promise a reply - only that it arrived where it can be read.
      pushLocalNotice('Sent. Thank you - the developer reads these.', 'info');
    } catch {
      pushLocalNotice('Could not reach the server.', 'error');
    }
  }

  // ---------------------------------------------------------------------------
  // Account erasure
  // ---------------------------------------------------------------------------

  let purgeConfirmation = $state('');
  const PURGE_PHRASE = 'DELETE MY ACCOUNT';
  const purgeArmed = $derived(purgeConfirmation.trim() === PURGE_PHRASE);

  function purge() {
    if (!purgeArmed || !snap) return;

    const outcome = triggerGdprPurge(snap.PlayerId, connection.currentEpoch);
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');

    // Modul: BOTH OUTCOMES LOOK IDENTICAL FROM HERE.
    //
    // A successful purge ends with TerminateSessionForSecurity. So does a
    // REJECTED one - the interlock hash is checked for exact equality against
    // the server's current epoch, and a checkpoint flush landing between the
    // last state update and this command makes it stale. There is no result
    // code either way and no way to produce one from the client side.
    //
    // Saying so is the only honest thing available.
    pushLocalNotice(
      'Request sent. You will be disconnected either way - sign in again to see whether the account is gone.',
      'info',
    );
  }
</script>

<!-- Modul: TASK 96. One column of separate panels, Account first, every other
     panel closed until asked for. Sign out was the last panel of a 7,417 px
     page, and on a phone it is the ONLY sign-out (the header drops it), so it
     sits in the first viewport now and is never folded away. -->
<div class="settings">
  <section class="panel account" data-testid="settings-account">
    <div class="account-row">
      <div class="account-text">
        <h2>Account</h2>
        <p class="dim small">Your characters keep their jobs while you are away.</p>
      </div>
      <button class="signout" onclick={requestSignOut}>Sign out</button>
    </div>
  </section>

  {#if canClaimGuest}
    <!-- Modul: N4. First, because a guest who has not seen it can lose the
         whole game with this browser's storage. -->
    <SettingsFold id="keepGame" title="Keep your game" summary="Playing as a guest" bind:open={panels.keepGame}>
      <GuestClaimForm />
    </SettingsFold>
  {/if}

  <!-- Modul: APPEARANCE (owner, 2026-10-28). Both choices live on this device
       (appearance.ts); the event itself, its shop and its currency do not
       change - only the colours. -->
  <SettingsFold
    id="appearance"
    title="Appearance"
    summary={SCHEME_LABELS[$schemeChoice] + ($seasonalLook === 'off' ? ' · no event look' : '')}
    bind:open={panels.appearance}
  >
    <h3>Colours</h3>
    <div class="choices" role="radiogroup" aria-label="Colour scheme" data-testid="settings-scheme">
      {#each Object.entries(SCHEME_LABELS) as [value, label] (value)}
        <label class="check">
          <input
            type="radio"
            name="scheme"
            {value}
            checked={$schemeChoice === value}
            onchange={() => setSchemeChoice(value as keyof typeof SCHEME_LABELS)}
          />
          {label}
        </label>
      {/each}
    </div>

    <h3>Seasonal events</h3>
    <label class="check">
      <input
        type="checkbox"
        data-testid="settings-seasonal-look"
        checked={$seasonalLook === 'auto'}
        onchange={(e) => setSeasonalLook(e.currentTarget.checked ? 'auto' : 'off')}
      />
      Dress the game for a running event (its colours and decorations)
    </label>
    <p class="dim small">
      Off keeps the ordinary colours during an event. The event shop and its
      currency stay either way.
    </p>
  </SettingsFold>

  <SettingsFold id="language" title="Language" summary={currentLanguageName} bind:open={panels.language}>
    <p class="dim small">
      Most of the game is still in English. Where a line has no translation
      yet, it is shown in English.
    </p>

    <div class="langs">
      {#each LANGUAGES as lang}
        <button
          class:active={$language === lang.code}
          aria-pressed={$language === lang.code}
          onclick={() => pickLanguage(lang.code, lang.wireId)}
        >
          {lang.name}
          {#if lang.code !== 'En'}
            <span class="dim tiny">partially translated</span>
          {/if}
        </button>
      {/each}
    </div>
  </SettingsFold>

  <SettingsFold id="sound" title="Sound & music" summary={$muted ? 'Muted' : ''} bind:open={panels.sound}>
    <p class="dim small">
      Sound effects and music have their own volume, and both start quiet.
    </p>

    <label class="check">
      <input type="checkbox" bind:checked={$muted} />
      Mute
    </label>

    <label class="check">
      <input type="checkbox" bind:checked={$hapticsEnabled} />
      {$t('SettingsHaptics')}
    </label>

    <label>
      Sound effects - attacks, buttons, announcements
      <input type="range" min="0" max="1" step="0.05" bind:value={$volume} disabled={$muted} data-testid="sfx-volume" />
    </label>

    <label>
      Music
      <input type="range" min="0" max="1" step="0.05" bind:value={$musicVolume} disabled={$muted} data-testid="music-volume" />
    </label>

    <h3>Music</h3>
    {#if $nowPlaying}
      <p class="dim small">Now playing: <strong>{$nowPlaying.Title}</strong></p>
    {/if}
    <div class="music-mode" role="radiogroup" aria-label="How the music plays">
      <label class="check">
        <input type="radio" name="music-mode" value="cycle" bind:group={$musicMode} />
        Play the ticked songs in turn
      </label>
      <label class="check">
        <input type="radio" name="music-mode" value="one" bind:group={$musicMode} />
        Repeat one song
      </label>
    </div>
    <ul class="tracks" data-testid="music-tracks">
      {#each $musicTracks as track (track.File)}
        <li>
          {#if $musicMode === 'cycle'}
            <label class="check">
              <input
                type="checkbox"
                checked={!$musicExcluded.includes(track.File)}
                onchange={(e) => toggleInCycle(track.File, (e.currentTarget as HTMLInputElement).checked)}
              />
              {track.Title}
            </label>
          {:else}
            <label class="check">
              <input type="radio" name="music-one" value={track.File} bind:group={$musicOneTrack} />
              {track.Title}
            </label>
          {/if}
          <button class="tiny-btn" onclick={() => playNow(track.File)} aria-label="Play {track.Title} now">Play</button>
        </li>
      {:else}
        <li class="dim small">The music is loading.</li>
      {/each}
    </ul>

    <!-- Browsers refuse to start an AudioContext before a user gesture, so
         audio is armed by a button rather than at load - starting early gives
         a suspended context that silently plays nothing. -->
    <button onclick={enableAudio}>Enable and preload sound</button>
  </SettingsFold>

  <SettingsFold
    id="notify"
    title="Notifications & email"
    summary={emailConsent ? 'Email on' : ''}
    bind:open={panels.notify}
  >
    <h3>On this device</h3>
    <p class="dim small">
      One notification when your characters have stopped earning and there is
      progress waiting.
    </p>
    {#if pushBlocked}
      <p class="dim small">{pushBlocked}</p>
    {:else}
      <button disabled={pushBusy} onclick={turnOnNotifications}>
        {pushBusy ? 'Asking your device...' : 'Turn on notifications'}
      </button>
      <p class="dim small">
        Your device asks once. If you say no, FolkIdle cannot ask again - you
        would have to turn them on in your device settings.
      </p>
    {/if}
    {#if pushMessage}
      <p class="small">{pushMessage}</p>
    {/if}

    {#if !reminderBlocked}
      <button disabled={reminderBusy} onclick={turnOnReminder}>
        {$t('SettingsRestingReminder')}
      </button>
    {/if}
    {#if reminderMessage}
      <p class="small">{reminderMessage}</p>
    {/if}

    <h3>Email</h3>
    <p class="dim small">
      FolkIdle simulates 12 hours of work while you are away. We can email you
      once when that runs out, so you know your characters have stopped earning
      and there is progress waiting to be collected.
    </p>
    {#if emailAddressOnAccount}
      <label class="row">
        <input
          type="checkbox"
          checked={emailConsent}
          disabled={emailBusy}
          onchange={(e) => toggleEmailConsent(e.currentTarget.checked)}
        />
        <span>Email me when my offline progress has stopped</span>
      </label>
      <p class="dim small">
        One message per absence, never more. You can turn this off here at any
        time, and we will not email you about anything else.
      </p>
    {:else}
      <p class="dim small">
        This needs an account with an email address - a guest session has none.
        Sign up with an email to turn it on.
      </p>
    {/if}
    {#if emailError}
      <p class="small error">{emailError}</p>
    {/if}
  </SettingsFold>

  <!-- Modul: AUTO-SALVAGE MOVED TO THE CHEST (task 81). It grew per-region
       rules there, and one setting edited from two screens would be two
       copies of one truth. This panel keeps the old address findable. -->
  <SettingsFold id="gameplay" title="Gameplay" summary="Auto-salvage" bind:open={panels.gameplay}>
    <p class="dim small">
      Selling junk drops the moment they land lives in the Chest, under
      "Auto-sell rules", where it can be set per region.
    </p>
    <button onclick={() => requestScreen('chest')}>Open the Chest</button>
  </SettingsFold>

  <SettingsFold id="access" title="Accessibility" bind:open={panels.access}>
    <p class="dim small">
      Animations respect your system's reduced-motion setting: floating damage
      numbers and the rarity glow both stop moving when it is on. Bars carry
      their real numbers as text rather than colour alone.
    </p>
  </SettingsFold>

  <SettingsFold
    id="tutorial"
    title="Tutorial & explanations"
    summary="{seenCount}/{explanations.length} seen"
    bind:open={panels.tutorial}
  >
    <!-- Modul: the three states became two, because the third was a fiction.
         "Not started - it arms automatically on a brand-new account" described
         a machine that armed off IsFreshAccount and then never advanced. The
         steps are read from the player's own state now, so there is nothing to
         start: either the three things are done or they are not. -->
    {#if $tutorialPrompt}
      <p class="active">
        {$tutorialPrompt.index} / {$tutorialPrompt.total} &middot; {$tutorialPrompt.title}
      </p>
      <p class="dim small">{$tutorialPrompt.body}</p>
      <button onclick={skip}>Hide the tutorial</button>
    {:else}
      <p class="dim small">
        Nothing outstanding - you have fought, dressed and stocked the larder.
      </p>
      {#if $onboardingDismissed}
        <button onclick={showAgain}>Turn onboarding back on</button>
      {:else}
        <button onclick={skip}>Skip onboarding</button>
      {/if}
    {/if}

    <h3>Explanations</h3>
    <p class="dim small">
      Each one is shown once, the first time you reach the system it describes.
    </p>
    <button
      class="disclosure"
      aria-expanded={showSeenExplanations}
      aria-controls="seen-explanations"
      onclick={() => (showSeenExplanations = !showSeenExplanations)}
      data-testid="explanations-toggle"
    >
      {showSeenExplanations ? '▾' : '▸'} {seenCount} of {explanations.length} seen
    </button>
    {#if showSeenExplanations}
      <div id="seen-explanations">
        {#if seenCount > 0}
          <ul class="explanations">
            {#each seenExplanationList as moment (moment.id)}
              <li>
                <div class="ex-head">
                  <strong>{moment.title}</strong>
                  <span class="dim tiny">{moment.system}</span>
                  <button class="tiny-btn" onclick={() => forgetSeen(moment.id)}>Show again</button>
                </div>
                <p class="dim small">{moment.body}</p>
              </li>
            {/each}
          </ul>
        {/if}
        {#if lockedCount > 0}
          <p class="dim small" data-testid="explanations-locked" data-count={lockedCount}>
            {seenCount === 0 ? `${lockedCount} unlock` : `${lockedCount} more unlock`} as you play.
          </p>
        {/if}
        {#if seenCount > 0}
          <ConfirmButton
            label="Reset all explanations"
            confirmLabel="Show all of them again?"
            danger={false}
            onConfirm={forgetAllSeen}
          />
        {/if}
      </div>
    {/if}
  </SettingsFold>

  <SettingsFold id="support" title="Support · About · Delete account" bind:open={panels.support}>
    <h3>Support</h3>
    <p class="dim small">
      Sends a short diagnostic bundle with your message. Bearer tokens, email
      addresses and long opaque ids are stripped in your browser before
      anything is sent - a reduction of risk rather than a guarantee, so do not
      paste anything private into the box.
    </p>

    <label>
      What went wrong
      <textarea rows="4" bind:value={supportMessage}></textarea>
    </label>

    <!-- {#if}, not <details>: see SettingsFold - a closed <details> is not
         trusted to hide its content in this client. -->
    <button
      class="disclosure"
      aria-expanded={showTrace}
      aria-controls="support-trace"
      onclick={() => (showTrace = !showTrace)}
    >
      {showTrace ? '▾' : '▸'} See exactly what will be sent
    </button>
    {#if showTrace}
      <pre id="support-trace">{tracePreview}</pre>
    {/if}

    <div class="send-row">
      <button disabled={supportMessage.trim().length === 0} onclick={sendSupport}>
        Send
      </button>
      <DisabledReason text={supportMessage.trim().length === 0 ? 'Write what went wrong first.' : ''} />
    </div>

    {#if supportSent}
      <p class="dim tiny">
        Sent. The developer reads every message, but cannot answer you inside
        the game yet - if you want a reply, include a way to reach you.
      </p>
    {/if}

    <!-- Modul: WHICH BUILD IS THIS. There was no version anywhere in the client,
         which made a bug report untraceable to a release and made "what's new"
         impossible to key off. The build id is the second half: it changes on
         every deploy even when the version does not, so it is what tells a
         support conversation whether somebody is on a stale tab. -->
    <h3>About</h3>
    <p class="version">
      FolkIdle <strong>{APP_VERSION}</strong>
      <span class="dim tiny">build {BUILD_ID}</span>
      {#if bundleVersion}<span class="dim tiny">bundle {bundleVersion}</span>{/if}
    </p>
    <p class="dim tiny">
      Quote these in a bug report &mdash; they say exactly which version you
      were playing.
    </p>
    <button onclick={showNotesAgain}>What&rsquo;s new in this version</button>

    <!-- The one part of this screen that can destroy something. Bordered in
         the danger colour AND separated by its own heading and a typed
         confirmation - colour is the last of the three signals, not the only
         one. -->
    <div class="danger-box">
      <h3>Delete this account</h3>

      <p class="warn">
        <strong>This cannot be undone.</strong> Every character, item, guild
        membership and purchase is erased permanently.
      </p>

      <p class="dim small">
        Type <code>{PURGE_PHRASE}</code> below to enable the button.
      </p>

      <label>
        Confirmation
        <input type="text" bind:value={purgeConfirmation} placeholder={PURGE_PHRASE} />
      </label>

      <button class="destructive" disabled={!purgeArmed || !snap} onclick={purge}>
        Permanently delete
      </button>

      <p class="dim tiny">
        You will be disconnected whether or not it succeeds - the server ends the
        session either way and sends no result code. Signing in again is the only
        way to find out which happened.
      </p>
    </div>
  </SettingsFold>

  <!-- Modul: DEVELOPER CONTENT IS ADMIN-ONLY (task 96). The raw translation
       keys, the 30-key coverage figures, the cue ids and the session numbers
       were all on the player's page; they help the person building the game
       and mean nothing to the person playing it. -->
  {#if devThemeVisible}
    <!-- The theme override (eventTheme.ts): dev builds, admins, or a session
         opened with ?devTheme=. Colour only; the event itself is the wire's. -->
    <SettingsFold id="devTheme" title="Developer: event theme" bind:open={panels.devTheme}>
      <p class="dim small">
        Wear an event's look on this device whatever the server says - for fixing the theme out of season.
        Only the colours and decorations change.
      </p>
      <div class="radio-row" role="radiogroup" aria-label="Event theme override">
        {#each [['', 'Follow the server'], ['yule', 'Yule'], ['samhain', 'Samhain'], ['off', 'No event']] as [value, label] (value)}
          <label class="check">
            <input
              type="radio"
              name="dev-theme"
              data-testid={`settings-dev-theme-${value || 'server'}`}
              checked={(devTheme ?? '') === value}
              onchange={() => { setDevThemeOverride((value || null) as DevThemeOverride); devTheme = devThemeOverride(); }}
            />
            {label}
          </label>
        {/each}
      </div>
    </SettingsFold>
  {/if}

  {#if isAdmin}
    <SettingsFold id="dev" title="Developer (admin only)" bind:open={panels.dev}>
      <p class="dim small">These are visible only to admins.</p>

      <div class="admin-grid">
        <div class="admin-card">
          <h3>Translations</h3>
          {#if $translations.size > 0}
            <ul class="samples">
              {#each LANGUAGES as lang}
                <li><span>{lang.name}</span> <span class="dim tiny">{coverage(lang.code)}/{$translations.size} keys</span></li>
              {/each}
            </ul>
            <ul class="samples">
              <li><span class="dim tiny">EventNone</span> {$t('EventNone')}</li>
              <li><span class="dim tiny">ActiveEventPrefix</span> {$t('ActiveEventPrefix')}</li>
            </ul>
            <p class="dim tiny">
              The table holds {$translations.size} keys - event names and a handful
              of labels. The rest of the client is English only.
            </p>
          {:else}
            <p class="dim small">The translation table has not loaded.</p>
          {/if}
        </div>

        <div class="admin-card">
          <h3>Test a cue</h3>
          <div class="clips">
            {#each clipNames as name}
              <button class="tiny-btn" onclick={() => testSound(name)}>{name}</button>
            {/each}
          </div>
        </div>

        {#if snap}
          <div class="admin-card">
            <h3>Session</h3>
            <dl class="stats">
              <div><dt>Player</dt><dd>#{snap.PlayerId}</dd></div>
              <div>
                <dt>Last save</dt>
                <!-- TicksSinceLastFlush / 10 is exactly the whole-second age of the
                     last successful save - the save-trust indicator's whole point. -->
                <dd>{(snap.TicksSinceLastFlush / 10).toFixed(0)}s ago</dd>
              </div>
            </dl>
          </div>
        {/if}

        <!-- Modul: the Season card (pause, move the end, END SEASON) was
             removed 2026-10-14 with seasons themselves: a run ends with its
             own player's rebirth and nothing can roll the roster over. -->
        <div class="admin-card">
          <h3>Global profanity filter</h3>
          <button onclick={toggleProfanity} class:active={devProfanity}>
            {devProfanity ? 'Enabled (ON)' : 'Disabled (OFF)'}
          </button>
        </div>

        <div class="admin-card">
          <h3>Announcement</h3>
          <div class="flex-row">
            <input type="text" bind:value={devAnnounceMsg} placeholder="Message to all players..." />
            <button onclick={doAnnounce}>Broadcast</button>
          </div>
        </div>

        <div class="admin-card">
          <h3>Ban / unban player</h3>
          <div class="flex-row">
            <input type="text" bind:value={devBanUsername} placeholder="Player username..." />
            <button class="destructive" onclick={doBan}>Ban</button>
            <button onclick={doUnban}>Unban</button>
          </div>
        </div>

        <div class="admin-card wide">
          <h3>Admin mailer</h3>
          <p class="dim tiny">
            Several names separated by commas. Leave it empty to send to ALL players (not allowed with diamonds or a
            title). A misspelt name sends nothing.
          </p>
          <div class="form-grid">
            <input type="text" bind:value={devMailUsername} placeholder="Usernames, comma-separated (empty = ALL)" />
            <ItemIdPicker bind:value={devMailItem} placeholder="Search item (name or base id)" />
            <input type="number" bind:value={devMailQty} placeholder="Quantity" />
            <input type="number" bind:value={devMailGold} placeholder="Gold amount" />
            <input type="number" bind:value={devMailDiamonds} placeholder="Diamonds" />
            <input type="text" bind:value={devMailTitle} placeholder="Title slug (betatester, dev)" />
            <input type="text" bind:value={devMailMsg} placeholder="Text message (optional)" class="span-all" />
            <label class="span-all"><input type="checkbox" bind:checked={devMailEmail} /> Also send the message by email</label>
            {#if devMailEmail}
              <input type="text" bind:value={devMailSubject} placeholder="Email subject" class="span-all" />
            {/if}
            <button onclick={doMail} class="span-all">Send mail</button>
          </div>
        </div>
      </div>
    </SettingsFold>
  {/if}
</div>

<style>
  /* Modul: ONE COLUMN at every width (task 96). Four auto-fit columns of very
     unequal height left most of a desktop empty beside one tall panel, and
     closed panels of one header each read best as a list. */
  .settings {
    display: grid;
    gap: 0.75rem;
    padding: 1rem;
    max-width: 46rem;
    margin: 0 auto;
    align-items: start;
  }

  .panel {
    padding: 0.7rem;
  }

  .account-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .account-text {
    flex: 1 1 12rem;
  }

  .account-text .small {
    margin: 0;
  }

  .signout {
    flex-shrink: 0;
  }

  /* Modul: ONE HEADING STYLE. Panel titles are h2 here and in SettingsFold at
     the same size; anything inside a panel is an h3 in the same face, one
     step down. The old uppercase dim h3 doubled as a panel title inside the
     "Tutorial" panel, which is how the page came to have two. */
  h2 {
    margin: 0 0 0.35rem;
    font-size: 1.05rem;
  }

  h3 {
    margin: 1rem 0 0.35rem;
    font-size: 0.9rem;
  }

  .small {
    font-size: 0.8rem;
    margin: 0 0 0.7rem;
  }

  .error {
    color: var(--danger-text);
  }

  .active {
    color: var(--good);
    font-size: 0.88rem;
    margin: 0 0 0.6rem;
  }

  .tracks {
    list-style: none;
    margin: 0.25rem 0 0.75rem;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }

  .tracks li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .choices,
  .music-mode {
    display: grid;
    gap: 0.15rem;
  }

  .version {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .langs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .langs button {
    display: grid;
    gap: 0.1rem;
    font-size: 0.85rem;
  }

  .langs button.active {
    border-color: var(--accent);
    color: var(--accent);
  }

  .samples {
    list-style: none;
    margin: 0 0 0.4rem;
    padding: 0;
    display: grid;
    gap: 0.2rem;
    font-size: 0.85rem;
  }

  .samples li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.4rem;
  }

  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.8rem;
    color: var(--text-dim);
    margin-bottom: 0.6rem;
  }

  label.check,
  label.row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  label.check input,
  label.row input {
    width: auto;
    flex-shrink: 0;
  }

  input[type='range'] {
    width: 100%;
  }

  .clips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  /* A text-styled toggle for a disclosure inside a panel. */
  .disclosure {
    display: block;
    margin: 0 0 0.6rem;
    background: none;
    border: none;
    box-shadow: none;
    padding: 0.3rem 0;
    font-size: 0.82rem;
    color: var(--text-dim);
    text-align: left;
    cursor: pointer;
  }

  /* Modul: wraps rather than truncates. The guild buff tiers on the Guild
     screen were cropped by a row that assumed it had the width, and this list
     is the same shape - a label, a tag and a button on one line. */
  .explanations {
    list-style: none;
    margin: 0 0 0.6rem;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }

  .explanations li {
    border-top: 1px solid var(--border);
    padding-top: 0.4rem;
  }

  .ex-head {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .explanations p {
    margin: 0.15rem 0 0;
    overflow-wrap: anywhere;
  }

  .send-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-bottom: 0.6rem;
  }

  .send-row button {
    flex-shrink: 0;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
    margin: 0;
  }

  .stats div {
    display: grid;
    gap: 0.1rem;
  }

  dt {
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  dd {
    margin: 0;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .danger-box {
    margin-top: 1.2rem;
    padding: 0.7rem;
    border: 1px solid var(--danger);
    border-radius: var(--radius);
  }

  .danger-box h3 {
    margin-top: 0;
  }

  .warn {
    font-size: 0.85rem;
    color: var(--danger-text);
    margin: 0 0 0.6rem;
  }

  .destructive:not(:disabled) {
    border-color: var(--danger);
    color: var(--danger-text);
  }

  textarea,
  input[type='text'] {
    font: inherit;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.4rem 0.5rem;
    width: 100%;
    resize: vertical;
  }

  code {
    background: var(--bg-raised);
    padding: 0.05rem 0.3rem;
    border-radius: 4px;
    font-size: 0.85em;
  }

  pre {
    margin: 0 0 0.7rem;
    padding: 0.5rem;
    background: var(--bg-raised);
    border-radius: var(--radius);
    font-size: var(--fs-xs);
    max-height: 12rem;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-all;
  }

  /* Modul: min(300px, 100%), not a bare 300px. A 300px track minimum inside
     a panel on a 360px phone is wider than the panel's content box, and the
     admin grid ran off the side of the screen (task 96). */
  .admin-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    gap: 0.75rem;
  }

  .admin-card {
    background: var(--tint-hover);
    padding: 0.75rem;
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
  }

  .admin-card.wide,
  .span-all {
    grid-column: 1 / -1;
  }

  .admin-card h3 {
    margin: 0;
  }

  .flex-row {
    display: flex;
    gap: 0.5rem;
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .flex-row input,
  .form-grid input {
    min-width: 0;
  }

  @media (max-width: 40rem) {
    .settings {
      padding: 0.6rem;
      gap: 0.6rem;
    }
    .flex-row {
      flex-direction: column;
    }
    .form-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
