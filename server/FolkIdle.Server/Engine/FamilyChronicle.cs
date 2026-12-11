using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>What a chronicle row records. Stored as a short; never renumber.</summary>
    public enum ChronicleEventKind : short
    {
        Birth = 1,
        Retired = 2,
        Handover = 3,
        /// <summary>F3: a Head of the household was named. Value: HouseholdReason.</summary>
        HeadNamed = 4,
        /// <summary>F3: an heir was named or cleared; CharacterId is the heir either way. Value: HouseholdReason.</summary>
        HeirNamed = 5,
    }

    /// <summary>Why a HeadNamed or HeirNamed row was written. Stored in Value; never renumber.</summary>
    public enum HouseholdReason
    {
        NamedByPlayer = 1,
        Handover = 2,
        ClearedNoLongerQualified = 3,
        ClearedBecameHead = 4,
        ClearedByPlayer = 5,
    }

    /// <summary>How a character came into the family. Stored as a short; never renumber.</summary>
    public enum ChronicleBirthOrigin : short
    {
        Unknown = 0,
        Founder = 1,
        RaceGrant = 2,
        BredWithKin = 3,
        BredWithNewcomer = 4,
    }

    /// <summary>
    /// The only writer of family_chronicle_events (F1).
    /// </summary>
    /// <remarks>
    /// Modul: EVERY WRITE GOES INTO THE CALLER'S TRANSACTION. The methods add
    /// rows to the caller's context and never save or commit, so a chronicle
    /// row exists exactly when the operation that caused it commits: a
    /// rolled-back breeding leaves no birth, and a committed one cannot lose
    /// its birth. No outbox is needed because every event is decided inside
    /// one database transaction that already exists.
    ///
    /// Retries: the engines retry a whole transaction on a serialization
    /// conflict, drawing a new child id each time, so only the committed
    /// attempt's birth exists. The DedupKey unique index is the second
    /// guard - a duplicate fails the transaction instead of writing twice.
    /// </remarks>
    public static class FamilyChronicle
    {
        public static string BirthKey(Guid characterId) => "birth:" + characterId.ToString("D");
        public static string RetiredKey(Guid characterId) => "retired:" + characterId.ToString("D");
        public static string HandoverKey(int rebirthCountAfter) => "handover:" + rebirthCountAfter;
        /// <summary>F3: the n-th Head named in a life. n is read under the player row lock.</summary>
        public static string HeadKey(int life, int n) => "head:" + life + ":" + n;
        /// <summary>F3: the n-th heir change in a life.</summary>
        public static string HeirKey(int life, int n) => "heir:" + life + ":" + n;

        /// <summary>The life in progress: RebirthCount + 1.</summary>
        public static int LifeOf(int rebirthCount) => rebirthCount + 1;

        /// <summary>
        /// The life in progress for a player, read inside the caller's
        /// transaction.
        /// </summary>
        public static async Task<int> CurrentLifeAsync(FolkIdleDbContext db, long playerId, CancellationToken cancellationToken = default)
        {
            int rebirths = await db.PlayerRecords
                .Where(p => p.Id == playerId)
                .Select(p => p.RebirthCount)
                .FirstOrDefaultAsync(cancellationToken);
            return LifeOf(rebirths);
        }

        /// <summary>
        /// Records a character's birth from the rows the caller is inserting.
        /// Call it in the same transaction as the character insert, after the
        /// lineage row has its final aptitudes and traits.
        /// </summary>
        public static void RecordBirth(
            FolkIdleDbContext db,
            CharacterRecord character,
            CharacterLineageRegistry lineage,
            ChronicleBirthOrigin origin,
            int life,
            long occurredAtEpoch,
            VillageNewcomer? newcomer = null)
        {
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = character.PlayerId,
                Kind = (short)ChronicleEventKind.Birth,
                DedupKey = BirthKey(character.Id),
                CharacterId = character.Id,
                Life = life,
                OccurredAtEpoch = occurredAtEpoch,
                RecordedAtUtc = GameClock.UtcNow,
                IsBackfill = false,
                Origin = (short)origin,
                Name = character.Name,
                IsFemale = character.IsFemale,
                GeneticVector = lineage.GeneticVector,
                GenerationIndex = lineage.GenerationIndex,
                ParentPaternalId = lineage.ParentPaternalId,
                ParentMaternalId = lineage.ParentMaternalId,
                AptitudeStrength = lineage.AptitudeStrength,
                AptitudeSkill = lineage.AptitudeSkill,
                AptitudeEndurance = lineage.AptitudeEndurance,
                AptitudeFortune = lineage.AptitudeFortune,
                TraitMask = lineage.TraitMask,
                IsEpicMutation = lineage.IsEpicMutation,
                IsInbred = lineage.IsInbred,
                // The Inn parent, snapshotted (see FamilyChronicleEvent).
                NewcomerId = newcomer?.Id,
                NewcomerRaceId = newcomer?.RaceId,
                NewcomerIsFemale = newcomer?.IsFemale,
                NewcomerAptitudeStrength = newcomer?.AptitudeStrength,
                NewcomerAptitudeSkill = newcomer?.AptitudeSkill,
                NewcomerAptitudeEndurance = newcomer?.AptitudeEndurance,
                NewcomerAptitudeFortune = newcomer?.AptitudeFortune,
                NewcomerTraitMask = newcomer?.TraitMask,
                NewcomerArrivedAtEpoch = newcomer?.ArrivedAtEpoch,
            });
        }

        /// <summary>
        /// Records that a character left the family's playable roster (the
        /// Hall cull at a rebirth). Call it before the character is removed, in
        /// the same transaction.
        /// </summary>
        public static void RecordRetired(FolkIdleDbContext db, long playerId, Guid characterId, int life, long occurredAtEpoch)
        {
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId,
                Kind = (short)ChronicleEventKind.Retired,
                DedupKey = RetiredKey(characterId),
                CharacterId = characterId,
                Life = life,
                OccurredAtEpoch = occurredAtEpoch,
                RecordedAtUtc = GameClock.UtcNow,
            });
        }

        /// <summary>
        /// Records the end of a life: the rebirth that closed it. Keyed on the
        /// rebirth count after it, which RebirthEngine's own idempotency check
        /// already makes single.
        /// </summary>
        /// <remarks>
        /// F3: CharacterId is the Head whose life ended (null only for rows
        /// written before F3), so the history can say whose life it was.
        /// </remarks>
        public static void RecordHandover(FolkIdleDbContext db, long playerId, int rebirthCountAfter, int levelReached, long occurredAtEpoch, Guid? retiringHeadId = null)
        {
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId,
                Kind = (short)ChronicleEventKind.Handover,
                DedupKey = HandoverKey(rebirthCountAfter),
                CharacterId = retiringHeadId,
                Life = rebirthCountAfter,
                OccurredAtEpoch = occurredAtEpoch,
                RecordedAtUtc = GameClock.UtcNow,
                Value = levelReached,
            });
        }

        /// <summary>
        /// F3: records a Head or heir change. The caller holds the player row
        /// lock and passes n, the position of this change in the life, so the
        /// key names the fact; a lost race fails on the unique key and rolls
        /// the whole change back.
        /// </summary>
        public static void RecordHousehold(FolkIdleDbContext db, long playerId, ChronicleEventKind kind, Guid? characterId, HouseholdReason reason, int life, int n, long occurredAtEpoch)
        {
            if (kind != ChronicleEventKind.HeadNamed && kind != ChronicleEventKind.HeirNamed)
                throw new ArgumentOutOfRangeException(nameof(kind));
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId,
                Kind = (short)kind,
                DedupKey = kind == ChronicleEventKind.HeadNamed ? HeadKey(life, n) : HeirKey(life, n),
                CharacterId = characterId,
                Life = life,
                OccurredAtEpoch = occurredAtEpoch,
                RecordedAtUtc = GameClock.UtcNow,
                Value = (int)reason,
            });
        }

        /// <summary>
        /// The backfill: one Birth row, marked IsBackfill, for every character
        /// that exists when it runs, from its character and lineage rows.
        /// </summary>
        /// <remarks>
        /// Modul: HONEST ABOUT WHAT IS GONE. Characters culled before the
        /// chronicle began have no rows to read; they are not invented. Their
        /// ids survive only in their children's parent columns, which this
        /// copies, so a tree can show "an ancestor, not recorded" there.
        /// Origin is 0 (unknown) and Life is null, because neither was
        /// stored. OccurredAtEpoch is the character's BornAtEpoch, which is 0
        /// for characters created before that column was filled.
        ///
        /// Idempotent: ON CONFLICT on the dedup key, so a second run (a
        /// restored backup migrating again) writes nothing that exists.
        ///
        /// FROZEN: the AddFamilyChronicle migration runs this text. A change
        /// to what a backfill should write needs a new migration, not an edit
        /// here.
        /// </remarks>
        public const string BackfillSql = @"
INSERT INTO family_chronicle_events
    (""PlayerId"", ""Kind"", ""DedupKey"", ""CharacterId"", ""Life"", ""OccurredAtEpoch"", ""RecordedAtUtc"", ""IsBackfill"",
     ""Origin"", ""Name"", ""IsFemale"", ""GeneticVector"", ""GenerationIndex"", ""ParentPaternalId"", ""ParentMaternalId"",
     ""AptitudeStrength"", ""AptitudeSkill"", ""AptitudeEndurance"", ""AptitudeFortune"", ""TraitMask"", ""IsEpicMutation"", ""IsInbred"")
SELECT c.""PlayerId"", 1, 'birth:' || c.""Id""::text, c.""Id"", NULL, c.""BornAtEpoch"", (now() AT TIME ZONE 'utc'), TRUE,
       0, c.""Name"", c.""IsFemale"", l.""GeneticVector"", l.""GenerationIndex"", l.""ParentPaternalId"", l.""ParentMaternalId"",
       l.""AptitudeStrength"", l.""AptitudeSkill"", l.""AptitudeEndurance"", l.""AptitudeFortune"", l.""TraitMask"", l.""IsEpicMutation"", l.""IsInbred""
FROM characters c
LEFT JOIN character_lineage_registry l ON l.""CharacterId"" = c.""Id""
ON CONFLICT (""PlayerId"", ""DedupKey"") DO NOTHING;";
    }
}
