using System;
using System.Collections.Generic;
using System.Linq;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// One name, one bonus, across everything a character keeps.
    /// </summary>
    /// <remarks>
    /// Modul: the audit of 2026-12-09 found ten attribute milestones named
    /// like a skill tree node that does something else - "Golden Touch" was
    /// +8% gold at Fortune 200 and +20% gold as a War node, "Sunder" was flat
    /// armour penetration on one and stacking armour shred on the other - and
    /// two breeding traits named like Hearth nodes. On the stat sheet a player
    /// sees the name, not the system, so two numbers under one name read as
    /// one bonus counted twice or one bonus missing.
    ///
    /// The compare is loose on purpose (case, apostrophes, spaces and a
    /// trailing plural): "Heavy Hands" against "Heavy Hand" is the same
    /// collision to a reader. Dungeon perks are left out: they last one run
    /// and are picked from a card that says what they do.
    /// </remarks>
    public class PermanentBonusNameTests
    {
        private static string Key(string name)
        {
            var letters = new string(name.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
            return letters.EndsWith("s") ? letters[..^1] : letters;
        }

        private static IEnumerable<(string Name, string Source)> AllNames()
        {
            foreach (var m in AttributeRegistry.Milestones)
                yield return (m.Name, $"attribute milestone {m.Attribute}@{m.Threshold}");
            foreach (var n in WarTreeRegistry.Nodes)
                if (n != null) yield return (n.Name, $"War node {n.Id}");
            foreach (var n in HearthTreeRegistry.Nodes)
                if (n != null) yield return (n.Name, $"Hearth node {n.Id}");
            foreach (var t in TraitRegistry.All)
                yield return (t.Name, $"trait {t.Key}");
        }

        [Fact]
        public void No_two_permanent_bonuses_share_a_name()
        {
            var clashes = AllNames()
                .GroupBy(x => Key(x.Name))
                .Where(g => g.Select(x => x.Source).Distinct().Count() > 1)
                .Select(g => string.Join(" / ", g.Select(x => $"\"{x.Name}\" ({x.Source})")))
                .ToList();

            Assert.True(clashes.Count == 0,
                "Bonuses that read as one on the stat sheet:\n" + string.Join("\n", clashes));
        }

        [Fact]
        public void The_milestones_moved_off_the_tree_names_keep_their_effects()
        {
            // The rename moved names only. Pin the effects so a later swap of
            // two rows cannot ride in on a name change.
            var byName = AttributeRegistry.Milestones.ToDictionary(m => m.Name);
            Assert.Equal(AttributeRegistry.MilestoneEffect.GoldPct, byName["Gilded Purse"].Effect);
            Assert.Equal(200, byName["Gilded Purse"].Threshold);
            Assert.Equal(AttributeRegistry.MilestoneEffect.LootLuckPct, byName["Lucky Find"].Effect);
            Assert.Equal(AttributeRegistry.MilestoneEffect.ForgeSuccessPct, byName["Smith's Favour"].Effect);
            Assert.Equal(AttributeRegistry.MilestoneEffect.ArmourPenetrationFlat, byName["Armour Biter"].Effect);
            Assert.Equal(AttributeRegistry.MilestoneEffect.AttackPowerPct, byName["Bogatyr's Arm"].Effect);
        }
    }
}
