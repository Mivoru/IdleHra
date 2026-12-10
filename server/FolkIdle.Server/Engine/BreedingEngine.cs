using System;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Engine
{
    public class BreedingEngine
    {
        // Modul 13.4.3: Breeding Grounds gold tax, cooldown, and mutation tuning.
        // Cost scales linearly with generation (matches the existing
        // VillageManagementEngine.CalculateUpgradeCost style - a simple,
        // easily-tunable formula rather than an unbounded exponential).
        // PUBLIC because the Breeding Lab preview endpoint quotes this price
        // before the player commits to it, and a preview that computes the cost
        // from its own copy of the number is a preview that can lie.
        public const long BaseBreedingCostGold = 500L;
        private const long BreedingCooldownSeconds = 3600L;

        /// <summary>The cooldown after a breed, cut by the Hearth node Nursery (tenths of a percent; at most 25%).</summary>
        public static long CooldownSecondsFor(int nurseryTenthsPct)
            => BreedingCooldownSeconds * (1000 - Math.Clamp(nurseryTenthsPct, 0, 900)) / 1000;
        private const double EpicMutationChance = 0.05;

        /// <summary>The gold a pairing costs, given the older parent's generation.</summary>
        /// <summary>The price with the Hearth node Matchmaker's discount (tenths of a percent; at most 25%).</summary>
        /// <remarks>
        /// Modul: ONE PRICE FOR THE BREED AND ITS PREVIEW. Both the two breeding
        /// commands and the two preview answers ask this, with the discount read
        /// from the same row, so the screen never quotes a price the command does
        /// not charge.
        /// </remarks>
        public static long CostFor(int maxGenerationIndex, int discountTenthsPct)
        {
            long cost = CostFor(maxGenerationIndex);
            int cut = Math.Clamp(discountTenthsPct, 0, 900);
            return cost * (1000 - cut) / 1000;
        }

        public static long CostFor(int maxGenerationIndex)
            => BaseBreedingCostGold * (Math.Max(0, maxGenerationIndex) + 1);

        private readonly IServiceProvider _serviceProvider;
        private readonly PlayerSessionRegistry _playerRegistry;

        public BreedingEngine(IServiceProvider serviceProvider, PlayerSessionRegistry playerRegistry)
        {
            _serviceProvider = serviceProvider;
            _playerRegistry = playerRegistry;
        }

        /// <summary>
        /// Modul: SAY SOMETHING. This class had twenty RollbackAsync calls and
        /// zero command results, so every refusal left the button enabled and
        /// the screen blank - the exact shape the tick's own notes call "this
        /// server's favourite way to lie". Every rollback goes through here now.
        /// </summary>
        private void Refuse(long playerId, FolkIdle.Server.Network.CommandResultCode code)
            => _playerRegistry?.EnqueueCommandResult(playerId, (byte)code);

        private void Refuse(long playerId, BreedingRefusal refusal)
            => Refuse(playerId, BreedingGateRules.ResultCodeFor(refusal));

        /// <summary>Reads the gate's view of a character row.</summary>
        private static BreedingGateRules.Parent AsParent(CharacterRecord character, long geneticVector) => new()
        {
            AgePhase = character.AgePhase,
            IsFemale = character.IsFemale,
            RaceId = new GeneticVector(geneticVector).LocusRace.Dominant,
            IsLockedInEscrow = character.IsLockedInEscrow,
            IsBreedingActive = character.IsBreedingActive,
            BreedingCooldownEndEpoch = character.BreedingCooldownEndEpoch,
        };

        /// <summary>
        /// The account's bloodline ceiling, from its rebirth count. Shared by
        /// both pairings and both preview endpoints, so the band a preview
        /// quotes and the child the engine makes obey the same number.
        /// </summary>
        internal static async Task<int> BloodlineCeilingAsync(FolkIdleDbContext db, long playerId)
        {
            int rebirths = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.Id == playerId)
                .Select(p => p.RebirthCount)
                .FirstOrDefaultAsync();
            return BreedingAptitudes.CeilingFor(rebirths);
        }

        public async Task ExecuteBreedingAsync(long playerId, Guid paternalId, Guid maternalId, int selectionMask = 0)
        {
            // Modul: retried on a lost race (40001/40P01), the same answer as
            // ExecuteHeroVillagerBreedingAsync below. The attempt opens its
            // own scope and transaction and answers nothing before its commit
            // except refusals, which return normally and are not retried.
            try
            {
                await FolkIdle.Server.Domain.Shared.TransientDbConflict.RetryAsync(() => BreedOnceAsync(playerId, paternalId, maternalId, selectionMask), operation: "Breeding");
            }
            catch (Exception ex) when (FolkIdle.Server.Domain.Shared.TransientDbConflict.IsConflict(ex))
            {
                Console.WriteLine($"Breeding failed: {ex.Message}");
                Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TransactionPending);
            }
        }

        private async Task BreedOnceAsync(long playerId, Guid paternalId, Guid maternalId, int selectionMask)
        {
            using var scope = _serviceProvider.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();

            // Children grown since the roster was last read become adults
            // first, so the gate below sees them as the screen does. Outside
            // the Serializable transaction: it is a forward-only promotion and
            // must not widen this transaction's conflict set.
            await ChildGrowth.TrySettleAsync(dbContext, playerId, GameClock.UtcNowOffset.ToUnixTimeSeconds());

            using var transaction = await dbContext.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            try
            {
                int breedingLevel = await dbContext.VillageInfrastructures
                    .AsNoTracking()
                    .Where(v => v.PlayerId == playerId && v.BuildingId == VillageManagementEngine.BreedingGroundsBuildingId)
                    .Select(v => (int?)v.CurrentLevel)
                    .SingleOrDefaultAsync() ?? 0;

                if (breedingLevel <= 0)
                {
                    TelemetryStreamer.TryWrite(new TelemetryEvent { PlayerId = playerId, EventType = 3, Value1 = 15, Value2 = 4, Timestamp = Environment.TickCount64 });
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingNoGrounds);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                // Lock parent rows across BOTH characters and character_lineage_registry
                var pChar = await dbContext.CharacterRecords
                    .FromSqlRaw("SELECT * FROM characters WHERE \"Id\" = {0} FOR UPDATE", paternalId)
                    .FirstOrDefaultAsync();

                var mChar = await dbContext.CharacterRecords
                    .FromSqlRaw("SELECT * FROM characters WHERE \"Id\" = {0} FOR UPDATE", maternalId)
                    .FirstOrDefaultAsync();

                var pLineage = await dbContext.CharacterLineages
                    .FromSqlRaw("SELECT * FROM character_lineage_registry WHERE \"CharacterId\" = {0} FOR UPDATE", paternalId)
                    .FirstOrDefaultAsync();

                var mLineage = await dbContext.CharacterLineages
                    .FromSqlRaw("SELECT * FROM character_lineage_registry WHERE \"CharacterId\" = {0} FOR UPDATE", maternalId)
                    .FirstOrDefaultAsync();

                if (pChar == null || mChar == null || pLineage == null || mLineage == null)
                {
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                if (pChar.PlayerId != playerId || mChar.PlayerId != playerId)
                {
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                long nowEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds();

                // Lazily clear a parent's IsBreedingActive flag once its cooldown
                // has actually elapsed, rather than requiring a separate sweep.
                if (pChar.IsBreedingActive && pChar.BreedingCooldownEndEpoch <= nowEpoch) pChar.IsBreedingActive = false;
                if (mChar.IsBreedingActive && mChar.BreedingCooldownEndEpoch <= nowEpoch) mChar.IsBreedingActive = false;

                var pVec = new GeneticVector(pLineage.GeneticVector);
                var mVec = new GeneticVector(mLineage.GeneticVector);

                // Modul: ONE GATE, shared with both preview endpoints. The rules
                // used to be written out here and again in each preview, and had
                // already drifted - the roster preview checked race but not sex,
                // so a woman picked as the paternal parent priced an eligible
                // pairing the engine then refused in silence.
                var refusal = BreedingGateRules.CheckPair(
                    AsParent(pChar, pLineage.GeneticVector),
                    AsParent(mChar, mLineage.GeneticVector),
                    nowEpoch);

                if (refusal != BreedingRefusal.None)
                {
                    Refuse(playerId, refusal);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                int maxGen = Math.Max(pLineage.GenerationIndex, mLineage.GenerationIndex);

                long breedingCost = CostFor(maxGen, HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Matchmaker, await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.Matchmaker)));
                var goldRecord = await dbContext.CommodityRecords
                    .FromSqlRaw("SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {0} AND \"ItemId\" = 'gold' FOR UPDATE", playerId)
                    .SingleOrDefaultAsync();

                if (goldRecord == null || goldRecord.Quantity < breedingCost)
                {
                    TelemetryStreamer.TryWrite(new TelemetryEvent { PlayerId = playerId, EventType = 3, Value1 = 15, Value2 = 5, Timestamp = Environment.TickCount64 });
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingInsufficientGold);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                goldRecord.Quantity -= breedingCost;
                await GoldLedger.RecordSpendAsync(dbContext, playerId, GoldSpendCategory.Breeding, breedingCost);

                // Modul: RELATEDNESS, two generations deep and from ONE place.
                // This was an inline nine-clause copy that stopped at siblings,
                // duplicated in the preview endpoint, so cousins, an uncle and
                // his niece, or a grandparent and grandchild all bred at full
                // odds. See BreedingRelatedness.
                bool isInbred = await BreedingRelatedness.AreRelatedAsync(dbContext, pLineage, mLineage);

                long childGenome = GeneticSplicingEngine.Breed(pLineage.GeneticVector, mLineage.GeneticVector, maxGen);
                // The father's race unless the player picked the mother's - see
                // BreedingGateRules.ResolveChildRace.
                byte fatherRace = pVec.LocusRace.Dominant;
                byte motherRace = mVec.LocusRace.Dominant;
                byte childRace = BreedingGateRules.ResolveChildRace(fatherRace, motherRace,
                    BreedingGateRules.RequestedRaceFromMask(selectionMask), fatherRace);
                childGenome = GeneticSplicingEngine.WithRace(childGenome, childRace, childRace == fatherRace ? motherRace : fatherRace);
                if (isInbred)
                {
                    childGenome = GeneticSplicingEngine.ApplyInbreedingDegradation(childGenome);
                }

                // Modul: the epic roll now lives with the rest of the breeding
                // rules, and is WORSE between relatives - 5% ordinarily, 1% for
                // a related pairing. See BreedingAptitudes.
                bool isEpicMutation = BreedingAptitudes.RollEpic(isInbred, Random.Shared);

                // Modul: APTITUDES. Each of the four is inherited from ONE
                // parent, weighted by how strong that parent is in it, then
                // mutated. Crossing two specialists therefore produces a child
                // good at both, which is what makes marrying difference rather
                // than similarity the strategy - see BreedingAptitudes.
                // Modul: THE BLOODLINE CEILING - what this account's rebirths
                // have opened (BreedingAptitudes.CeilingFor). Read here, in the
                // same transaction, never sent by the client.
                int ceiling = await BloodlineCeilingAsync(dbContext, playerId);

                int strongBlood = HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.StrongBlood,
                    await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.StrongBlood)) / 10;
                bool bloodlineMemory = await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.BloodlineMemory) > 0;
                int[] childAptitudes = BreedingAptitudes.Breed(
                    pLineage.AptitudeVector(),
                    mLineage.AptitudeVector(),
                    isInbred,
                    isEpicMutation,
                    selectionMask,
                    breedingLevel,
                    Random.Shared,
                    ceiling,
                    strongBlood,
                    bloodlineMemory);

                // Modul: TRAITS, from the same pairing and the same dice - see
                // BreedingTraits. A related pair risks a visible flaw here, which
                // replaced the -25% growth penalty nobody could see.
                long childTraits = BreedingTraits.Inherit(
                    pLineage.TraitMask, mLineage.TraitMask, isInbred, isEpicMutation, breedingLevel, Random.Shared);

                pChar.IsBreedingActive = true;
                pChar.BreedingCooldownEndEpoch = nowEpoch + CooldownSecondsFor(HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Nursery, await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.Nursery)));
                mChar.IsBreedingActive = true;
                mChar.BreedingCooldownEndEpoch = nowEpoch + CooldownSecondsFor(HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Nursery, await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.Nursery)));

                var childId = Guid.NewGuid();

                // Modul: breeding pairs. A coin flip. Without a sex of its own
                // every child would default to male and a lineage would be
                // unable to breed past its founding pair. Hoisted out of the
                // initialiser because the name is drawn from the sex.
                bool childIsFemale = Random.Shared.Next(2) == 1;

                var newChar = new CharacterRecord
                {
                    Id = childId,
                    PlayerId = playerId,
                    Name = FolkNameRegistry.For(childId, childIsFemale),
                    AgePhase = 0,
                    IsLockedInEscrow = false,
                    // Modul: a newborn goes to the END of the roster. It used to
                    // take SlotIndex's default of 0 - the main character's slot -
                    // and StateCheckpointManager orders by SlotIndex then Id, so
                    // a newborn could sort ahead of its own parent and become
                    // the character whose gear hydrates the register.
                    SlotIndex = await CharacterGrantEngine.NextFreeSlotIndexAsync(dbContext, playerId),
                    IsFemale = childIsFemale,
                    BornAtEpoch = nowEpoch
                };

                var newLineage = new CharacterLineageRegistry
                {
                    CharacterId = childId,
                    ParentPaternalId = paternalId,
                    ParentMaternalId = maternalId,
                    GenerationIndex = maxGen + 1,
                    GeneticVector = childGenome,
                    IsEpicMutation = isEpicMutation,
                    IsInbred = isInbred,
                    TraitMask = childTraits
                };
                newLineage.SetAptitudeVector(childAptitudes);

                dbContext.CharacterRecords.Add(newChar);
                dbContext.CharacterLineages.Add(newLineage);
                // F1: the birth commits with the child or not at all.
                FamilyChronicle.RecordBirth(dbContext, newChar, newLineage, ChronicleBirthOrigin.BredWithKin,
                    await FamilyChronicle.CurrentLifeAsync(dbContext, playerId), nowEpoch);
                await dbContext.SaveChangesAsync();
                await transaction.CommitAsync();

                // Modul: the one result that is not a refusal. A breeding that
                // WORKED said nothing either - the roster simply had one more
                // row in it the next time the screen was opened.
                Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingSucceeded);
                FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.ChildBorn);

                _playerRegistry.BirthNotificationQueue.Enqueue(new BirthNotification
                {
                    PlayerId = playerId,
                    ChildCharacterId = childId,
                    GeneticVector = childGenome,
                    GoldSpent = breedingCost
                });
            }
            catch (Exception ex) when (!FolkIdle.Server.Domain.Shared.TransientDbConflict.IsConflict(ex))
            {
                await transaction.SafeRollbackAsync();
                Console.WriteLine($"Breeding failed: {ex}");
                // Modul: a Serializable transaction is EXPECTED to fail under
                // contention, and this catch used to swallow it - the button
                // did nothing and said nothing. Rolled back, so nothing was spent.
                Refuse(playerId, FolkIdle.Server.Domain.Shared.TransientDbConflict.RefusalFor(ex, FolkIdle.Server.Network.CommandResultCode.BreedingFailed));
            }
        }

        /// <summary>
        /// THE STANDARD PAIR: one of the player's heroes and somebody from the
        /// village. See LONG_GAME_SPEC part 3.
        ///
        /// Why this exists at all: a child inherits each aptitude from one
        /// parent, so it can never exceed the best value already in the pair,
        /// and mutation drifts at about +0.15 a generation. Crossing your own
        /// characters therefore converges - the village is the only thing that
        /// puts a number into a bloodline that was not already in it. Until
        /// this method existed the gene pool filled up every season and nothing
        /// could marry into it.
        ///
        /// ONLY THE HERO NEEDS LEVEL 50. Requiring it of both parents would
        /// mean levelling two characters to fifty for one roll of the dice,
        /// which is double the grind for the same child.
        /// </summary>
        public async Task ExecuteHeroVillagerBreedingAsync(long playerId, Guid heroId, long newcomerId, int selectionMask = 0)
        {
            // Modul: retried on a lost race (40001/40P01); lockstep scale 1 lost
            // 18 hero-villager breedings to it on 2026-11-05. The attempt opens its
            // own scope and transaction and answers nothing before its commit
            // except refusals, which return normally and are not retried.
            try
            {
                await FolkIdle.Server.Domain.Shared.TransientDbConflict.RetryAsync(() => BreedHeroVillagerOnceAsync(playerId, heroId, newcomerId, selectionMask), operation: "Hero-villager breeding");
            }
            catch (Exception ex) when (FolkIdle.Server.Domain.Shared.TransientDbConflict.IsConflict(ex))
            {
                Console.WriteLine($"Hero-villager breeding failed: {ex.Message}");
                Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TransactionPending);
            }
        }

        private async Task BreedHeroVillagerOnceAsync(long playerId, Guid heroId, long newcomerId, int selectionMask)
        {
            using var scope = _serviceProvider.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();

            // Children grown since the roster was last read become adults
            // first, so the gate below sees them as the screen does. Outside
            // the Serializable transaction: it is a forward-only promotion and
            // must not widen this transaction's conflict set.
            await ChildGrowth.TrySettleAsync(dbContext, playerId, GameClock.UtcNowOffset.ToUnixTimeSeconds());

            using var transaction = await dbContext.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            try
            {
                int breedingLevel = await dbContext.VillageInfrastructures
                    .AsNoTracking()
                    .Where(v => v.PlayerId == playerId && v.BuildingId == VillageManagementEngine.BreedingGroundsBuildingId)
                    .Select(v => (int?)v.CurrentLevel)
                    .SingleOrDefaultAsync() ?? 0;

                if (breedingLevel <= 0)
                {
                    TelemetryStreamer.TryWrite(new TelemetryEvent { PlayerId = playerId, EventType = 3, Value1 = 69, Value2 = 1, Timestamp = Environment.TickCount64 });
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingNoGrounds);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                // Same locking discipline as the character pairing above: both
                // sides of the pair and the hero's lineage row, held for the
                // life of the transaction, so two concurrent attempts cannot
                // both spend the same villager.
                var hero = await dbContext.CharacterRecords
                    .FromSqlRaw("SELECT * FROM characters WHERE \"Id\" = {0} FOR UPDATE", heroId)
                    .FirstOrDefaultAsync();

                var newcomer = await dbContext.VillageNewcomers
                    .FromSqlRaw("SELECT * FROM village_newcomers WHERE \"Id\" = {0} FOR UPDATE", newcomerId)
                    .FirstOrDefaultAsync();

                var heroLineage = await dbContext.CharacterLineages
                    .FromSqlRaw("SELECT * FROM character_lineage_registry WHERE \"CharacterId\" = {0} FOR UPDATE", heroId)
                    .FirstOrDefaultAsync();

                if (hero == null || newcomer == null || heroLineage == null)
                {
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                if (hero.PlayerId != playerId || newcomer.PlayerId != playerId)
                {
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.TargetNotFound);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                long nowEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds();

                if (hero.IsBreedingActive && hero.BreedingCooldownEndEpoch <= nowEpoch) hero.IsBreedingActive = false;

                var heroVec = new GeneticVector(heroLineage.GeneticVector);

                // Modul: ONE GATE, the same one the roster pairing and both
                // preview endpoints use. `newcomer.IsElder` means "has already
                // married in" rather than anything about age - one child per
                // villager, forever, or a single lucky twenty fathers the whole
                // roster and the pool collapses back onto one ancestor. The
                // player-facing wording avoids the word entirely; it collided
                // with the Elder AGE PHASE on the same screen and was the first
                // thing the reporting player got wrong.
                var refusal = BreedingGateRules.CheckVillagerPair(
                    AsParent(hero, heroLineage.GeneticVector),
                    newcomer.IsFemale,
                    (byte)newcomer.RaceId,
                    newcomer.IsElder,
                    nowEpoch);

                if (refusal != BreedingRefusal.None)
                {
                    TelemetryStreamer.TryWrite(new TelemetryEvent { PlayerId = playerId, EventType = 3, Value1 = 69, Value2 = (int)refusal, Timestamp = Environment.TickCount64 });
                    Refuse(playerId, refusal);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                // A villager is generation zero by definition - they are the
                // outside, and the outside has no pedigree here - so the child's
                // generation and the price both key off the hero alone.
                int maxGen = heroLineage.GenerationIndex;
                long breedingCost = CostFor(maxGen, HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Matchmaker, await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.Matchmaker)));

                var goldRecord = await dbContext.CommodityRecords
                    .FromSqlRaw("SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {0} AND \"ItemId\" = 'gold' FOR UPDATE", playerId)
                    .SingleOrDefaultAsync();

                if (goldRecord == null || goldRecord.Quantity < breedingCost)
                {
                    TelemetryStreamer.TryWrite(new TelemetryEvent { PlayerId = playerId, EventType = 3, Value1 = 69, Value2 = 7, Timestamp = Environment.TickCount64 });
                    Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingInsufficientGold);
                    await transaction.SafeRollbackAsync();
                    return;
                }

                goldRecord.Quantity -= breedingCost;
                await GoldLedger.RecordSpendAsync(dbContext, playerId, GoldSpendCategory.Breeding, breedingCost);

                // A HERO x VILLAGER PAIRING IS NEVER INBRED, and no relatedness
                // check runs here. A newcomer has no parents in this world and
                // marries exactly once (IsElder, above), so there is no ancestor
                // to share and no half-sibling through them to find later.
                // Children of the same HERO by different villagers still share
                // that hero, and the character-pairing check above catches them
                // the ordinary way.
                const bool isInbred = false;
                bool isEpicMutation = BreedingAptitudes.RollEpic(isInbred, Random.Shared);

                long heroGenome = heroLineage.GeneticVector;
                long villagerGenome = newcomer.Genome();
                int[] heroAptitudes = heroLineage.AptitudeVector();
                int[] villagerAptitudes = newcomer.AptitudeVector();

                // Splicing takes a paternal and a maternal genome and the labels
                // have to mean what they say, so whichever of the two is male
                // goes in first. The child construction below stores the hero's
                // id in the matching parent column and leaves the other null -
                // the villager is not a CharacterRecord and never will be.
                bool heroIsFather = !hero.IsFemale;

                long childGenome = heroIsFather
                    ? GeneticSplicingEngine.Breed(heroGenome, villagerGenome, maxGen)
                    : GeneticSplicingEngine.Breed(villagerGenome, heroGenome, maxGen);

                // The hero's race unless the player picked the villager's - see
                // BreedingGateRules.ResolveChildRace.
                byte heroRace = heroVec.LocusRace.Dominant;
                byte villagerRace = (byte)newcomer.RaceId;
                byte childRace = BreedingGateRules.ResolveChildRace(heroRace, villagerRace,
                    BreedingGateRules.RequestedRaceFromMask(selectionMask), heroRace);
                childGenome = GeneticSplicingEngine.WithRace(childGenome, childRace, childRace == heroRace ? villagerRace : heroRace);

                // Modul: THE BLOODLINE CEILING - what this account's rebirths
                // have opened (BreedingAptitudes.CeilingFor). Read here, in the
                // same transaction, never sent by the client.
                int ceiling = await BloodlineCeilingAsync(dbContext, playerId);

                int strongBlood = HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.StrongBlood,
                    await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.StrongBlood)) / 10;
                bool bloodlineMemory = await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.BloodlineMemory) > 0;
                int[] childAptitudes = heroIsFather
                    ? BreedingAptitudes.Breed(heroAptitudes, villagerAptitudes, isInbred, isEpicMutation, selectionMask, breedingLevel, Random.Shared, ceiling, strongBlood, bloodlineMemory)
                    : BreedingAptitudes.Breed(villagerAptitudes, heroAptitudes, isInbred, isEpicMutation, selectionMask, breedingLevel, Random.Shared, ceiling, strongBlood, bloodlineMemory);

                long childTraits = heroIsFather
                    ? BreedingTraits.Inherit(heroLineage.TraitMask, newcomer.TraitMask, isInbred, isEpicMutation, breedingLevel, Random.Shared)
                    : BreedingTraits.Inherit(newcomer.TraitMask, heroLineage.TraitMask, isInbred, isEpicMutation, breedingLevel, Random.Shared);

                hero.IsBreedingActive = true;
                hero.BreedingCooldownEndEpoch = nowEpoch + CooldownSecondsFor(HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Nursery, await HearthTreeRegistry.StoredLevelAsync(dbContext, playerId, HearthTreeRegistry.Nursery)));
                newcomer.IsElder = true;

                var childId = Guid.NewGuid();
                bool childIsFemale = Random.Shared.Next(2) == 1;

                var child = new CharacterRecord
                {
                    Id = childId,
                    PlayerId = playerId,
                    Name = FolkNameRegistry.For(childId, childIsFemale),
                    AgePhase = 0,
                    IsLockedInEscrow = false,
                    SlotIndex = await CharacterGrantEngine.NextFreeSlotIndexAsync(dbContext, playerId),
                    IsFemale = childIsFemale,
                    BornAtEpoch = nowEpoch
                };
                dbContext.CharacterRecords.Add(child);

                var newLineage = new CharacterLineageRegistry
                {
                    CharacterId = childId,
                    // Only the hero's side is recorded. The village is wiped at
                    // the rollover and the lineage registry is not, so a column
                    // pointing at a villager would dangle within ninety days -
                    // and the aptitudes they contributed are already in the
                    // child, which is the part that was meant to survive.
                    ParentPaternalId = heroIsFather ? heroId : null,
                    ParentMaternalId = heroIsFather ? null : heroId,
                    GenerationIndex = maxGen + 1,
                    GeneticVector = childGenome,
                    IsEpicMutation = isEpicMutation,
                    IsInbred = isInbred,
                    TraitMask = childTraits
                };
                newLineage.SetAptitudeVector(childAptitudes);

                dbContext.CharacterLineages.Add(newLineage);
                // F1: the birth commits with the child. The newcomer parent has
                // no character row and its own row goes at the next rebirth, so
                // the chronicle keeps its race and sex here.
                FamilyChronicle.RecordBirth(dbContext, child, newLineage, ChronicleBirthOrigin.BredWithNewcomer,
                    await FamilyChronicle.CurrentLifeAsync(dbContext, playerId), nowEpoch,
                    newcomerRaceId: newcomer.RaceId, newcomerIsFemale: newcomer.IsFemale);
                await dbContext.SaveChangesAsync();
                await transaction.CommitAsync();

                // Modul: the one result that is not a refusal. A breeding that
                // WORKED said nothing either - the roster simply had one more
                // row in it the next time the screen was opened.
                Refuse(playerId, FolkIdle.Server.Network.CommandResultCode.BreedingSucceeded);
                FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.ChildBorn);

                _playerRegistry.BirthNotificationQueue.Enqueue(new BirthNotification
                {
                    PlayerId = playerId,
                    ChildCharacterId = childId,
                    GeneticVector = childGenome,
                    GoldSpent = breedingCost
                });
            }
            catch (Exception ex) when (!FolkIdle.Server.Domain.Shared.TransientDbConflict.IsConflict(ex))
            {
                await transaction.SafeRollbackAsync();
                Console.WriteLine($"Hero-villager breeding failed: {ex}");
                Refuse(playerId, FolkIdle.Server.Domain.Shared.TransientDbConflict.RefusalFor(ex, FolkIdle.Server.Network.CommandResultCode.BreedingFailed));
            }
        }
    }
}
