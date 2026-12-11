using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// F3: the Head of the household and the heir
    /// (docs/design/F3_HEAD_AND_HEIR_DESIGN_2026_12.md).
    /// </summary>
    /// <remarks>
    /// Modul: THE ONLY WRITER of PlayerRecords.HeadCharacterId and
    /// HeirCharacterId, and of the HeadNamed / HeirNamed chronicle rows. Every
    /// write holds the player row FOR UPDATE - the lock RebirthEngine takes -
    /// so a change and a handover cannot interleave, and the position n in a
    /// chronicle key is read under it.
    ///
    /// NO BONUS. The Head is a title and a signature (spec decision 2). Nothing
    /// in combat, XP, loot or the economy reads these columns; the cull reads
    /// them only to protect, never to pay.
    /// </remarks>
    public static class FamilyHousehold
    {
        // Refusal codes, shared with the client's wording. Never rename one:
        // the client keys its sentence on it.
        public const string NotFound = "not-found";
        public const string Child = "child";
        public const string RaceLocked = "race-locked";
        public const string IsHead = "is-head";
        public const string AlreadyHead = "already-head";
        public const string AlreadyHeir = "already-heir";

        /// <summary>What the rules need to know about one member.</summary>
        public readonly record struct Facts(Guid CharacterId, int AgePhase, byte RaceId);

        /// <summary>
        /// The Head as the game treats it: the named one while that member
        /// exists, otherwise the founder. Reads never repair a stale column (R8).
        /// </summary>
        public static Guid EffectiveHead(Guid? named, Guid founder, ICollection<Guid> living) =>
            named is { } head && living.Contains(head) ? head : founder;

        public static bool RaceUnlocked(byte raceId, IReadOnlySet<int> unlocked) =>
            // 0 is a member with no lineage row, whose race was never stored.
            // The cull ranks such a member instead of excluding it; refusing
            // it here for a fact the game never recorded would be the same
            // mistake the other way.
            raceId == 0 || RaceUnlockRegistry.IsUnlockedByDefault(raceId) || unlocked.Contains(raceId);

        /// <summary>Why a member cannot be named Head, or null when it can (R2).</summary>
        public static string? HeadRefusal(Facts? member, IReadOnlySet<int> unlocked, Guid effectiveHead)
        {
            if (member is not { } m) return NotFound;
            if (m.CharacterId == effectiveHead) return AlreadyHead;
            if (m.AgePhase < AgePhaseCurve.Adult) return Child;
            if (!RaceUnlocked(m.RaceId, unlocked)) return RaceLocked;
            return null;
        }

        /// <summary>Why a member cannot be the heir, or null when it can (R2, R3).</summary>
        public static string? HeirRefusal(Facts? member, IReadOnlySet<int> unlocked, Guid effectiveHead, Guid? currentHeir)
        {
            if (member is not { } m) return NotFound;
            if (m.CharacterId == effectiveHead) return IsHead;
            if (m.CharacterId == currentHeir) return AlreadyHeir;
            if (m.AgePhase < AgePhaseCurve.Adult) return Child;
            if (!RaceUnlocked(m.RaceId, unlocked)) return RaceLocked;
            return null;
        }

        /// <summary>
        /// Whether the heir would still be promoted - the same checks without
        /// "already the heir". Used by the handover and the rebirth preview.
        /// </summary>
        public static string? HeirStillQualifies(Facts? member, IReadOnlySet<int> unlocked, Guid effectiveHead) =>
            HeirRefusal(member, unlocked, effectiveHead, currentHeir: null);

        // ---------------------------------------------------------------- reads

        internal static async Task<Dictionary<Guid, Facts>> LivingFactsAsync(FolkIdleDbContext db, long playerId, CancellationToken ct)
        {
            var rows = await (from c in db.CharacterRecords.AsNoTracking()
                              where c.PlayerId == playerId
                              join l in db.CharacterLineages.AsNoTracking() on c.Id equals l.CharacterId into lj
                              from l in lj.DefaultIfEmpty()
                              select new { c.Id, c.AgePhase, Genome = l == null ? 0L : l.GeneticVector })
                .ToListAsync(ct);
            return rows.ToDictionary(r => r.Id, r => new Facts(r.Id, r.AgePhase, new GeneticVector(r.Genome).LocusRace.Dominant));
        }

        internal static async Task<HashSet<int>> UnlockedRacesAsync(FolkIdleDbContext db, long playerId, CancellationToken ct) =>
            (await db.PlayerRaceUnlocks.AsNoTracking().Where(u => u.PlayerId == playerId).Select(u => u.RaceId).ToListAsync(ct)).ToHashSet();

        private static async Task<int> NextPositionAsync(FolkIdleDbContext db, long playerId, ChronicleEventKind kind, int life, CancellationToken ct)
        {
            short k = (short)kind;
            return 1 + await db.FamilyChronicleEvents.CountAsync(e => e.PlayerId == playerId && e.Kind == k && e.Life == life, ct);
        }

        // --------------------------------------------------------------- writes

        public sealed record WriteResult(bool Found, string? Refusal);

        /// <summary>Names a Head. Clears the heir in the same transaction when the heir is the one named.</summary>
        public static Task<WriteResult> SetHeadAsync(IDbContextFactory<FolkIdleDbContext> factory, long playerId, Guid characterId, CancellationToken ct = default) =>
            WriteAsync(factory, playerId, ct, async (db, player, facts, unlocked, life, now) =>
            {
                Guid head = EffectiveHead(player.HeadCharacterId, player.PlayerGuid, facts.Keys);
                string? refusal = HeadRefusal(facts.TryGetValue(characterId, out var f) ? f : null, unlocked, head);
                if (refusal != null) return refusal;

                player.HeadCharacterId = characterId;
                FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeadNamed, characterId, HouseholdReason.NamedByPlayer,
                    life, await NextPositionAsync(db, playerId, ChronicleEventKind.HeadNamed, life, ct), now);

                if (player.HeirCharacterId == characterId)
                {
                    player.HeirCharacterId = null;
                    FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeirNamed, characterId, HouseholdReason.ClearedBecameHead,
                        life, await NextPositionAsync(db, playerId, ChronicleEventKind.HeirNamed, life, ct), now);
                }
                return null;
            });

        /// <summary>Names the heir, or clears it with null.</summary>
        public static Task<WriteResult> SetHeirAsync(IDbContextFactory<FolkIdleDbContext> factory, long playerId, Guid? characterId, CancellationToken ct = default) =>
            WriteAsync(factory, playerId, ct, async (db, player, facts, unlocked, life, now) =>
            {
                if (characterId is not { } heir)
                {
                    if (player.HeirCharacterId is not { } previous) return null; // nothing to clear: no row
                    player.HeirCharacterId = null;
                    FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeirNamed, previous, HouseholdReason.ClearedByPlayer,
                        life, await NextPositionAsync(db, playerId, ChronicleEventKind.HeirNamed, life, ct), now);
                    return null;
                }

                Guid head = EffectiveHead(player.HeadCharacterId, player.PlayerGuid, facts.Keys);
                string? refusal = HeirRefusal(facts.TryGetValue(heir, out var f) ? f : null, unlocked, head, player.HeirCharacterId);
                if (refusal != null) return refusal;

                player.HeirCharacterId = heir;
                FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeirNamed, heir, HouseholdReason.NamedByPlayer,
                    life, await NextPositionAsync(db, playerId, ChronicleEventKind.HeirNamed, life, ct), now);
                return null;
            });

        private delegate Task<string?> Change(FolkIdleDbContext db, PlayerRecord player, Dictionary<Guid, Facts> facts, HashSet<int> unlocked, int life, long now);

        private static Task<WriteResult> WriteAsync(IDbContextFactory<FolkIdleDbContext> factory, long playerId, CancellationToken ct, Change change) =>
            TransientDbConflict.RetryAsync(async () =>
            {
                await using var db = await factory.CreateDbContextAsync(ct);
                await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                var player = await db.PlayerRecords
                    .FromSqlRaw("SELECT * FROM \"PlayerRecords\" WHERE \"Id\" = {0} FOR UPDATE", playerId)
                    .SingleOrDefaultAsync(ct);
                if (player == null)
                {
                    await tx.SafeRollbackAsync(ct);
                    return new WriteResult(false, null);
                }

                var facts = await LivingFactsAsync(db, playerId, ct);
                var unlocked = await UnlockedRacesAsync(db, playerId, ct);
                string? refusal = await change(db, player, facts, unlocked, FamilyChronicle.LifeOf(player.RebirthCount),
                    GameClock.UtcNowOffset.ToUnixTimeSeconds());
                if (refusal != null)
                {
                    await tx.SafeRollbackAsync(ct);
                    // Another account's member reads exactly like a missing one (as F2).
                    return new WriteResult(refusal != NotFound, refusal);
                }

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return new WriteResult(true, null);
            }, operation: "family household");

        /// <summary>
        /// The handover, inside RebirthEngine's transaction, AFTER the cull
        /// (which protected the Head and the heir as they stood) and after
        /// RebirthCount was raised. Returns the retiring Head for the Handover
        /// row.
        /// </summary>
        /// <remarks>
        /// R6/R7: a qualifying heir becomes the Head of the new life and the
        /// heir is cleared; an heir who no longer qualifies is cleared and the
        /// Head stays. Either way the chronicle says which, in the new life.
        /// </remarks>
        internal static async Task<Guid> ApplyHandoverAsync(FolkIdleDbContext db, long playerId, Guid founder, Guid? namedHead, Guid? heir,
            int newLife, long now, CancellationToken ct)
        {
            var facts = await LivingFactsAsync(db, playerId, ct);
            Guid retiring = EffectiveHead(namedHead, founder, facts.Keys);
            if (heir is not { } h) return retiring;

            var unlocked = await UnlockedRacesAsync(db, playerId, ct);
            string? problem = HeirStillQualifies(facts.TryGetValue(h, out var f) ? f : null, unlocked, retiring);
            if (problem == null)
            {
                await db.Database.ExecuteSqlRawAsync(
                    "UPDATE \"PlayerRecords\" SET \"HeadCharacterId\" = {0}, \"HeirCharacterId\" = NULL WHERE \"Id\" = {1}",
                    new object[] { h, playerId }, ct);
                FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeadNamed, h, HouseholdReason.Handover,
                    newLife, await NextPositionAsync(db, playerId, ChronicleEventKind.HeadNamed, newLife, ct), now);
                FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeirNamed, h, HouseholdReason.ClearedBecameHead,
                    newLife, await NextPositionAsync(db, playerId, ChronicleEventKind.HeirNamed, newLife, ct), now);
            }
            else
            {
                await db.Database.ExecuteSqlRawAsync(
                    "UPDATE \"PlayerRecords\" SET \"HeirCharacterId\" = NULL WHERE \"Id\" = {0}",
                    new object[] { playerId }, ct);
                FamilyChronicle.RecordHousehold(db, playerId, ChronicleEventKind.HeirNamed, h, HouseholdReason.ClearedNoLongerQualified,
                    newLife, await NextPositionAsync(db, playerId, ChronicleEventKind.HeirNamed, newLife, ct), now);
            }
            return retiring;
        }

        /// <summary>For the rebirth preview: the heir's name and, when R7 will apply, why.</summary>
        internal static async Task<(string? HeadName, string? HeirName, string? HeirProblem)> PreviewAsync(FolkIdleDbContext db, PlayerRecord player, CancellationToken ct)
        {
            var facts = await LivingFactsAsync(db, player.Id, ct);
            Guid head = EffectiveHead(player.HeadCharacterId, player.PlayerGuid, facts.Keys);
            var names = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == player.Id)
                .Select(c => new { c.Id, c.Name }).ToDictionaryAsync(c => c.Id, c => c.Name, ct);
            string? headName = names.TryGetValue(head, out var hn) ? hn : null;
            if (player.HeirCharacterId is not { } heir) return (headName, null, null);
            string? problem = HeirStillQualifies(facts.TryGetValue(heir, out var f) ? f : null, await UnlockedRacesAsync(db, player.Id, ct), head);
            return (headName, names.TryGetValue(heir, out var n) ? n : null, problem);
        }

        // ------------------------------------------------------------- the view

        public sealed class HouseholdView
        {
            public int Life { get; set; }
            public string HeadId { get; set; } = string.Empty;
            /// <summary>No Head was ever named: the founder leads by default.</summary>
            public bool HeadIsFounderByDefault { get; set; }
            public string? HeirId { get; set; }
            /// <summary>Why the named heir would not be promoted now (R7), or null.</summary>
            public string? HeirProblem { get; set; }
            public List<HouseholdMember> Members { get; set; } = new();
            public List<HouseholdHistoryRow> History { get; set; } = new();
        }

        public sealed class HouseholdMember
        {
            public string CharacterId { get; set; } = string.Empty;
            public string Name { get; set; } = string.Empty;
            public bool IsFemale { get; set; }
            public int RaceId { get; set; }
            public int AgePhase { get; set; }
            public double AgeHours { get; set; }
            public int Generation { get; set; }
            /// <summary>0-2 when fielded, -1 in the Hall (as the Hall route).</summary>
            public int PlayableSlot { get; set; }
            public bool IsFounder { get; set; }
            public bool IsHead { get; set; }
            public bool IsHeir { get; set; }
            public bool IsAway { get; set; }
            public bool IsKept { get; set; }
            public int AptitudeStrength { get; set; }
            public int AptitudeSkill { get; set; }
            public int AptitudeEndurance { get; set; }
            public int AptitudeFortune { get; set; }
            public long TraitMask { get; set; }
            public bool IsEpicMutation { get; set; }
            public bool IsInbred { get; set; }
            /// <summary>ChronicleBirthOrigin, from the Birth row; 0 unknown.</summary>
            public int Origin { get; set; }
            /// <summary>The life the member was born in; null when the chronicle does not know (backfill).</summary>
            public int? BornInLife { get; set; }
            /// <summary>Lives this member led to a handover.</summary>
            public int LivesLed { get; set; }
            public string? HeadRefusal { get; set; }
            public string? HeirRefusal { get; set; }
            /// <summary>How this member is related to the Head. Null for the Head and for a member the chronicle never recorded.</summary>
            public FamilyKinship.Kinship? KinshipToHead { get; set; }
        }

        public sealed class HouseholdHistoryRow
        {
            /// <summary>"head", "heir" or "handover".</summary>
            public string Kind { get; set; } = string.Empty;
            public int? Life { get; set; }
            public long At { get; set; }
            public string? CharacterId { get; set; }
            /// <summary>From the Birth row, so a culled member keeps its name.</summary>
            public string? Name { get; set; }
            /// <summary>HouseholdReason for head and heir; the level reached for a handover.</summary>
            public int? Value { get; set; }
        }

        public const int HistoryLimit = 100;

        public static async Task<HouseholdView?> LoadAsync(FolkIdleDbContext db, long playerId, CancellationToken ct = default)
        {
            var player = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.Id == playerId)
                .Select(p => new { p.PlayerGuid, p.RebirthCount, p.HeadCharacterId, p.HeirCharacterId })
                .FirstOrDefaultAsync(ct);
            if (player == null) return null;

            var characters = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId)
                .OrderBy(c => c.SlotIndex).ToListAsync(ct);
            var ids = characters.Select(c => c.Id).ToList();
            var lineages = (await db.CharacterLineages.AsNoTracking().Where(l => ids.Contains(l.CharacterId)).ToListAsync(ct))
                .ToDictionary(l => l.CharacterId);
            var facts = await LivingFactsAsync(db, playerId, ct);
            var unlocked = await UnlockedRacesAsync(db, playerId, ct);
            var away = await ExpeditionEngine.AwayIdsAsync(db, playerId);

            Guid head = EffectiveHead(player.HeadCharacterId, player.PlayerGuid, facts.Keys);
            Guid? heir = player.HeirCharacterId is { } h && facts.ContainsKey(h) ? h : null;

            short birth = (short)ChronicleEventKind.Birth, handover = (short)ChronicleEventKind.Handover;
            short headKind = (short)ChronicleEventKind.HeadNamed, heirKind = (short)ChronicleEventKind.HeirNamed;
            var births = await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.Kind == birth && e.CharacterId != null)
                .Select(e => new { Id = e.CharacterId!.Value, e.Name, e.Origin, e.Life })
                .ToListAsync(ct);
            var birthById = births.GroupBy(b => b.Id).ToDictionary(g => g.Key, g => g.First());
            var historyRows = await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && (e.Kind == headKind || e.Kind == heirKind || e.Kind == handover))
                // Newest life first. A handover belongs to the life it ended
                // and the Head it promoted to the next one, so ordering by the
                // life puts them in story order whatever order the rows got
                // their ids in.
                .OrderByDescending(e => e.Life).ThenByDescending(e => e.Id)
                .Take(HistoryLimit)
                .Select(e => new { e.Kind, e.Life, e.OccurredAtEpoch, e.CharacterId, e.Value })
                .ToListAsync(ct);
            var livesLed = await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.Kind == handover && e.CharacterId != null)
                .GroupBy(e => e.CharacterId!.Value)
                .Select(g => new { Id = g.Key, Count = g.Count() })
                .ToDictionaryAsync(g => g.Id, g => g.Count, ct);

            var graph = await FamilyTree.LoadAsync(db, playerId, ct);
            string headKey = FamilyTree.MemberKey(head);
            var headDepths = graph.Contains(headKey) ? FamilyKinship.AncestorDepths(graph, headKey) : null;

            var view = new HouseholdView
            {
                Life = FamilyChronicle.LifeOf(player.RebirthCount),
                HeadId = head.ToString(),
                HeadIsFounderByDefault = player.HeadCharacterId == null,
                HeirId = heir?.ToString(),
                HeirProblem = heir is { } hh ? HeirStillQualifies(facts[hh], unlocked, head) : null,
            };

            foreach (var c in characters)
            {
                lineages.TryGetValue(c.Id, out var l);
                birthById.TryGetValue(c.Id, out var b);
                string key = FamilyTree.MemberKey(c.Id);
                view.Members.Add(new HouseholdMember
                {
                    CharacterId = c.Id.ToString(),
                    Name = c.Name,
                    IsFemale = c.IsFemale,
                    RaceId = facts[c.Id].RaceId,
                    AgePhase = c.AgePhase,
                    AgeHours = Math.Round(c.AgeTicks / (double)AgePhaseCurve.TicksPerHour, 1),
                    Generation = l?.GenerationIndex ?? 0,
                    PlayableSlot = c.SlotIndex < Domain.Combat.CharacterSlotEngine.MaxCharacterSlots ? c.SlotIndex : -1,
                    IsFounder = c.Id == player.PlayerGuid,
                    IsHead = c.Id == head,
                    IsHeir = c.Id == heir,
                    IsAway = away.Contains(c.Id),
                    IsKept = l?.IsKeptAtRollover ?? false,
                    AptitudeStrength = l?.AptitudeStrength ?? 0,
                    AptitudeSkill = l?.AptitudeSkill ?? 0,
                    AptitudeEndurance = l?.AptitudeEndurance ?? 0,
                    AptitudeFortune = l?.AptitudeFortune ?? 0,
                    TraitMask = l?.TraitMask ?? 0L,
                    IsEpicMutation = l?.IsEpicMutation ?? false,
                    IsInbred = l?.IsInbred ?? false,
                    Origin = b?.Origin ?? 0,
                    BornInLife = b?.Life,
                    LivesLed = livesLed.TryGetValue(c.Id, out int led) ? led : 0,
                    HeadRefusal = HeadRefusal(facts[c.Id], unlocked, head),
                    HeirRefusal = HeirRefusal(facts[c.Id], unlocked, head, heir),
                    KinshipToHead = c.Id == head || headDepths == null || !graph.Contains(key)
                        ? null
                        : FamilyKinship.Between(graph, headKey, key, headDepths),
                });
            }

            foreach (var e in historyRows)
            {
                view.History.Add(new HouseholdHistoryRow
                {
                    Kind = e.Kind == headKind ? "head" : e.Kind == heirKind ? "heir" : "handover",
                    Life = e.Life,
                    At = e.OccurredAtEpoch,
                    CharacterId = e.CharacterId?.ToString(),
                    Name = e.CharacterId is { } id && birthById.TryGetValue(id, out var nb) ? nb.Name : null,
                    Value = e.Value,
                });
            }
            return view;
        }
    }
}
