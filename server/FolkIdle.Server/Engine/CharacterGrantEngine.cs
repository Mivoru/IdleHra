using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using FolkIdle.Server.Models;
using FolkIdle.Server.Domain.Progression;

namespace FolkIdle.Server.Engine
{
    // Modul: breeding pairs. The one place characters are handed to a player,
    // so the starter roster and the race-unlock reward cannot drift apart.
    //
    // Races are granted as a MALE/FEMALE PAIR rather than a single character.
    // A lone character of a race is a dead end: BreedingEngine requires both
    // parents to share a race, and there is no other way to obtain a second
    // character of a non-Human race (accounts are created Human and cross-race
    // breeding is refused). Granting one Vila would therefore have handed the
    // player a race they could look at and never propagate. A pair is a
    // founding population.
    public static class CharacterGrantEngine
    {
        // A new account's starting roster: one male and one female Human. The
        // male takes the player's PlayerGuid, because that id is what
        // StateCheckpointManager resolves as Slot1 and what the rest of the
        // codebase treats as "the main character".
        //
        // The female lands in slot 2, which is locked until Town Hall 3 - she
        // exists to breed with from the start, and becomes assignable to her own
        // activity once the village can support a second worker.
        public static void SeedStarterHumanPair(FolkIdleDbContext db, long playerId, Guid mainCharacterId)
        {
            // F1: a new account is in its first life.
            int life = FamilyChronicle.LifeOf(0);
            AddCharacter(db, playerId, mainCharacterId, RaceIds.Human, isFemale: false, slotIndex: 0, ChronicleBirthOrigin.Founder, life);
            AddCharacter(db, playerId, Guid.NewGuid(), RaceIds.Human, isFemale: true, slotIndex: 1, ChronicleBirthOrigin.Founder, life);
        }

        // The race-unlock reward. Both characters are adults so they can work
        // and breed immediately - handing over children as a boss reward would
        // read as a penalty - and both are idle, because assigning an activity
        // here could collide with an existing character and violate
        // CharacterSlotEngine's one-character-per-activity rule.
        public static async Task GrantRacePairAsync(FolkIdleDbContext db, long playerId, byte raceId, CancellationToken cancellationToken)
        {
            var usedSlotIndices = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .Select(c => c.SlotIndex)
                .ToListAsync(cancellationToken);

            int maleSlot = NextFreeSlotIndex(usedSlotIndices);
            usedSlotIndices.Add(maleSlot);
            int femaleSlot = NextFreeSlotIndex(usedSlotIndices);

            int life = await FamilyChronicle.CurrentLifeAsync(db, playerId, cancellationToken);
            AddCharacter(db, playerId, Guid.NewGuid(), raceId, isFemale: false, slotIndex: maleSlot, ChronicleBirthOrigin.RaceGrant, life);
            AddCharacter(db, playerId, Guid.NewGuid(), raceId, isFemale: true, slotIndex: femaleSlot, ChronicleBirthOrigin.RaceGrant, life);
        }

        // The lowest slot index nobody on this player's roster occupies.
        //
        // PUBLIC because BreedingEngine needs the same answer. A newborn used to
        // take CharacterRecord.SlotIndex's default of 0, which is the main
        // character's slot: StateCheckpointManager orders the roster by
        // SlotIndex and then by Id and takes three, so a level-1 child could
        // sort ahead of its own parent and become the character whose gear
        // hydrates the active register. A child belongs at the end of the
        // roster, which is what this returns.
        public static async Task<int> NextFreeSlotIndexAsync(FolkIdleDbContext db, long playerId, CancellationToken cancellationToken = default)
        {
            var used = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .Select(c => c.SlotIndex)
                .ToListAsync(cancellationToken);

            return NextFreeSlotIndex(used);
        }

        // Slot indices beyond CharacterSlotEngine.MaxCharacterSlots are legal
        // and expected: a player who has beaten several bosses owns more
        // characters than they can field at once. Those wait in the roster for
        // a slot to be freed, which is the roster screen's job - they are not
        // lost, and they can still be bred.
        private static int NextFreeSlotIndex(System.Collections.Generic.List<int> used)
        {
            int slotIndex = 0;
            while (used.Contains(slotIndex))
            {
                slotIndex++;
            }
            return slotIndex;
        }

        private static void AddCharacter(FolkIdleDbContext db, long playerId, Guid characterId, byte raceId, bool isFemale, int slotIndex, ChronicleBirthOrigin origin, int life)
        {
            var character = new CharacterRecord
            {
                Id = characterId,
                PlayerId = playerId,
                Name = FolkNameRegistry.For(characterId, isFemale),
                // Modul: AN ADULT, AND THE TICK HAS TO AGREE.
                //
                // These two fields disagreed: AgePhase said adult and AgeTicks
                // said newborn, and ProcessAgeSlot recomputes the phase from
                // AgeTicks on EVERY tick - so a granted character was demoted
                // to Child the moment it was fielded and stayed one for an
                // hour. That is a founder who cannot breed on their first
                // evening, and a boss's race-pair reward that cannot breed
                // either, neither of which says anything about why.
                //
                // A bred child legitimately starts at 0. A granted adult does
                // not, so it starts where adulthood starts.
                AgePhase = AgePhaseCurve.Adult,
                AgeTicks = AgePhaseCurve.ChildEndTicks,
                SlotIndex = slotIndex,
                ActiveActivityId = 0L,
                IsFemale = isFemale
            };
            db.CharacterRecords.Add(character);

            // Race occupies the genome's first locus, dominant AND recessive,
            // so the pair breeds true rather than reverting through a recessive
            // half neither parent carries.
            var genome = new GeneticVector(0L);
            genome.LocusRace = new Locus { Dominant = raceId, Recessive = raceId };

            var lineage = new CharacterLineageRegistry
            {
                CharacterId = characterId,
                GenerationIndex = 0,
                GeneticVector = genome.RawValue
            };
            db.CharacterLineages.Add(lineage);

            // F1: the birth goes into the same transaction as the rows above.
            FamilyChronicle.RecordBirth(db, character, lineage, origin, life, GameClock.UtcNowOffset.ToUnixTimeSeconds());
        }
    }
}
