using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// N4, the guest claim, at the engine: plan items 1, 3-15 and 18 of
    /// docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md section 5.
    /// The HTTP and WebSocket half (2, 16, 17, 19, the per-address cap) is
    /// GuestClaimHttpTests.
    /// </summary>
    /// <remarks>
    /// Modul: every account here has its own Guid-derived address and name, so
    /// the shared fixture database can hold them beside other tests' rows.
    /// </remarks>
    [Collection("Postgres collection")]
    public class GuestClaimTests
    {
        private const string Password = "a long enough password";
        private readonly PostgresTestFixture _fixture;

        public GuestClaimTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        private static string NewEmail() => $"claim_{Guid.NewGuid():N}@example.com";

        private static string NewName() => "g" + Guid.NewGuid().ToString("N").Substring(0, 12);

        private static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        private async Task<(long PlayerId, Guid AccountId, string DeviceId)> NewGuestAsync()
        {
            string deviceId = "claim-device-" + Guid.NewGuid().ToString("N");
            var (playerId, accountId) = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, deviceId);
            return (playerId, accountId, deviceId);
        }

        /// <summary>Prepares a start and writes it, as the handler does after the mail went out.</summary>
        private async Task<GuestClaimStart> StartAsync(long playerId, string email, string username, long? now = null)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            long at = now ?? Now;
            var start = await GuestClaimEngine.PrepareStartAsync(db, playerId, email, username, Password, at);
            if (start.Pending != null)
            {
                Assert.True(await GuestClaimEngine.ReserveMailAsync(db, start.Pending, at), "the durable reservation refused a start the floor let through");
                await GuestClaimEngine.CommitStartAsync(db, start.Pending, at);
            }
            return start;
        }

        private async Task<PlayerRecord> ReadPlayerAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId);
        }

        private async Task<string> SnapshotAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var characters = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId).Select(c => c.Id).OrderBy(i => i).ToListAsync();
            var commodities = await db.CommodityRecords.AsNoTracking().Where(c => c.PlayerId == playerId).OrderBy(c => c.ItemId).Select(c => c.ItemId + "=" + c.Quantity).ToListAsync();
            return string.Join(",", characters) + "|" + string.Join(",", commodities);
        }

        // 1, 3, 4: the claim keeps every row, binds the credentials, ends the
        // guest era, and the password then signs in to the same player.
        [Fact]
        public async Task AClaim_KeepsTheGame_BindsTheCredentials_AndUnbindsTheDevice()
        {
            var guest = await NewGuestAsync();
            string before = await SnapshotAsync(guest.PlayerId);
            Assert.Contains("gold=", before);
            var refresh = await AuthenticationEngine.IssueRefreshTokenAsync(_fixture.RetryingOptions, guest.AccountId, "dev");
            string nonceBefore = (await ReadPlayerAsync(guest.PlayerId)).CurrentSessionNonce ?? string.Empty;

            string email = NewEmail(), name = NewName();
            var start = await StartAsync(guest.PlayerId, email.ToUpperInvariant(), name);
            Assert.Equal(GuestClaimStartOutcome.LinkMailed, start.Outcome);
            Assert.Equal(email, start.EmailNormalized);

            // Starting binds nothing.
            var pending = await ReadPlayerAsync(guest.PlayerId);
            Assert.Null(pending.Email);
            Assert.Null(pending.PasswordHash);
            Assert.Equal(guest.DeviceId, pending.DeviceId);

            var done = await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now);
            Assert.Equal(GuestClaimConfirmOutcome.Success, done.Outcome);
            Assert.Equal(guest.AccountId, done.AccountId);
            Assert.Equal(guest.PlayerId, done.PlayerId);

            var claimed = await ReadPlayerAsync(guest.PlayerId);
            Assert.Equal(guest.AccountId, claimed.PlayerGuid);
            Assert.Equal(email, claimed.Email);
            Assert.Equal(name, claimed.Username);
            Assert.True(PasswordHasher.Verify(Password, claimed.PasswordHash));
            Assert.Null(claimed.DeviceId);
            Assert.Equal(done.NewNonce, claimed.CurrentSessionNonce);
            Assert.NotEqual(nonceBefore, claimed.CurrentSessionNonce);
            Assert.Equal(before, await SnapshotAsync(guest.PlayerId));

            // 2 (refresh half): the guest-era refresh token is dead.
            var redeemed = await AuthenticationEngine.RedeemRefreshTokenAsync(_fixture.RetryingOptions, refresh.Token);
            Assert.NotEqual(AuthenticationEngine.RefreshOutcome.Rotated, redeemed.Outcome);

            // The claim row is gone with the binding.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.False(await db.GuestAccountClaims.AnyAsync(c => c.AccountId == guest.AccountId));
            }

            // 3: the password signs in to the same player.
            var login = await AuthenticationEngine.LoginWithEmailAsync(_fixture.RetryingOptions, email, Password, null);
            Assert.Equal(EmailLoginOutcome.Success, login.Outcome);
            Assert.Equal(guest.PlayerId, login.PlayerId);

            // 4: the old device id reaches a NEW, empty guest, not this account.
            var (otherPlayer, _) = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, guest.DeviceId);
            Assert.NotEqual(guest.PlayerId, otherPlayer);
        }

        // 5 and 15: a taken address answers like a free one, binds nothing,
        // and leaves the other account exactly as it was.
        [Fact]
        public async Task ATakenAddress_GetsNoLink_AndNeitherAccountChanges()
        {
            string email = NewEmail();
            var owner = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, email, NewName(), Password, null);
            Assert.Equal(EmailRegisterOutcome.Success, owner.Outcome);
            var ownerBefore = await ReadPlayerAsync(owner.PlayerId);
            string ownerRows = await SnapshotAsync(owner.PlayerId);

            var guest = await NewGuestAsync();
            var start = await StartAsync(guest.PlayerId, email, NewName());
            Assert.Equal(GuestClaimStartOutcome.AddressTakenMailed, start.Outcome);
            Assert.Null(start.Token);

            var guestAfter = await ReadPlayerAsync(guest.PlayerId);
            Assert.True(GuestClaimEngine.IsPureGuest(guestAfter));
            var ownerAfter = await ReadPlayerAsync(owner.PlayerId);
            Assert.Equal(ownerBefore.PasswordHash, ownerAfter.PasswordHash);
            Assert.Equal(ownerBefore.CurrentSessionNonce, ownerAfter.CurrentSessionNonce);
            Assert.Equal(ownerBefore.DeviceId, ownerAfter.DeviceId);
            Assert.Equal(ownerRows, await SnapshotAsync(owner.PlayerId));

            // A token-less row can never be confirmed, even by an empty token.
            Assert.Equal(GuestClaimConfirmOutcome.LinkInvalidOrExpired, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, string.Empty, Now)).Outcome);
        }

        // 6: the address is registered between start and confirm.
        [Fact]
        public async Task AnAddressTakenBeforeConfirm_ChangesNothing()
        {
            var guest = await NewGuestAsync();
            string email = NewEmail();
            var start = await StartAsync(guest.PlayerId, email, NewName());
            Assert.Equal(GuestClaimStartOutcome.LinkMailed, start.Outcome);

            var racer = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, email, NewName(), Password, null);
            Assert.Equal(EmailRegisterOutcome.Success, racer.Outcome);

            var done = await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now);
            Assert.Equal(GuestClaimConfirmOutcome.EmailInUse, done.Outcome);
            var after = await ReadPlayerAsync(guest.PlayerId);
            Assert.True(GuestClaimEngine.IsPureGuest(after));
            Assert.Equal(guest.DeviceId, after.DeviceId);
        }

        // 7 and 8: a spent link and an expired link.
        [Fact]
        public async Task ASpentLink_AndAnExpiredLink_AreRefused()
        {
            var guest = await NewGuestAsync();
            var start = await StartAsync(guest.PlayerId, NewEmail(), NewName());
            Assert.Equal(GuestClaimConfirmOutcome.Success, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now)).Outcome);
            Assert.Equal(GuestClaimConfirmOutcome.LinkInvalidOrExpired, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now)).Outcome);

            var late = await NewGuestAsync();
            var lateStart = await StartAsync(late.PlayerId, NewEmail(), NewName());
            var expired = await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, lateStart.Token!, Now + GuestClaimEngine.TokenLifetimeSeconds + 1);
            Assert.Equal(GuestClaimConfirmOutcome.LinkInvalidOrExpired, expired.Outcome);
            Assert.True(GuestClaimEngine.IsPureGuest(await ReadPlayerAsync(late.PlayerId)));
        }

        // 9: only the newest link works.
        [Fact]
        public async Task ASecondStart_KillsTheFirstLink()
        {
            var guest = await NewGuestAsync();
            var first = await StartAsync(guest.PlayerId, NewEmail(), NewName());
            var second = await StartAsync(guest.PlayerId, NewEmail(), NewName());

            Assert.Equal(GuestClaimConfirmOutcome.LinkInvalidOrExpired, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, first.Token!, Now)).Outcome);
            Assert.Equal(GuestClaimConfirmOutcome.Success, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, second.Token!, Now)).Outcome);
            Assert.Equal(second.EmailNormalized, (await ReadPlayerAsync(guest.PlayerId)).Email);
        }

        // 10: two confirms of one link at once - exactly one binds.
        [Fact]
        public async Task TwoConcurrentConfirms_ExactlyOneSucceeds()
        {
            var guest = await NewGuestAsync();
            var start = await StartAsync(guest.PlayerId, NewEmail(), NewName());

            var results = await Task.WhenAll(Enumerable.Range(0, 4)
                .Select(_ => Task.Run(() => GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now))));

            Assert.Equal(1, results.Count(r => r.Outcome == GuestClaimConfirmOutcome.Success));
            Assert.All(results.Where(r => r.Outcome != GuestClaimConfirmOutcome.Success),
                r => Assert.Contains(r.Outcome, new[] { GuestClaimConfirmOutcome.LinkInvalidOrExpired, GuestClaimConfirmOutcome.AlreadyClaimed }));
        }

        // 11 and 12: only a pure guest may start.
        [Fact]
        public async Task OnlyAPureGuest_MayStart()
        {
            var guest = await NewGuestAsync();
            var start = await StartAsync(guest.PlayerId, NewEmail(), NewName());
            await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now);
            Assert.Equal(GuestClaimStartOutcome.NotAGuest, (await StartAsync(guest.PlayerId, NewEmail(), NewName())).Outcome);

            var registered = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, NewEmail(), NewName(), Password, null);
            Assert.Equal(GuestClaimStartOutcome.NotAGuest, (await StartAsync(registered.PlayerId, NewEmail(), NewName())).Outcome);

            var oauth = await NewGuestAsync();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var row = await db.PlayerRecords.SingleAsync(p => p.Id == oauth.PlayerId);
                row.ProviderType = 1;
                row.ExternalProviderId = "ext-" + Guid.NewGuid().ToString("N");
                await db.SaveChangesAsync();
            }
            Assert.Equal(GuestClaimStartOutcome.NotAGuest, (await StartAsync(oauth.PlayerId, NewEmail(), NewName())).Outcome);
        }

        [Fact]
        public async Task TheStart_ChecksTheSameRulesAsRegistration()
        {
            var guest = await NewGuestAsync();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(GuestClaimStartOutcome.InvalidEmail, (await GuestClaimEngine.PrepareStartAsync(db, guest.PlayerId, "not-an-address", NewName(), Password, Now)).Outcome);
            Assert.Equal(GuestClaimStartOutcome.InvalidUsername, (await GuestClaimEngine.PrepareStartAsync(db, guest.PlayerId, NewEmail(), "me@x", Password, Now)).Outcome);
            Assert.Equal(GuestClaimStartOutcome.InvalidPassword, (await GuestClaimEngine.PrepareStartAsync(db, guest.PlayerId, NewEmail(), NewName(), "short", Now)).Outcome);

            string taken = NewName();
            await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, NewEmail(), taken, Password, null);
            Assert.Equal(GuestClaimStartOutcome.UsernameInUse, (await GuestClaimEngine.PrepareStartAsync(db, guest.PlayerId, NewEmail(), taken, Password, Now)).Outcome);
            // The same name in another letter case is the same name.
            Assert.Equal(GuestClaimStartOutcome.UsernameInUse, (await GuestClaimEngine.PrepareStartAsync(db, guest.PlayerId, NewEmail(), taken.ToUpperInvariant(), Password, Now)).Outcome);
            var twin = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, NewEmail(), taken.ToUpperInvariant(), Password, null);
            Assert.Equal(EmailRegisterOutcome.UsernameInUse, twin.Outcome);
        }

        // 13 (per account): the fourth mail inside the hour is refused, and
        // the window reopens after it.
        [Fact]
        public async Task TheFourthStartInAnHour_IsRefused()
        {
            var guest = await NewGuestAsync();
            long t0 = Now;
            for (int i = 0; i < GuestClaimEngine.MailsPerAccountPerHour; i++)
            {
                Assert.Equal(GuestClaimStartOutcome.LinkMailed, (await StartAsync(guest.PlayerId, NewEmail(), NewName(), t0 + i)).Outcome);
            }

            var capped = await StartAsync(guest.PlayerId, NewEmail(), NewName(), t0 + 10);
            Assert.Equal(GuestClaimStartOutcome.AccountCapReached, capped.Outcome);
            Assert.InRange(capped.RetryAfterSeconds, 1L, GuestClaimEngine.CapWindowSeconds);

            Assert.Equal(GuestClaimStartOutcome.LinkMailed, (await StartAsync(guest.PlayerId, NewEmail(), NewName(), t0 + GuestClaimEngine.CapWindowSeconds)).Outcome);
        }

        // 14: the pending claim (an address and a password hash) is in the
        // erasure plan. AccountErasurePlanGuardTests is the negative control:
        // it fails for any table with a PlayerId column left out.
        [Fact]
        public void APendingClaim_IsErasedWithTheAccount()
        {
            Assert.Contains("guest_account_claims", AccountErasurePlan.DeletedByPlayerId);
        }

        [Fact]
        public async Task ThePreview_ShowsAMaskedAddress_AndChangesNothing()
        {
            var guest = await NewGuestAsync();
            string email = NewEmail(), name = NewName();
            var start = await StartAsync(guest.PlayerId, email, name);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var preview = await GuestClaimEngine.PreviewAsync(db, start.Token!, Now);
                Assert.NotNull(preview);
                Assert.Equal("c***@example.com", preview!.Value.MaskedEmail);
                Assert.Equal(name, preview.Value.Username);
                Assert.Null(await GuestClaimEngine.PreviewAsync(db, "not-a-token", Now));
            }

            Assert.True(GuestClaimEngine.IsPureGuest(await ReadPlayerAsync(guest.PlayerId)));
            Assert.Equal(GuestClaimConfirmOutcome.Success, (await GuestClaimEngine.ConfirmAsync(_fixture.RetryingOptions, start.Token!, Now)).Outcome);
        }

        // 18: the token rides in the fragment of a text-only mail.
        [Fact]
        public void TheLinkMail_IsTextOnly_WithTheTokenInTheFragment()
        {
            string body = GuestClaimEngine.BuildLinkMailBody("https://example.com/#claim=TOKEN");
            Assert.Contains("/#claim=TOKEN", body);
            Assert.DoesNotContain("?", body.Substring(body.IndexOf("https://", StringComparison.Ordinal)).Split('\n')[0]);

            string payload = ResendEmailSender.BuildPayloadJson("from@example.com", "to@example.com", "s", body);
            using var json = System.Text.Json.JsonDocument.Parse(payload);
            Assert.True(json.RootElement.TryGetProperty("text", out _));
            Assert.False(json.RootElement.TryGetProperty("html", out _));

            Assert.DoesNotContain("http", GuestClaimEngine.BuildAddressTakenMailBody());
        }
    }
}
