using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Who is an admin. The admin routes ban, unban and gift, so the answer must
    /// rest only on something nobody else can register.
    /// </summary>
    public class AdminIdentityTests
    {
        [Theory]
        [InlineData("Mivoru", true)]
        [InlineData("mivoru", false)]
        [InlineData("MIVORU", false)]
        [InlineData("Mivoru ", false)]
        [InlineData("", false)]
        [InlineData(null, false)]
        public void OnlyTheExactUsername_IsAdmin(string? username, bool expected)
            => Assert.Equal(expected, NetworkBroadcastSystem.IsAdmin(new PlayerRecord { Username = username }));

        [Fact]
        public void AnEmailAddress_NeverMakesAnAdmin()
        {
            // Registration by e-mail does not prove the address is yours.
            Assert.False(NetworkBroadcastSystem.IsAdmin(new PlayerRecord { Username = "someone", Email = "admin@example.com" }));
            Assert.False(NetworkBroadcastSystem.IsAdmin(null));
        }
    }
}
