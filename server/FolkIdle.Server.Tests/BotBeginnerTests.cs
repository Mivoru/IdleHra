using FolkIdle.Bots;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>The persona that measures a new player's path must not play with numbers a player never sees.</summary>
    public class BotBeginnerTests
    {
        [Fact]
        public void OnlyTheBeginnerPlaysByTheScreenAlone()
        {
            Assert.True(Persona.Parse("beginner")!.ReadsScreenOnly);
            foreach (string name in new[] { "optimal", "patient", "patientbare", "eagerkit", "casual", "idle" })
                Assert.False(Persona.Parse(name)!.ReadsScreenOnly);
        }

        [Fact]
        public void TheBeginnerLooksInTwiceADayForHalfAnHour()
        {
            var beginner = Persona.Parse("beginner")!;
            Assert.True(beginner.IsCheckedIn(0));
            Assert.True(beginner.IsCheckedIn(0.49));
            Assert.False(beginner.IsCheckedIn(0.51));
            Assert.True(beginner.IsCheckedIn(12.1));
        }
    }
}
