namespace FolkIdle.Server.Models
{
    public class PlayerRecord
    {
        public long Id { get; set; }
        public int CurrentLevel { get; set; }
        public long CurrentXp { get; set; }
        public int SelectedLineageId { get; set; }
        public System.Guid PlayerGuid { get; set; }
        public System.Guid AuthenticatorToken { get; set; }

        // Modul: device-ID login identity, resolved by AuthenticationEngine.
        // LoginOrProvisionAsync at /api/v1/auth/login. Null for any row
        // created before this existed (DbSeeder rows, pre-JWT test fixtures).
        // Nothing reads this outside the login flow itself - PlayerGuid
        // remains the AccountId used everywhere else (AccountSecurityQuotas,
        // JWT claims, purchase/refund webhooks).
        //
        // Modul: Email/Password Auth. Also doubles as the "remember this
        // device" anchor for the email-authenticated flow below - Register/
        // LoginWithEmailAsync both bind the caller's current DeviceId onto
        // the row they resolve, so a later app launch from the same device
        // can silently re-authenticate via TryLoginByDeviceIdAsync (a
        // read-only lookup, unlike LoginOrProvisionAsync which still
        // auto-provisions a brand new anonymous account for any unseen
        // device - that legacy anonymous-play path is left untouched for
        // its existing callers).
        public string? DeviceId { get; set; }

        // Modul: Email/Password Auth. The real login identity for accounts
        // created through Register - unique (case-insensitive, normalized
        // to lowercase before every write/lookup so "A@b.com" and "a@b.com"
        // collide as the same account). Null for device-only/OAuth-only
        // accounts that never registered with email+password.
        public string? Email { get; set; }

        // Modul: Email/Password Auth. Player-chosen display handle, unique,
        // set once at registration. Distinct from DeviceId/Email (neither
        // of which is fit to show other players) - not yet wired into
        // chat/leaderboard display (those still show PlayerId-derived
        // names), left for a follow-up pass.
        public string? Username { get; set; }

        // Modul: Email/Password Auth. PBKDF2-HMACSHA256 password hash in
        // "{iterations}.{saltBase64}.{hashBase64}" form (see
        // PasswordHasher) - never a plaintext or reversibly-encrypted
        // password. Null for device-only/OAuth-only accounts.
        public string? PasswordHash { get; set; }

        // Modul: the JWT's `nonce` claim is checked against this on every
        // authenticated request. Null means no revocation event has ever
        // happened for this account - every token validates as it did before
        // this column existed, so deploying this migration does not force
        // every already-logged-in player to sign in again. See
        // AuthenticationEngine.BumpSessionNonceAsync and
        // NetworkBroadcastSystem.IsNonceCurrentAsync.
        public string? CurrentSessionNonce { get; set; }

        // Modul: OAuth account binding. ProviderType 0 means "not linked to
        // any external provider" - ExternalProviderId is null in that case,
        // matching DeviceId's existing convention for this same unique-
        // index-with-many-NULLs shape (Postgres treats NULL as distinct from
        // every other NULL, so unlinked rows never collide with each other).
        // Linking is irreversible by design (see AuthenticationEngine.
        // LinkOAuthAccountAsync) - once set, these two fields are never
        // cleared back to their unlinked state.
        public int ProviderType { get; set; }
        public string? ExternalProviderId { get; set; }

        public long LastLogoutTimestamp { get; set; }

        // Modul: OPT-IN, AND FALSE IS THE ONLY SAFE DEFAULT.
        //
        // Nothing may be emailed to a player who has not asked for it, so this
        // starts false for every existing account and every new one - the
        // migration that adds it does NOT backfill true, and a player who never
        // opens Settings is never written to. Toggled from Settings through
        // /api/v1/player/email-consent.
        //
        // Password resets are unaffected and deliberately do not consult this:
        // that mail is a reply to an action the account owner just took, not a
        // notification we decided to send.
        public bool EmailNotificationsConsented { get; set; }

        /// <summary>
        /// Which onboarding explanations this player has already been shown.
        /// A JSON array of string ids, or NULL for an account that has never
        /// been taught anything on any device.
        /// </summary>
        /// <remarks>
        /// Modul: THIS USED TO LIVE ONLY IN localStorage, AND THE PRICE OF THAT
        /// WENT UP.
        ///
        /// `tutorialSeen.ts` says outright that the server was rejected on
        /// price: one wire field and a migration to carry "has this person read
        /// a sentence", whose worst failure is being told something you already
        /// know, once. That was a fair trade when onboarding was three steps.
        /// It is now three tiers and twenty-six explanations, and the failure is
        /// no longer "once" - it is a returning player picking up a phone and
        /// being taught the whole game again.
        ///
        /// NULL IS NOT AN EMPTY SET, and the distinction is the whole reason
        /// this is nullable. Empty means "taught nothing yet, teach everything
        /// as it arrives"; null means "never baselined", which is the signal the
        /// client uses to mark everything ALREADY TRUE as seen rather than
        /// queueing seventeen explanations at a veteran. Defaulting this to
        /// '[]' would bury exactly the player it is meant to protect.
        ///
        /// A column rather than a table: it is one small list per account, read
        /// once at sign-in and written rarely, and a row per explanation would
        /// be twenty-six rows to answer one question. A column rather than a
        /// StateUpdatePacket field for the same reason /api/v1/player/metadata
        /// exists - this does not need a place in a 10 Hz packet.
        /// </remarks>
        public string? OnboardingSeenIds { get; set; }

        // The epoch second of the last "your offline progress has stopped"
        // mail. Compared against LastLogoutTimestamp rather than against now,
        // so each new absence is eligible exactly once and a player who stays
        // away for a week is told once rather than daily.
        public long OfflineCapEmailSentEpoch { get; set; }

        // Modul: THE CHEST HAD NO DRAIN, AND THAT IS WHAT MADE IT SLOW.
        //
        // CombatLootEngine rolls an equipment drop on 15% of kills and writes
        // one EquipmentInstances row per drop. Nothing anywhere removed one
        // except a player clicking Sell on a single item - so the table only
        // ever grew. Measured on the live database: one account at 17,836 rows,
        // ~50 hours of play, against 3 rows for a fresh account. That is a
        // 3.2 MB inventory snapshot, 17,836 JsonNode.Parse calls per fetch and
        // ~180,000 DOM nodes in a list box 26rem tall, and it made the game
        // visibly lag.
        //
        // The trap in it: the ONLY cleanup the game offered was that per-item
        // Sell button, on the very screen the volume had made unusable. The
        // player could not dig themselves out.
        //
        // This is the drain at the source. A drop at or below this quality tier
        // never becomes a row at all - it is sold on the way in and the player
        // is credited the same gold the chest would have paid (see
        // VillageChestEngine.ValueEquipment, one valuation shared, so salvaging
        // and selling can never become two economies).
        //
        // ZERO IS OFF, and zero is the default for every existing and new
        // account - quality tier 1 is a real item a new player wants, so the
        // safe default is to change nothing until the player asks. Opt-in, the
        // same reasoning as EmailNotificationsConsented above.
        //
        // Capped at AutoSalvageMaxTier when written (see the chest settings
        // route): a player who set this to 14 would silently salvage every
        // Legendary in the game, which is not a setting, it is a trap.
        public int AutoSalvageBelowTier { get; set; }

        // Modul: every gold coin this account has ever spent (task 79), and
        // what the Treasury deed pays on - it paid for HOLDING gold, which
        // told players to hoard in an economy that already under-spends.
        // Incremented only by Engine.GoldLedger, in raw SQL inside the spend's
        // own transaction, so it is never written from the payload; the
        // checkpoint only reads it. Starts at 0 for everyone: nothing recorded
        // spending before this column existed, and tiers already paid stay
        // paid.
        public long LifetimeGoldSpent { get; set; }

        // Modul: the chest's per-region auto-sell rules (task 81): one floor
        // for each region, four bits a region. A region's floor can only raise
        // AutoSalvageBelowTier above, never lower it. ChestSalvageRules owns the
        // layout, and nothing else should shift these bits. Zero means no region
        // rule, which is the default, the same opt-in as the field above.
        public int AutoSalvageRegionTiers { get; set; }

        // Modul: LastLoginTimestamp is the epoch second of the last password
        // sign-in - guild succession reads it as "still around". It used to be
        // the login reward's clock too; since 2026-11-15 the reward is claimed
        // by hand and keyed on LoginRewardClaimDay instead (see
        // DailyLoginRewardEngine). LoginStreakDays is the week day last
        // claimed, 0-7; a missed day pauses it rather than resetting it.
        public long LastLoginTimestamp { get; set; }
        public int LoginStreakDays { get; set; }

        /// <summary>UTC day number (epoch seconds / 86400) of the last login-week claim; 0 = never.</summary>
        public long LoginRewardClaimDay { get; set; }

        // Modul: THE LOGIN REWARD GROWS FOR THREE WEEKS (owner, 2026-10-13).
        // Every completed seven-day cycle, over the account's whole life - a
        // broken streak does not send it back to week one. See
        // DailyLoginRewardEngine. No longer scales the gold (that is minutes of
        // income now); kept as the count of finished weeks.
        public int LoginCyclesCompleted { get; set; }
        public long GuildId { get; set; }
        public int ActiveOffensivePotionId { get; set; }
        public int OffensivePotionDurationMs { get; set; }
        public int ActiveDefensivePotionId { get; set; }
        public int DefensivePotionDurationMs { get; set; }
        public int PremiumDiamonds { get; set; }
        // Modul: the seasonal event currency and its bookkeeping - see
        // TickStatePayload.EventCurrency. Written by the checkpoint, and by an
        // event shop purchase in the checkpoint queue (EventShopEngine).
        public int EventCurrency { get; set; }
        public int EventCurrencyEventId { get; set; }
        public int EventCurrencyDayKey { get; set; }
        public int EventCurrencyEarnedToday { get; set; }
        public bool Quarantine_Active { get; set; }
        public bool IsQuarantined { get; set; }

        // Modul: A TEST ACCOUNT (masterplan P0-4). Smoke guests, the dev
        // fixture and the owner's named test accounts were counted in every
        // funnel number and could sit on a paying leaderboard. True only when
        // a TRUSTED SERVER-SIDE path says so - `--seed-dev`, the configured
        // identity allowlist (TestIdentities) at registration and login, or
        // the operator's `--mark-test`. No packet, request body, header or
        // query parameter maps onto it: nothing on the wire names it, and a
        // test proves a registration carrying "IsTest" still gets false.
        // Gameplay ignores it; the funnel query and the leaderboards skip it.
        public bool IsTest { get; set; }
        public long LogicEpochCounter { get; set; }

        // Modul 16/21: persistent character attribute base values. Never
        // modified directly except by level-up growth (RaceAttributeGrowth) -
        // equipment/potion/age bonuses are applied on top of these at read time
        // in StatsCalculator, never folded back into the persisted base.
        public int BaseStrength { get; set; }
        public int BaseDexterity { get; set; }
        public int BaseConstitution { get; set; }
        public int BaseLuck { get; set; }

        // Modul 16/21: currently equipped gear. Null/0 means the slot is empty.
        // References EquipmentInstances.Id (informally called a "Guid" elsewhere
        // in this codebase, e.g. AffixRerollEngine.ExecuteRerollAsync, but it is
        // actually a long).
        // Modul: per-character equipment. EquippedWeaponId, EquippedArmorId
        // and EquippedLeggingsId moved to CharacterRecord and widened to six
        // slots there. They were account-wide, so all three of a player's
        // characters shared one weapon - impossible once more than one
        // character works at a time. See CharacterRecord for the full account.
        //
        // Anything that needs "is this item worn by ANYBODY on this account"
        // (market listing, forge fusion, mail, seasonal wipe) now asks
        // EquipmentSlotEngine.IsEquippedAnywhereAsync instead of reading these.

        // Modul: Deferred Part 5 Implementation, Part 2. Absolute
        // server-epoch expiry timestamps for the potion columns that
        // already exist above (ActiveOffensivePotionId etc.) plus the new
        // food buff pair. The legacy ms-countdown columns persisted a
        // buff frozen in place across logout; these epochs make buffs
        // expire in real server time instead - StateCheckpointManager
        // writes both on flush and hydrates from the epochs on load. Item
        // ids stay int (the payload's unmanaged id space, not varchar -
        // see ConsumableEngine's own doc comment).
        public long ActiveOffensivePotionExpiresEpoch { get; set; }
        public long ActiveDefensivePotionExpiresEpoch { get; set; }
        // The potions' third slot and the shelf (2026-10-31) - see
        // TickStatePayload.ActiveGatheringPotionId.
        public int ActiveGatheringPotionId { get; set; }
        public long ActiveGatheringPotionExpiresEpoch { get; set; }
        public int PotionShelf1ItemId { get; set; }
        public int PotionShelf1Count { get; set; }
        public int PotionShelf2ItemId { get; set; }
        public int PotionShelf2Count { get; set; }
        public int PotionShelf3ItemId { get; set; }
        public int PotionShelf3Count { get; set; }
        public byte PotionAutoDrinkMask { get; set; }

        // NO LONGER READ (2026-10-31 rework): the dungeons live in DungeonProgress,
        // one row per dungeon; AddDungeonProgress copied these into Kind 0 rows.
        // Drop them once production has run on that table for a while.
        // The equipment dungeon (2026-10-31): free tickets (2 a day, at most 4 -
        // a new row starts at 0 with day 0, so its first read tops it to 4;
        // topped up on read - DungeonEngine), the UTC day they were last topped
        // up, the highest stage cleared, and which stages' first clear has paid
        // (bit N = stage N).
        public int DungeonTickets { get; set; }
        public int DungeonTicketDay { get; set; }
        public int DungeonBestStage { get; set; }
        public int DungeonFirstClearMask { get; set; }
        public int ActiveFoodId { get; set; }
        public long ActiveFoodExpiresEpoch { get; set; }

        // Modul 13.4.3: set by MentorshipEngine when a mentee's contract is
        // terminated before its maturation threshold - while this is in the
        // future, character XP generation is reduced (see StatsCalculator
        // consumers of TickStatePayload.XpPenaltyExpiresEpoch). 0 means no
        // active penalty.
        public long XpPenaltyExpiresEpoch { get; set; }

        // Active Skill Tree: earned on level-up (see SimulationEngine.
        // ApplyBulkExperience), spent unlocking a skill (see
        // ActiveSkillEngine and the PlayerSkillUnlocks table, which records
        // WHICH skills were unlocked - this column only tracks the
        // remaining, unspent balance).
        public int AvailableSkillPoints { get; set; }

        // Modul: attribute points earned by levelling and not yet placed - see
        // TickStatePayload.UnspentAttributePoints. Backfilled by migration for
        // every character that levelled before the change, including the growth
        // the offline path never granted.
        public int UnspentAttributePoints { get; set; }

        // Modul: THE DELVE'S WEEKLY DIAMOND CEILING, and the week it belongs to.
        //
        // Two columns rather than a ledger table because the only question ever
        // asked is "how many this week" - a per-run history would be a second
        // source for a number the run itself already reports, and this game's
        // dominant bug class is two copies of one truth. The week key is
        // ISO-week * 100 + year % 100 (see DelveEngine.CurrentWeekKey); when it
        // does not match, the counter is zero and is rewritten, so no cron job
        // has to remember to reset anything.
        //
        // Written ONLY by DelveEngine, off the tick. The checkpoint does not
        // touch either column - one writer, the same rule the quarantine flags
        // are under.
        public int DelveDiamondsThisWeek { get; set; }
        public int DelveWeekKey { get; set; }

        // Modul: THE DELVE'S DAILY PULL (owner, 2026-11-20). The UTC day key
        // (DailyLoginRewardEngine.ToDateKey) of the day's free run and of the
        // day's first walk to the bottom (Gold chest + a ticket per gate). Same
        // single writer, DelveEngine.
        public int DelveFreeRunDayKey { get; set; }
        public int DelveBottomRewardDayKey { get; set; }

        // Modul: THE DEEP'S RECORDS (task 37). The deepest floor ever CLEARED,
        // and the deepest this week - which SHARES DelveWeekKey with the diamond
        // counter above. That sharing is the one subtle rule here: whichever of
        // the two is written first in a new week must reset BOTH weekly columns
        // and move the key, or a bank could zero a record set this week, or a
        // record could inherit last week's diamonds. DelveEngine.RollWeek is the
        // only place that rule lives. Same single writer as the columns above.
        //
        // DelveDeepestThisWeekAtUtc breaks ties on the weekly board: the earlier
        // record ranks first.
        public int DelveDeepestFloor { get; set; }

        // Modul: PERSONAL RECORDS (task 51) - see Domain/Progression/PersonalRecords.
        // BestHit and the five boss times are tick facts: the checkpoint merges
        // them in (max / fastest) and the login hydrates them. The three
        // BestDrop columns have ONE writer, the loot worker, after its commit -
        // the checkpoint never assigns them. A time of 0 means "never killed".
        public int BestHit { get; set; }
        public int BossBestKillTenthsR1 { get; set; }
        public int BossBestKillTenthsR2 { get; set; }
        public int BossBestKillTenthsR3 { get; set; }
        public int BossBestKillTenthsR4 { get; set; }
        public int BossBestKillTenthsR5 { get; set; }
        public int BestDropTier { get; set; }
        [System.ComponentModel.DataAnnotations.MaxLength(128)]
        public string? BestDropBaseId { get; set; }
        public System.DateTime? BestDropAtUtc { get; set; }
        public int DelveDeepestThisWeek { get; set; }
        public System.DateTime? DelveDeepestThisWeekAtUtc { get; set; }

        // Modul: THE WEEKLY SEED (task 61). Every Deep floor is the same for
        // everyone within an ISO week, so last week's best is the time a
        // player races. Carried over by DelveEngine.RollWeek - the same one
        // place the weekly columns turn over - and 0 when the last week the
        // player dived was not the week before this one.
        public int DelveDeepestLastWeek { get; set; }

        // Modul: WHAT THE DEEP HAS TAKEN, lifetime, in gold: every toll and
        // every lantern, added in the same transaction as the debit.
        //
        // Task 37's Phase 3 asks what share of income the Deep absorbs, and
        // until 2026-09-25 nothing recorded it. The tolls and lanterns came
        // straight off the chest row, EcoTelemetryEngine counted only guild
        // sinks and market fees as "consumed", and the week of live data would
        // have held depths and titles but no gold. EcoTelemetryEngine sums this
        // into TotalGoldConsumed now. DelveEngine is its only writer.
        public long DelveDeepGoldSpent { get; set; }

        /// <summary>
        /// The title the player shows, by TitleRegistry slug, or null. Set only
        /// through the title endpoint, which refuses a slug not in player_titles.
        /// </summary>
        [System.ComponentModel.DataAnnotations.MaxLength(32)]
        public string? ActiveTitleSlug { get; set; }

        // Modul: TASK 54 - the worn avatar and frame, by CosmeticRegistry id.
        // Null means the default: the player's own race portrait, and no
        // frame. Written ONLY by the cosmetics endpoints, which refuse an id
        // the player owns no row of; never by the checkpoint, and not on the
        // wire - other players' screens read it over REST.
        [System.ComponentModel.DataAnnotations.MaxLength(48)]
        public string? EquippedAvatarId { get; set; }

        [System.ComponentModel.DataAnnotations.MaxLength(48)]
        public string? EquippedFrameId { get; set; }

        // Modul: TASK 54 - how many level chests (one per 5 levels) have been
        // paid. The grant is idempotent against it: the worker pays
        // CurrentLevel / 5 minus this, under a row lock, and writes it in the
        // same transaction. It starts at 0 on every existing account, which IS
        // the backfill. CosmeticGrantEngine is its only writer.
        public int LevelChestsGranted { get; set; }

        // Modul: THE LEADERBOARD PAYOUT'S IDEMPOTENCY, in the same shape as the
        // Delve's two columns directly above - deliberately, because it is the
        // same problem and a second mechanism would be a second thing to get
        // wrong.
        //
        // LeaderboardPayoutWeekKey is DelveEngine.CurrentWeekKey for the week
        // this player was last paid for. The payout cron runs every few
        // minutes; what stops it paying the whole board over and over is that
        // this already equals the current week. It has to be a DURABLE column
        // and not a Redis marker: production runs Redis with `--save ""
        // --appendonly no`, so a marker there would vanish on every deploy and
        // the board would be paid again on the next tick.
        //
        // LeaderboardPayoutRank is kept so the mail the player receives can say
        // what they were paid FOR, and so a support question about a payout has
        // an answer that is not "read the logs".
        //
        // Written ONLY by LeaderboardPayoutEngine, off the tick - the same
        // single-writer rule the Delve columns and the quarantine flags are
        // under. The checkpoint does not touch either.
        public int LeaderboardPayoutWeekKey { get; set; }
        public int LeaderboardPayoutRank { get; set; }

        // Modul: RESPEC, which the three-ring tree made compulsory rather than
        // convenient.
        //
        // Ring 2 forks and taking one side LOCKS THE OTHER for the season. A
        // ninety-day season is far too long to live with a misclick, so there
        // has to be a way back - and a way back that is free and unlimited
        // would delete the exclusivity that is the only real choice in the
        // tree. One free respec a season, then a purchase.
        //
        // TWO COLUMNS, not one. The free one has to reset at the rollover
        // while granted ones do not, and folding them into a single "respecs
        // remaining" would lose which is which the first time a player buys
        // one and then the season turns over.
        public bool FreeRespecUsed { get; set; }

        /// <summary>
        /// Paid respecs bought and not yet spent. Incremented by the purchase
        /// flow, which does not exist yet - the gate ships first so it can be
        /// correct before money is involved, and so a payment provider is not
        /// on the critical path of a gameplay feature.
        /// </summary>
        public int PaidRespecGrants { get; set; }

        /// <summary>
        /// When the village arrival clock was last settled, as a unix epoch.
        ///
        /// Stored rather than derived from the newest resident, because
        /// VillagerArrivalRules deliberately carries the PARTIAL interval
        /// forward - dropping the remainder would quietly lengthen every wait
        /// and leave a season's village several people short - and a partial
        /// interval has nobody to hang off.
        ///
        /// Zero means "never settled", which the arrival pass treats as
        /// starting now rather than as 1970: a new account is not owed fifty
        /// years of villagers.
        /// </summary>
        public long LastVillagerArrivalEpoch { get; set; }

        /// <summary>
        /// How many villagers have been RECRUITED this season, which is what
        /// prices the next one - see VillagerArrivalRules.RecruitCostGold, where
        /// each costs 1.6x the last.
        ///
        /// A stored counter rather than a count of the village, because the two
        /// are different questions: recruits can be dismissed, can marry in and
        /// become elders, and arrive alongside the ones who walked in on their
        /// own. Pricing off the population would make the escalation resettable
        /// by turning somebody away, which is the loophole that makes an
        /// escalating price pointless.
        ///
        /// RESET AT THE ROLLOVER, with the village it prices.
        /// </summary>
        public int VillagerRecruitmentsThisSeason { get; set; }

        /// <summary>
        /// Extra Hall of Ancestors slots bought with diamonds, 0-4.
        ///
        /// Bought, so it SURVIVES the rollover along with the inheritance
        /// stats - taking back something a player paid for is the one thing a
        /// season reset may never do. Stored here rather than as a seventh
        /// InheritanceRegistry stat because that table is six percentages with
        /// one shared curve and one shared cap, and a slot is none of those.
        /// </summary>
        public int AncestorSlotsPurchased { get; set; }

        // Modul: lifetime statistics. Three counters the Statistics screen
        // needs and that nothing in this codebase tracked.
        //
        // Total kills and bosses slain are deliberately NOT here: they are
        // summed from monster_codex_entries.KillCount, which has recorded every
        // kill per monster since the codex shipped. Adding columns for them
        // would start every existing player back at zero and give two sources
        // of truth that could drift.
        //
        // These three have no such existing source. All are monotonic and
        // survive the seasonal era rollover on purpose - they describe the
        // account's whole history, not the current era's progress.
        // Modul: gathering mastery persistence. Woodcutting and mining
        // mastery were tracked on TickStatePayload, earned by three separate
        // code paths, and CONSUMED for gathering yield - but had no column, so
        // every logout silently reset both professions to level 0. The tick
        // thread is the sole author of these, so unlike TotalItemsCrafted they
        // are safe to write back as an absolute snapshot.
        public int WoodcuttingMasteryXp { get; set; }
        public int WoodcuttingMasteryLevel { get; set; }
        public int MiningMasteryXp { get; set; }
        public int MiningMasteryLevel { get; set; }

        // Modul: Fishing and Herbalism were professions with authored nodes,
        // their own activity bands and their own loot tables - but no mastery
        // track anywhere. Every XP router in the engine read
        // `professionType == 0 ? Woodcutting : Mining`, so fishing a node in
        // band 3000 levelled MINING, and Fishing simply did not appear in the
        // UI because there was no field to show.
        public int FishingMasteryXp { get; set; }
        public int FishingMasteryLevel { get; set; }
        public int HerbalismMasteryXp { get; set; }
        public int HerbalismMasteryLevel { get; set; }

        public long TotalItemsCrafted { get; set; }
        public long TotalDeaths { get; set; }
        public long TotalPlayTimeSeconds { get; set; }

        // Modul: the Book of Deeds, chapters II and V.
        //
        // Three counters, added because their chapters cannot be written
        // without them and there is no existing source to sum. Everything else
        // the five chapters ask about was already derivable - kills from the
        // codex, crafts and deaths from the columns above, buildings and
        // masteries from their own tables - and a deed that cannot show a live
        // x/y counter does not exist to the player, which is the first of the
        // spec's two non-negotiables.
        //
        // Lifetime, like the three above: they describe the account's history,
        // not the era's, and a Seal earned is earned forever.
        public long ForgeFusionsCompleted { get; set; }
        public long AffixRerollsPerformed { get; set; }

        /// <summary>
        /// The best (lowest) leaderboard rank this account has ever finished a
        /// season on, or 0 for "never placed". Written at the rollover, where
        /// the whole roster is already ranked for placement rewards.
        /// </summary>
        public int BestSeasonRank { get; set; }

        // Modul: REBIRTH ON DEMAND (task 88). Written ONLY by RebirthEngine,
        // inside its own row-locked transaction; the checkpoint never touches
        // either column (one writer, the same rule as the Delve's counters).
        //
        // RebirthCount counts every rebirth and is the idempotency token: the
        // POST carries the count its preview showed, and a second submit of the
        // same preview finds it moved and is refused. RenownedRebirths counts
        // only the ones taken at RebirthRules.RenownLevel or above, and is what
        // the permanent damage bonus is computed from - see RebirthRules.
        public int RebirthCount { get; set; }
        public int RenownedRebirths { get; set; }

        // Task 114: the level the PREVIOUS life ended at, written by
        // RebirthEngine just before the reset (same single writer). Below it,
        // kills pay RebirthRules.ReLevelXpBonusPct more XP. 0 until the first
        // rebirth, so an account that never rebirthed gets no bonus. Named
        // Peak because it was the best-ever level until 2026-10-20, when the
        // owner found that let rebirths be farmed - see RebirthEngine.
        public int PeakLevel { get; set; }

        // Rebirth Trials (RebirthTrials, 2026-11-13). The trial this life is
        // under (0 = none) and the ones finished, one bit each. RebirthEngine
        // is the only writer of both; the payload hydrates them at login, and
        // a rebirth ends in a reload, like RenownedRebirths.
        public int ActiveRebirthTrial { get; set; }
        public int CompletedRebirthTrials { get; set; }

        // Life records (RebirthRules.LifeRecord, 2026-11-13): when this life
        // began (set by every rebirth; 0 = never timed), and the fastest life
        // that ended in a rebirth at level 50 and at level 100, in seconds
        // (0 = none yet). RebirthEngine is the only writer.
        public long LifeStartedAtEpoch { get; set; }
        public long BestLifeSecondsTo50 { get; set; }
        public long BestLifeSecondsTo100 { get; set; }

        // F3 (2026-12-11): the Head of the household and the heir
        // (docs/design/F3_HEAD_AND_HEIR_DESIGN_2026_12.md). Null Head = the
        // founder (PlayerGuid), which is every account's truth until someone
        // else is named, so the columns need no backfill. No foreign key, like
        // every character id the chronicle keeps. FamilyHousehold is the only
        // writer of both, under this row's lock.
        public Guid? HeadCharacterId { get; set; }
        public Guid? HeirCharacterId { get; set; }

        /// <summary>Expeditions claimed, ever (ExpeditionEngine.ClaimAsync) - for the expedition titles.</summary>
        public int ExpeditionsClaimed { get; set; }

        /// <summary>Expedition slots bought with gold, on top of the Breeding Grounds' (ExpeditionRules.MaxBoughtSlots).</summary>
        public int ExpeditionSlotsBought { get; set; }

        // The highest region THIS LIFE has killed a monster in. Raised by
        // CodexEngine after its batch commits (GREATEST, so out-of-order
        // batches cannot lower it), reset to 0 by the rebirth. Read only by the
        // Vault lock - see EquipmentInstance.VaultLockRegion. Not on the
        // payload: the checkpoint never writes it, so it cannot write it back.
        public int LifeHighestRegion { get; set; }

        /// <summary>
        /// Which chapters of the Book of Deeds have been completed, one bit
        /// each. **Each Seal grants +2 permanent skill points every season,
        /// forever** - the coupling that gives the skill tree a second source
        /// of points, earned by exploring the game rather than by levelling.
        ///
        /// A mask rather than a count because the chapters are not ordered by
        /// difficulty and a player may finish IV before III; and permanent,
        /// like everything else a season is not allowed to take back.
        /// </summary>
        public int SealsEarnedMask { get; set; }

        // Modul: Prestige (Legacy Shard) permanent perk tree - purchased
        // through LegacyStoreEngine.PurchaseLegacyPerkAsync, distinct from
        // CitizenMultiSlotsUnlocked (a per-era ledger field). Bitmask: each
        // perk gets an 8-bit rank slot (0-255, though
        // LegacyPerkResolver.MaxPerkRank caps purchasable rank well below
        // that), packed as XpMultiplier in bits 0-7, GoldDropRate in bits
        // 8-15, CombatSpeedMultiplier in bits 16-23 - see LegacyPerkResolver
        // for the exact bit layout and per-rank bonus values. Survives
        // across eras (unlike PlayerLegacyLedger.CitizenMultiSlotsUnlocked,
        // which is per-EraId) since these are permanent account-wide power,
        // not a seasonal unlock.
        public long LegacyPerks { get; set; }

        // Modul: Logistics achievement family's stackable claim reward
        // (Phase: Full-Stack Production Polish, Part 2.3) - cumulative flat
        // percent of gathering speed, summed with the other extras in
        // SimulationEngine.GatherSpeedTermsFor,
        // granted alongside PremiumDiamonds each time a Logistics tier is
        // crossed (see AchievementMilestones.LogisticsStatBonusRewards and
        // StateCheckpointManager.EvaluateAndAwardTierAsync). Never resets -
        // once earned, always active, exactly like PremiumDiamonds rewards
        // from the same tier crossing.
        public int LogisticsGatheringSpeedBonusPct { get; set; }

        // Modul: larder. The three auto-eat food slots, persisted. Before this
        // they existed only as TickStatePayload fields that four systems read
        // (the auto-eat step, both World Boss depletion checks, and the Chrono
        // warp catch-up) and that NOTHING ever assigned - no command, no UI, no
        // storage - so the larder was permanently empty for every player and
        // any combat activity halted the first time HP crossed the auto-eat
        // threshold. See LarderEngine and CommandType.StockFoodSlot.
        //
        // Stored on the player rather than the character because the auto-eat
        // stock is account-level sustain, consumed by whichever character
        // occupies Slot1.
        public int LarderSlot1ItemId { get; set; }
        public int LarderSlot1Count { get; set; }
        public int LarderSlot2ItemId { get; set; }
        public int LarderSlot2Count { get; set; }
        public int LarderSlot3ItemId { get; set; }
        public int LarderSlot3Count { get; set; }

        // Modul: larder. TickStatePayload.AutoEatThreshold was equally
        // transient - CommandType.UpdateAutoEatThreshold wrote it to the live
        // payload and nowhere else, so the player's chosen threshold was
        // silently discarded at every logout. 0 means "never set", which
        // StateCheckpointManager resolves to the default rather than to a
        // threshold of 0% (which would disable auto-eat entirely).
        public int AutoEatThresholdPct { get; set; }

        // Weapon Mastery (2026-12-24): enemies killed with each weapon type
        // since the feature began. The account's, so a rebirth, a season and an
        // heir leave them alone. Only WeaponMastery.ApplyAsync writes them.
        public long MeleeWeaponKills { get; set; }
        public long RangedWeaponKills { get; set; }
        public long MagicWeaponKills { get; set; }
    }
}
