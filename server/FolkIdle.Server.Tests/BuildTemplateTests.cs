using System.Linq;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Masterplan P1-2: the build templates are splits a player could set by
    /// hand, each one a measured row (see BuildTemplates' remarks).
    /// </summary>
    public class BuildTemplateTests
    {
        [Fact]
        public void EveryTemplateIsAWholeSplitWithAUniqueKey()
        {
            Assert.All(BuildTemplates.All, t =>
            {
                Assert.Equal(100, t.MightPct + t.FinessePct + t.VigourPct + t.FortunePct);
                Assert.True(t.MightPct >= 0 && t.FinessePct >= 0 && t.VigourPct >= 0 && t.FortunePct >= 0);
                Assert.InRange(t.FromRegion, 1, 5);
                Assert.InRange(t.ToRegion, t.FromRegion, 5);
                Assert.False(string.IsNullOrWhiteSpace(t.Name));
                Assert.False(string.IsNullOrWhiteSpace(t.Why));
            });
            Assert.Equal(BuildTemplates.All.Length, BuildTemplates.All.Select(t => t.Key).Distinct().Count());
        }

        [Fact]
        public void EveryWallRegionHasExactlyOneMeasuredWallTemplate()
        {
            for (int region = 2; region <= 5; region++)
            {
                int r = region;
                Assert.Single(BuildTemplates.All, t => t.Key != "farm" && r >= t.FromRegion && r <= t.ToRegion);
            }
        }

        [Fact]
        public void OnlyTheMeasuredTemplatesExist()
        {
            // Dungeon and Gatherer were proposed and are not measured. Adding one
            // means adding its harness row first; this test is the reminder.
            Assert.Equal(new[] { "deep-wall", "farm", "wall" }, BuildTemplates.All.Select(t => t.Key).OrderBy(k => k).ToArray());
        }
    }
}
