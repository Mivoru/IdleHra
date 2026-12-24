using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Economy
{
    /// <summary>
    /// The two Workshop nodes that act on a crafted piece (2026-12-22):
    /// Fine Work, a chance of one rarity higher, and the Masterwork keystone, a
    /// choice between three legal affixes.
    /// </summary>
    /// <remarks>
    /// Modul: THE PIECE IS FINISHED BEFORE THE CHOICE IS MADE. A crafting job
    /// runs for hours with nobody watching, so a craft must never wait for an
    /// answer. The piece rolls and lands in the chest exactly as without the
    /// keystone; its last rolled affix is the first option and two others are
    /// offered beside it. Never answering costs nothing.
    ///
    /// An offer names the affix it would replace. If that affix is no longer on
    /// the piece (it was rerolled meanwhile), the offer is void: swapping the
    /// paid reroll away, or adding a further affix, would both be wrong.
    /// </remarks>
    public static class MasterworkEngine
    {
        public const int OptionCount = 3;

        /// <summary>
        /// Open offers kept per player, newest first. An idle bench makes
        /// thousands of tools in a night; without a ceiling the table and the
        /// screen would grow by as many choices nobody will read.
        /// </summary>
        public const int MaxOpenOffers = 12;

        public enum PickResult { Ok, NotFound, NotOffered, Expired }

        public readonly record struct CraftNodes(int FineWorkTenthsPct, bool Masterwork);

        public sealed record OptionView(string Key, int Magnitude);
        public sealed record OfferView(long InstanceId, string BaseItemId, int QualityTier, List<OptionView> Options);

        /// <summary>Both nodes in one read. Crafting reads the table, not the payload - an offline window has no payload.</summary>
        public static async Task<CraftNodes> ReadNodesAsync(FolkIdleDbContext db, long playerId)
        {
            var rows = await db.PlayerSkillTreeNodes.AsNoTracking()
                .Where(n => n.PlayerId == playerId
                    && (n.BranchId == HearthTreeRegistry.FineWork || n.BranchId == HearthTreeRegistry.Masterwork))
                .Select(n => new { n.BranchId, n.Level })
                .ToListAsync();
            int fine = rows.Where(r => r.BranchId == HearthTreeRegistry.FineWork).Select(r => r.Level).FirstOrDefault();
            bool master = rows.Any(r => r.BranchId == HearthTreeRegistry.Masterwork && r.Level > 0);
            return new CraftNodes(HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.FineWork, fine), master);
        }

        /// <summary>A crafted piece's rarity after Fine Work: one step up at the node's chance, never past the ladder's top.</summary>
        public static int RaiseTier(int tier, int fineWorkTenthsPct, Random rng)
            => fineWorkTenthsPct > 0 && tier < RarityTier.Transcendent && rng.NextDouble() * 1000.0 < fineWorkTenthsPct
                ? tier + 1
                : tier;

        /// <summary>
        /// The options for a finished piece, or null when there is nothing to
        /// choose. <paramref name="protectedAffixId"/> is a commission's chosen
        /// affix: the player already picked that one, so it is never the one
        /// offered for exchange.
        /// </summary>
        public static Dictionary<string, int>? BuildOptions(string baseItemId, int regionTier, int itemTier,
            IReadOnlyDictionary<string, int> affixes, string? protectedAffixId = null)
        {
            string? current = null;
            foreach (string key in affixes.Keys)
            {
                if (protectedAffixId != null && AffixRegistry.StripStackSuffix(key) == protectedAffixId) continue;
                current = key;
            }
            if (current == null) return null;

            var options = new Dictionary<string, int>(StringComparer.Ordinal) { [current] = affixes[current] };

            // Each option is a different stat, rolled beside the affixes the
            // piece KEEPS, so whichever is picked its key cannot collide. A
            // stat the piece lacks comes first; one it already has is a real
            // choice too (it stacks), and a tool with two of its three stats
            // could not offer three otherwise.
            var kept = affixes.Keys.Where(k => k != current).ToList();
            var keptIds = kept.Select(AffixRegistry.StripStackSuffix).ToHashSet(StringComparer.Ordinal);
            string currentId = AffixRegistry.StripStackSuffix(current);
            var candidates = LegalIds(baseItemId).Where(id => id != currentId)
                .OrderBy(id => keptIds.Contains(id)).ThenBy(_ => Random.Shared.Next());
            foreach (string id in candidates)
            {
                if (options.Count >= OptionCount) break;
                if (AffixRegistry.TryRollAdditional(id, regionTier, itemTier, kept, out string key, out int magnitude))
                    options[key] = magnitude;
            }
            return options.Count > 1 ? options : null;
        }

        private static List<string> LegalIds(string baseItemId)
        {
            Span<int> legal = stackalloc int[16];
            int count = AffixRegistry.GetLegalAffixIndices(AffixRegistry.ResolveSlot(baseItemId), legal);
            var ids = new List<string>(count);
            for (int i = 0; i < count; i++) ids.Add(AffixRegistry.Definitions[legal[i]].Id);
            return ids;
        }

        /// <summary>Opens an offer on a piece being added in this context. Saved with it.</summary>
        public static void Open(FolkIdleDbContext db, EquipmentInstance piece, Dictionary<string, int> options)
            => db.MasterworkOffers.Add(new MasterworkOffer
            {
                Piece = piece,
                PlayerId = piece.PlayerId,
                OptionsJson = JsonSerializer.Serialize(options),
            });

        /// <summary>Drops the oldest offers past <see cref="MaxOpenOffers"/>. Call after the new ones are saved.</summary>
        public static Task TrimAsync(FolkIdleDbContext db, long playerId)
            => db.Database.ExecuteSqlInterpolatedAsync($@"
                DELETE FROM masterwork_offers WHERE ""PlayerId"" = {playerId} AND ""EquipmentInstanceId"" NOT IN (
                    SELECT ""EquipmentInstanceId"" FROM masterwork_offers WHERE ""PlayerId"" = {playerId}
                    ORDER BY ""EquipmentInstanceId"" DESC LIMIT {MaxOpenOffers})");

        /// <summary>The player's open offers, newest first; void ones are left out.</summary>
        public static async Task<List<OfferView>> ViewAsync(FolkIdleDbContext db, long playerId)
        {
            var rows = await db.MasterworkOffers.AsNoTracking()
                .Where(o => o.PlayerId == playerId && o.Piece!.PlayerId == playerId)
                .OrderByDescending(o => o.EquipmentInstanceId)
                .Select(o => new { o.EquipmentInstanceId, o.OptionsJson, o.Piece!.BaseItemId, o.Piece.QualityTier, o.Piece.AffixPayload })
                .ToListAsync();
            var list = new List<OfferView>(rows.Count);
            foreach (var r in rows)
            {
                var options = Parse(r.OptionsJson);
                if (options.Count < 2 || !Carries(r.AffixPayload, options[0])) continue;
                // Shown at full strength; PickAsync stores the offer's own number.
                int region = AffixRegistry.RegionTierOf(r.BaseItemId);
                var shown = options.Select(o => o with { Magnitude = AffixRegistry.EffectiveMagnitude(o.Key, o.Magnitude, region) }).ToList();
                list.Add(new OfferView(r.EquipmentInstanceId, r.BaseItemId, r.QualityTier, shown));
            }
            return list;
        }

        /// <summary>
        /// Keeps one option: it takes the first option's place on the piece, and
        /// the offer is gone. A worn piece publishes the same update an equip
        /// does, or the new affix would do nothing until the next sign-in.
        /// </summary>
        public static async Task<PickResult> PickAsync(FolkIdleDbContext db, long playerId, long instanceId, string? key,
            Action<EquipmentSlotUpdateNotification>? publish)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted);

            // The piece first, the same row a reroll and a fusion lock.
            var piece = await db.EquipmentInstances
                .FromSqlRaw("SELECT * FROM \"EquipmentInstances\" WHERE \"Id\" = {0} AND \"PlayerId\" = {1} FOR UPDATE", instanceId, playerId)
                .SingleOrDefaultAsync();
            var offer = piece == null ? null : await db.MasterworkOffers.SingleOrDefaultAsync(o => o.EquipmentInstanceId == instanceId);
            if (piece == null || offer == null)
            {
                await tx.SafeRollbackAsync();
                return PickResult.NotFound;
            }

            var options = Parse(offer.OptionsJson);
            var picked = options.FirstOrDefault(o => o.Key == key);
            if (picked == null)
            {
                await tx.SafeRollbackAsync();
                return PickResult.NotOffered;
            }

            db.MasterworkOffers.Remove(offer);
            bool valid = Carries(piece.AffixPayload, options[0]);
            bool changed = valid && picked.Key != options[0].Key;
            if (changed)
            {
                // Rebuilt in order: a reroll addresses an affix by its position.
                var rebuilt = new JsonObject();
                foreach (var affix in (JsonObject)JsonNode.Parse(piece.AffixPayload)!)
                {
                    if (affix.Key == options[0].Key) rebuilt[picked.Key] = picked.Magnitude;
                    else rebuilt[affix.Key] = affix.Value?.DeepClone();
                }
                piece.AffixPayload = rebuilt.ToJsonString();
            }
            await db.SaveChangesAsync();

            var updates = new List<EquipmentSlotUpdateNotification>();
            if (changed && publish != null)
            {
                var wearers = await db.CharacterRecords.AsNoTracking()
                    .Where(c => c.PlayerId == playerId
                        && (c.EquippedAxeId == instanceId || c.EquippedPickaxeId == instanceId || c.EquippedRodId == instanceId
                            || c.EquippedWeaponId == instanceId || c.EquippedHelmetId == instanceId || c.EquippedChestId == instanceId
                            || c.EquippedGlovesId == instanceId || c.EquippedLeggingsId == instanceId || c.EquippedBootsId == instanceId
                            || c.EquippedAmuletId == instanceId || c.EquippedRingId == instanceId))
                    .ToListAsync();
                foreach (var wearer in wearers) updates.Add(await EquipmentSlotEngine.BuildNotificationAsync(db, wearer));
            }

            await tx.CommitAsync();
            foreach (var update in updates) publish!(update);
            return valid ? PickResult.Ok : PickResult.Expired;
        }

        private static List<OptionView> Parse(string json)
        {
            var list = new List<OptionView>();
            if (JsonNode.Parse(json) is JsonObject o)
                foreach (var p in o)
                    if (p.Value != null) list.Add(new OptionView(p.Key, p.Value.GetValue<int>()));
            return list;
        }

        private static bool Carries(string payload, OptionView affix)
            => !string.IsNullOrWhiteSpace(payload)
               && JsonNode.Parse(payload) is JsonObject o
               && o[affix.Key] is JsonValue v && v.TryGetValue(out int magnitude) && magnitude == affix.Magnitude;
    }
}
