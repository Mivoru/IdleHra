using FolkIdle.Bots;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Bots send ancestors on expeditions since 2026-12-01 (before that the
    /// faucet sat at zero in every measurement run). The trip length is the
    /// one a person with that persona's attention would pick.
    /// </summary>
    public class BotExpeditionTests
    {
        private static readonly int[] Durations = ExpeditionRules.Durations;

        [Fact]
        public void AnAlwaysOnlinePlayerTakesTheMiddleTrip()
            => Assert.Equal(8, BotRules.ExpeditionHours(0, Durations));

        [Fact]
        public void ACasualTakesTheLongestTripBackByTheNextCheckIn()
            => Assert.Equal(8, BotRules.ExpeditionHours(8, Durations));

        [Fact]
        public void AnIdlerTakesTheLongestTrip()
            => Assert.Equal(12, BotRules.ExpeditionHours(24, Durations));

        [Fact]
        public void ACheckInShorterThanEveryTripStillSendsTheShortest()
            => Assert.Equal(4, BotRules.ExpeditionHours(2, Durations));

        [Fact]
        public void NoDurationsMeansNoTrip()
            => Assert.Equal(0, BotRules.ExpeditionHours(8, System.Array.Empty<int>()));
    }
}
