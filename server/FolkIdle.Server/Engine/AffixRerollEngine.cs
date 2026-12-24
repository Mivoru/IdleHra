using System;
using System.Collections.Generic;
using System.Data;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using FolkIdle.Server.Models;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// THERE IS ONE REROLL NOW, AND IT COSTS GOLD.
    ///
    /// There used to be three - Value, StatType and UpgradeRarity - and they
    /// split one decision across three purchases with two currencies: two were
    /// gold, the rarity step was Diamonds, and the player had to understand
    /// which axis they wanted before they could ask for anything. Rerolling the
    /// stat also deliberately PRESERVED the rarity, and rerolling the value
    /// preserved both, so improving an affix in the way you actually wanted
    /// usually meant paying for two or three of them in sequence.
    ///
    /// One operation replaces all of it: pick an affix, pay gold, and its type,
    /// its rarity and its magnitude are all rolled fresh together. It is a
    /// gamble rather than a purchase of a specific improvement, which is what
    /// makes a single price honest - and the other affixes on the item are
    /// untouched, so the choice of WHICH affix to reroll is the decision the
    /// player is actually making.
    ///
    /// The enum survives with one member because the wire carries it: a client
    /// that still sends 1 or 2 gets the same reroll rather than an error.
    /// </summary>
    public enum RerollOperation
    {
        /// New stat, new rarity, new magnitude, all at once. Gold.
        Full = 0,

        // 1 and 2 were Value/StatType/UpgradeRarity's old kinds; an old client
        // that sends them still gets Full (the cast lands on no named value,
        // and only Refine is tested for).

        /// <summary>
        /// Refine (roadmap 3.4, 2026-10-30): the affix keeps its type and its
        /// rarity, and only its value moves, within 20% either way and inside
        /// that rarity's legal range - for a quarter of a reroll's price. The
        /// chase for the last few points of a roll you already like.
        /// </summary>
        Refine = 3,
    }

    public class AffixRerollEngine
    {
        // Modul: THIS CLASS HOLDS NO PER-REQUEST STATE, 2026-09-12.
        //
        // It used to hold four such fields - LastRerollResultRarity,
        // LastRerollResultAffixId, _pendingAnnouncement and
        // _pendingDiamondBalance - under a comment claiming "not thread-shared:
        // one engine instance handles one request at a time". That was false:
        // Program.cs constructs ONE AffixRerollEngine for the whole server and
        // SimulationEngine dispatches reroll commands through SafeDispatchAsync,
        // which is concurrent. Two players rerolling in the same moment shared
        // all four.
        //
        // The two result fields were worse than shared, they were premature:
        // they were assigned BEFORE SaveChangesAsync and never cleared on a
        // rollback, and the auto-reroll loop made its stop decision from them.
        // A Serializable conflict therefore left the loop looking at a roll that
        // had been rolled back, which is how a run could stop on a Legendary the
        // player never received.
        //
        // An attempt now RETURNS what it committed (RerollAttemptOutcome,
        // assigned after CommitAsync), and everything staged across the commit
        // is a local. Nothing here is reachable from another request.

        private readonly IServiceProvider _serviceProvider;
        private readonly PlayerSessionRegistry? _playerRegistry;

        /// <summary>Refine's price: a quarter of the reroll's (owner decision, roadmap section 9 #3), rounded up.</summary>
        public static long RefineCost(long rerollCost) => Math.Max(1L, (rerollCost + 3L) / 4L);

        /// <summary>The share either way a Refine can move a value.</summary>
        public const double RefineSpread = 0.20;

        /// <summary>
        /// A refined value: the current one moved by up to 20% either way,
        /// kept inside the legal range of the affix's rarity at this region -
        /// so a Refine never makes a Rare roll a Legendary's number.
        /// </summary>
        public static int RefineMagnitude(in AffixDefinition definition, int regionTier, AffixRarity rarity, int current, Random rng)
        {
            (int min, int max) = AffixRegistry.CalculateMagnitudeRange(definition, regionTier, rarity);
            int baseValue = Math.Clamp(current, min, max);
            int low = Math.Max(min, (int)Math.Floor(baseValue * (1.0 - RefineSpread)));
            int high = Math.Min(max, (int)Math.Ceiling(baseValue * (1.0 + RefineSpread)));
            return low >= high ? low : rng.Next(low, high + 1);
        }

        public AffixRerollEngine(IServiceProvider serviceProvider, PlayerSessionRegistry? playerRegistry = null)
        {
            _serviceProvider = serviceProvider;
            _playerRegistry = playerRegistry;
        }

        // Modul: Affix System Unification. BaseItemId is a slug, so an item's
        // region tier has to come from a reverse lookup over the catalogue -
        // the same GetItemBaseId identity space every other resolution in this
        // codebase uses. Linear over a bounded static table, and only on the
        // reroll command path, never on a tick.
        /// <summary>
        /// What one reroll (or, with <paramref name="refine"/>, one Refine) of
        /// this piece costs - the number the engine charges, for screens to
        /// show instead of computing their own (the Forge used to mirror the
        /// region table by hand).
        /// </summary>
        public static long GoldCostFor(string baseItemId, int qualityTier, bool refine)
        {
            int regionTier = ContentRegistry.TryGetItemDefinitionByBaseId(baseItemId, out var def) && def.RegionTier > 0 ? def.RegionTier : 1;
            long cost = AffixRegistry.CalculateRerollGoldCost(regionTier, 0, rerollStatType: false, itemQualityTier: qualityTier);
            return refine ? RefineCost(cost) : cost;
        }

        /// <summary>
        /// What one reroll of this piece costs once a fusion has raised it one
        /// rarity, or 0 when that is not dearer than now. The Forge names both
        /// prices before a fusion; 0 is left out of the inventory answer, so
        /// the thousands of pieces with nothing to say add nothing to it.
        /// </summary>
        public static long DearerGoldCostAfterFusion(string baseItemId, int qualityTier)
        {
            long after = GoldCostFor(baseItemId, qualityTier + 1, refine: false);
            return after > GoldCostFor(baseItemId, qualityTier, refine: false) ? after : 0;
        }

        private static int ResolveRegionTier(string baseItemId)
        {
            if (string.IsNullOrEmpty(baseItemId)) return 1;

            ReadOnlySpan<ItemDefinition> items = ContentRegistry.ItemDefinitions;
            for (int i = 0; i < items.Length; i++)
            {
                if (string.Equals(ContentRegistry.GetItemBaseId(items[i].Id), baseItemId, StringComparison.Ordinal))
                {
                    return items[i].RegionTier > 0 ? items[i].RegionTier : 1;
                }
            }
            return 1;
        }

        // Modul: reroll rework, 2026-08-01. Three distinct operations, two
        // currencies. See AffixRegistry for the cost curves and why value/stat
        // rerolls are gold while a rarity upgrade is Diamonds.
        //
        // consecutiveAttempts drives the escalating gold price. The caller owns
        // that counter because "consecutive" means "on this item without an
        // accepted result", which only the session knows - the database row has
        // no memory of a player rerolling, walking away, and coming back.
        // Modul: auto-reroll, 2026-08-01.
        //
        // Loops ExecuteRerollAsync until the stop condition is met, the attempt
        // limit is hit, or the player runs out of currency. Every guard that
        // can be decided without touching the database lives in
        // AutoRerollPlanner so it is unit-testable without a Postgres fixture.
        //
        // Reachability is checked BEFORE the first attempt rather than being
        // discovered by burning gold: asking a sword to roll block_chance_pct
        // (shield-only) or asking a Value reroll to raise rarity are both
        // conditions that can never be met, and the naive loop would happily
        // spend the entire budget finding that out.
        public async Task<AutoRerollRunResult> ExecuteAutoRerollAsync(
            long playerId,
            long targetItemGuid,
            int affixIndex,
            RerollOperation operation,
            AutoRerollStopCondition stopCondition,
            int maxAttempts)
        {
            // Refine is manual only: it keeps the type and the rarity, so no
            // stop condition (a rarity, a stat) could ever be reached by it.
            if (operation == RerollOperation.Refine)
            {
                return ReportRun(playerId, AutoRerollRunResult.Refused(
                    AutoRerollStopReason.RejectedUnreachableCondition,
                    (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure));
            }

            if (stopCondition.IsTriviallySatisfied)
            {
                // Would accept the very first roll, so the player would pay for
                // a reroll whose outcome was guaranteed acceptable anyway.
                return ReportRun(playerId, AutoRerollRunResult.Refused(
                    AutoRerollStopReason.RejectedTrivialCondition,
                    (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure));
            }

            maxAttempts = AutoRerollPlanner.ClampAttempts(maxAttempts);

            (string currentAffixId, AffixRarity currentRarity, string baseItemId, bool found) = await ReadAffixStateAsync(playerId, targetItemGuid, affixIndex);
            if (!found)
            {
                return ReportRun(playerId, AutoRerollRunResult.Refused(
                    AutoRerollStopReason.RejectedUnreachableCondition,
                    (byte)FolkIdle.Server.Network.CommandResultCode.TargetNotFound));
            }

            if (!AutoRerollPlanner.IsConditionReachable(stopCondition, baseItemId, operation, currentAffixId)
                || !AutoRerollPlanner.IsRarityTargetReachable(stopCondition, operation, currentRarity))
            {
                return ReportRun(playerId, AutoRerollRunResult.Refused(
                    AutoRerollStopReason.RejectedUnreachableCondition,
                    (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure));
            }

            // Modul: THE "ALREADY GOOD ENOUGH" EARLY-OUT IS GONE, 2026-09-06.
            //
            // It returned ConditionMet without rolling once AND without telling
            // anybody - no command result, no toast, nothing moved. So a player
            // who auto-rerolled to "Rare or better", landed a Legendary they did
            // not want, and pressed the button again got silence: the Legendary
            // already satisfied the condition. Reported exactly that way - "I
            // have to switch to normal rerolling, approve deleting that
            // legendary, then go back to automatic".
            //
            // Pressing a button that costs gold, on a screen that has already
            // made you confirm destroying the affix in the slot, is not
            // ambiguous. The press means roll. The guard against rerolling away
            // something good belongs in that confirmation - which is where it
            // is, keyed on the affix ABOUT TO BE DESTROYED - not in a silent
            // server-side refusal that leaves the auto panel unable to do the
            // one thing the player is asking of it.
            //
            // IsTriviallySatisfied above is a different case and stays: a
            // condition that can never fail would charge for a guaranteed
            // outcome, and it reports itself.

            // Modul: the loop itself lives in AutoRerollRunner, which is pure and
            // therefore unit-testable without a Postgres fixture. Every reroll
            // path needs Testcontainers, which is why bugs in them have
            // historically been found in production rather than in CI - and the
            // bug this shape fixes was exactly that.
            //
            // `reportResult: false` is the end of the toast storm: an attempt no
            // longer announces itself, so a run of fifty is one message instead
            // of fifty. Reported from a phone as "every reroll it's popping next
            // notification".
            AutoRerollRunResult run = await AutoRerollRunner.RunAsync(
                stopCondition,
                maxAttempts,
                attempt => ExecuteRerollAsync(
                    playerId, targetItemGuid, affixIndex, operation, attempt, reportResult: false));

            return ReportRun(playerId, run);
        }

        // The ONE message a run is allowed to send, and it names which of the
        // endings happened. A run that met its condition and a run that spent
        // fifty attempts on nothing are both "not a failure" and are not the
        // same news, and neither of them is the bare Success a single reroll
        // reports.
        private AutoRerollRunResult ReportRun(long playerId, AutoRerollRunResult run)
        {
            var code = run.Reason switch
            {
                AutoRerollStopReason.ConditionMet
                    => FolkIdle.Server.Network.CommandResultCode.AutoRerollConditionMet,

                AutoRerollStopReason.AttemptLimitReached
                    => FolkIdle.Server.Network.CommandResultCode.AutoRerollAttemptsSpent,

                // Both rejection reasons are "this run could never work": a
                // condition that cannot fail, and one that cannot be met. The
                // player has to change the condition either way.
                AutoRerollStopReason.RejectedTrivialCondition or AutoRerollStopReason.RejectedUnreachableCondition
                    => FolkIdle.Server.Network.CommandResultCode.AutoRerollConditionImpossible,

                // BudgetExhausted - an attempt refused or aborted mid-run. The
                // attempt knows why (not enough gold, the item was locked, the
                // transaction lost a race), so its own code is the honest one.
                _ => run.FailureCode != 0
                    ? (FolkIdle.Server.Network.CommandResultCode)run.FailureCode
                    : FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure
            };

            _playerRegistry?.EnqueueCommandResult(playerId, (byte)code);

            return run;
        }

        // Reads the current stat and rarity of one affix without mutating it,
        // so the reachability guards above can run before any spend.
        private async Task<(string AffixId, AffixRarity Rarity, string BaseItemId, bool Found)> ReadAffixStateAsync(long playerId, long targetItemGuid, int affixIndex)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();

            var item = await db.EquipmentInstances
                .AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == targetItemGuid && e.PlayerId == playerId);

            if (item == null || string.IsNullOrWhiteSpace(item.AffixPayload))
            {
                return (string.Empty, AffixRarity.Common, string.Empty, false);
            }

            if (JsonNode.Parse(item.AffixPayload) is not JsonObject payload)
            {
                return (string.Empty, AffixRarity.Common, string.Empty, false);
            }

            int index = 0;
            foreach (var entry in payload)
            {
                if (entry.Key == "is_affix_locked" || entry.Value == null) continue;

                if (index == affixIndex)
                {
                    return (AffixRegistry.StripStackSuffix(entry.Key), AffixRegistry.ParseRarity(entry.Key), item.BaseItemId, true);
                }
                index++;
            }

            return (string.Empty, AffixRarity.Common, string.Empty, false);
        }

        public async Task<RerollAttemptOutcome> ExecuteRerollAsync(long playerId, long targetItemGuid, int affixIndex, RerollOperation operation = RerollOperation.Full, int consecutiveAttempts = 0, bool reportResult = true)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();

            using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            try
            {
                var query = $"SELECT * FROM \"EquipmentInstances\" WHERE \"Id\" = {targetItemGuid} FOR UPDATE";
                var targetItem = await db.EquipmentInstances.FromSqlRaw(query).SingleOrDefaultAsync();

                if (targetItem == null || targetItem.PlayerId != playerId)
                {
                    Console.WriteLine("Reroll failed: Item not found or ownership mismatch.");
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                }

                if (string.IsNullOrWhiteSpace(targetItem.AffixPayload))
                {
                    Console.WriteLine("Reroll failed: Item has no affixes.");
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                }

                if (targetItem.IsAffixLocked || targetItem.AffixPayload.Contains("\"is_affix_locked\":true", StringComparison.OrdinalIgnoreCase))
                {
                    Console.WriteLine("Reroll failed: Item affixes are locked.");
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                }

                JsonObject affixPayload = JsonNode.Parse(targetItem.AffixPayload) as JsonObject ?? new JsonObject();
                var rerollableKeys = new List<string>(affixPayload.Count);
                foreach (var affix in affixPayload)
                {
                    if (affix.Key != "is_affix_locked" && affix.Value != null)
                    {
                        rerollableKeys.Add(affix.Key);
                    }
                }

                if (rerollableKeys.Count <= affixIndex || affixIndex < 0)
                {
                    Console.WriteLine("Reroll failed: Affix index out of bounds.");
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                }

                string affixKeyToReroll = rerollableKeys[affixIndex];

                string affixIdToReroll = AffixRegistry.StripStackSuffix(affixKeyToReroll);
                AffixRarity currentRarity = AffixRegistry.ParseRarity(affixKeyToReroll);

                if (!AffixRegistry.TryGetDefinition(affixIdToReroll, out var currentDefinition))
                {
                    Console.WriteLine("Reroll failed: affix id is not in the registry.");
                    await transaction.SafeRollbackAsync();
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
                }

                // Modul: a Legendary affix used to be REFUSED here, because the
                // only operation that touched rarity could climb and a Legendary
                // one had nowhere to climb to. There is nothing to refuse now:
                // the reroll rolls a fresh rarity from the whole table, so a
                // Legendary affix can be rerolled like any other - it is simply
                // a bet the player is very likely to lose, which is their call
                // to make and is visible in the price before they make it.

                // An item whose BaseItemId carries no recognisable slot suffix
                // has no legal affix pool. Refuse before charging anything.
                //
                // Restored after the three-operation rework briefly lost it:
                // only the StatType branch calls TryRollReplacement, so a Value
                // or UpgradeRarity reroll on a malformed slug would have skipped
                // the check entirely and happily charged for it. The guard
                // belongs ahead of the payment, not inside one branch.
                // Heap array rather than stackalloc: this method is async, and
                // C# does not permit stackalloc there. A cold path that runs
                // once per reroll request, so the allocation is irrelevant -
                // unlike the 10 Hz tick, which is where the stackalloc
                // convention in AffixRegistry actually matters.
                int[] legalProbe = new int[16];
                if (AffixRegistry.GetLegalAffixIndices(AffixRegistry.ResolveSlot(targetItem.BaseItemId), legalProbe) == 0)
                {
                    Console.WriteLine("Reroll failed: item slot is unrecognisable, so it has no legal affix pool.");
                    await transaction.SafeRollbackAsync();
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                }

                int regionTier = ResolveRegionTier(targetItem.BaseItemId);

                // Modul: GOLD ONLY. The rarity step used to be priced in
                // Diamonds, which made the one operation a player most wanted
                // the one they had to buy currency for - and it was broken
                // besides: it spent from a "premium_diamond" CommodityRecords
                // row that nothing in the server has ever created, so every
                // diamond-priced reroll was rejected as unaffordable however
                // many diamonds the player held. The integration tests seeded
                // that row explicitly, which made a store the game never
                // populates look real.
                //
                // Deleting the currency split deletes the bug with it. Diamonds
                // are not spent anywhere on this path now.
                //
                // No stat-type surcharge either: there is one operation, so
                // there is nothing for a multiplier to distinguish.
                long cost = AffixRegistry.CalculateRerollGoldCost(
                    regionTier,
                    consecutiveAttempts,
                    rerollStatType: false,
                    itemQualityTier: targetItem.QualityTier);
                bool refine = operation == RerollOperation.Refine;
                if (refine) cost = RefineCost(cost);

                var currencyQuery = $"SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {playerId} AND \"ItemId\" = 'gold' FOR UPDATE";
                var currencyRecord = await db.CommodityRecords.FromSqlRaw(currencyQuery).SingleOrDefaultAsync();

                if (currencyRecord == null || currencyRecord.Quantity < cost)
                {
                    Console.WriteLine($"Reroll failed: insufficient gold (need {cost}).");
                    await transaction.SafeRollbackAsync();
                    if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.InsufficientMaterials);
                    return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.InsufficientMaterials);
                }

                currencyRecord.Quantity -= cost;
                await GoldLedger.RecordSpendAsync(db, playerId, refine ? GoldSpendCategory.Refine : GoldSpendCategory.Reroll, cost);

                // Modul: the Book of Deeds, chapter II. Counted where the gold
                // is spent, inside the same transaction, so the number matches
                // what the player actually paid for.
                var rerollingPlayer = await db.PlayerRecords.FirstOrDefaultAsync(p => p.Id == playerId);
                if (rerollingPlayer != null) rerollingPlayer.AffixRerollsPerformed++;

                // Modul: ONE ROLL, ALL THREE AXES. Type, rarity and magnitude
                // together - see RerollOperation on why the three separate
                // operations went. `operation` is accepted and ignored so an
                // older client sending StatType or UpgradeRarity gets the same
                // reroll rather than an error.
                AffixDefinition resultDefinition;
                AffixRarity resultRarity = default;
                int resultMagnitude = 0;
                if (refine)
                {
                    resultDefinition = currentDefinition;
                    resultRarity = AffixRegistry.ParseRarity(affixKeyToReroll);
                    int current = affixPayload[affixKeyToReroll]?.GetValue<int>() ?? 0;
                    resultMagnitude = RefineMagnitude(currentDefinition, regionTier, resultRarity, current, Random.Shared);
                }
                else if (!AffixRegistry.TryRollReplacement(targetItem.BaseItemId, affixIdToReroll, out resultDefinition))
                {
                    // No OTHER affix is legal for this slot, so the pool is a
                    // single entry and the type cannot move. Roll that one
                    // again rather than failing: the rarity and the magnitude
                    // are still live, so the reroll is still worth what it cost.
                    resultDefinition = currentDefinition;
                }

                // The same weighted table the drop path rolls, so a reroll and
                // a fresh drop agree about what a rarity is worth. It can come
                // out LOWER than it went in - that is the gamble, and it is why
                // one price is honest.
                if (!refine)
                {
                    resultRarity = AffixRegistry.RollAffixRarity();
                    resultMagnitude = AffixRegistry.RollMagnitude(resultDefinition, regionTier, resultRarity);
                }

                // Preserve the stack shape: if the item already carries this
                // affix, the result becomes a further stacked instance rather
                // than overwriting the existing one.
                int stackIndex = 1;
                string newAffixKey = AffixRegistry.BuildPayloadKey(resultDefinition.Id, stackIndex, resultRarity);
                while (affixPayload.ContainsKey(newAffixKey) && newAffixKey != affixKeyToReroll)
                {
                    stackIndex++;
                    newAffixKey = AffixRegistry.BuildPayloadKey(resultDefinition.Id, stackIndex, resultRarity);
                }

                // Modul: THE REROLLED AFFIX KEEPS ITS PLACE IN THE LIST.
                //
                // This was Remove-then-assign, and assigning a new key to a
                // JsonObject APPENDS it. So the affix a player had selected
                // moved to the end of the item and every affix after it shifted
                // up one - and since the reroll command addresses an affix by
                // INDEX, the selection silently landed on a different one.
                //
                // Reported exactly: "I reroll and get Rare lifesteal, then it
                // jumps to Epic attack speed out of nowhere and I am rerolling
                // that instead." Nothing jumped; the list moved under a
                // positional cursor.
                //
                // Rebuilt in order with the new key substituted at the old
                // key's position. A dictionary with no order is not a list, and
                // this payload has been addressed as a list since the reroll
                // shipped.
                var rebuilt = new JsonObject();
                foreach (var existing in affixPayload)
                {
                    if (existing.Key == affixKeyToReroll)
                    {
                        rebuilt[newAffixKey] = resultMagnitude;
                    }
                    else
                    {
                        rebuilt[existing.Key] = existing.Value?.DeepClone();
                    }
                }
                affixPayload = rebuilt;

                targetItem.AffixPayload = affixPayload.ToJsonString();

                await db.SaveChangesAsync();
                await transaction.CommitAsync();

                Console.WriteLine($"Reroll success: {affixKeyToReroll} -> {newAffixKey} ({resultRarity})");
                // After the commit; an auto-reroll counts every attempt it paid for.
                FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, refine ? FolkIdle.Server.Domain.Progression.MissionAction.AffixRefine : FolkIdle.Server.Domain.Progression.MissionAction.AffixReforge);
                if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Network.CommandResultCode.AffixRerollDone);

                // The outcome is built HERE, after the commit returned, which is
                // the whole point of returning one: everything above this line
                // can still be rolled back.
                return RerollAttemptOutcome.Committed(resultRarity, resultDefinition.Id, cost);
            }
            catch (Exception ex)
            {
                await transaction.SafeRollbackAsync();
                Console.WriteLine($"Reroll transaction aborted: {ex.Message}");

                // Modul: an aborted attempt used to report NOTHING - no result
                // code, no log the player could see - and the auto-reroll loop
                // could not tell it apart from a refusal either. It is a refusal
                // now, and the run reports it once.
                if (reportResult) _playerRegistry?.EnqueueCommandResult(playerId, (byte)FolkIdle.Server.Domain.Shared.TransientDbConflict.RefusalFor(ex));
                return RerollAttemptOutcome.Rejected((byte)FolkIdle.Server.Network.CommandResultCode.GenericValidationFailure);
            }
        }
    }
}
