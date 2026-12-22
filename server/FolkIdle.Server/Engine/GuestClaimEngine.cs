using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    public enum GuestClaimStartOutcome
    {
        /// <summary>A claim is pending; the mail with the link goes to the address.</summary>
        LinkMailed,
        /// <summary>The address already has an account; that address gets a mail with no link.</summary>
        AddressTakenMailed,
        NotAGuest,
        InvalidEmail,
        InvalidUsername,
        InvalidPassword,
        UsernameInUse,
        AccountCapReached,
    }

    public enum GuestClaimConfirmOutcome
    {
        Success,
        /// <summary>No such link, an older link, a spent link or an expired one.</summary>
        LinkInvalidOrExpired,
        AlreadyClaimed,
        EmailInUse,
        UsernameInUse,
    }

    /// <summary>What a start prepared. Nothing is saved until the caller has sent the mail.</summary>
    public sealed record GuestClaimStart(
        GuestClaimStartOutcome Outcome, string? Token, string EmailNormalized, long RetryAfterSeconds,
        GuestClaimPending? Pending = null);

    /// <summary>
    /// The claim row a start will write once its mail has left
    /// (GuestClaimEngine.CommitStartAsync). Present for LinkMailed and
    /// AddressTakenMailed only.
    /// </summary>
    public sealed record GuestClaimPending(
        Guid AccountId, long PlayerId, string EmailNormalized, string Username,
        string TokenHash, string PasswordHash, long CreatedEpoch, long ExpiresAtEpoch);

    public sealed record GuestClaimConfirm(
        GuestClaimConfirmOutcome Outcome, Guid AccountId, long PlayerId, string NewNonce, string Email);

    /// <summary>
    /// N4: a guest keeps their game by attaching an email and a password to
    /// it, in place. Design and threat model:
    /// docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md.
    /// </summary>
    /// <remarks>
    /// Modul: TWO ACCOUNTS ARE NEVER MERGED (owner rule). The claim writes
    /// credentials onto the guest's own PlayerRecords row and touches nothing
    /// else: the account id, the player id and every row keyed by them stay
    /// where they are. When the address belongs to another account, the guest
    /// stays a guest and that account is not read beyond "does it exist".
    ///
    /// Modul: THE MAILBOX DECIDES (owner decision 1). A start stores a pending
    /// claim and mails a link; only POST .../confirm with that link's token
    /// binds anything. Somebody holding a copy of the guest's device id can
    /// start a claim but cannot finish one.
    ///
    /// Modul: NOTHING FROM THE GUEST ERA SURVIVES (owner decision 2). The
    /// completing transaction replaces the session nonce, clears DeviceId and
    /// revokes every refresh token, and the caller must then evict the cached
    /// nonce and close the socket (EvictAccountSessionAsync): the nonce cache
    /// lives in memory, and a database write alone leaves every pre-claim
    /// token valid until a restart. No session is issued; the player signs in
    /// with the new password.
    /// </remarks>
    public static class GuestClaimEngine
    {
        /// <summary>30 minutes: the link is for "open your mail now".</summary>
        public const long TokenLifetimeSeconds = 1800L;

        public const int MailsPerAccountPerHour = 3;

        public const int MailsPerAddressPerHour = 3;

        public const long CapWindowSeconds = 3600L;

        /// <summary>
        /// A pure guest: signed in by device only, no password, no address and
        /// no external identity. Anything else already has a way back in.
        /// </summary>
        public static bool IsPureGuest(PlayerRecord player)
            => string.IsNullOrEmpty(player.PasswordHash)
               && string.IsNullOrEmpty(player.Email)
               && string.IsNullOrEmpty(player.ExternalProviderId);

        /// <summary>
        /// Validates a start and prepares the pending claim WITHOUT writing
        /// anything. The caller reserves the send caps (GuestClaimMailCap),
        /// sends the mail, then writes the claim with CommitStartAsync; when
        /// the mail cannot be sent nothing is written and the reservation is
        /// given back, so no link exists that nobody received.
        /// </summary>
        /// <remarks>
        /// Modul: B2 (2026-12-14). This used to STAGE the row on the context
        /// and count the mail into it, for the caller to save after sending:
        /// a read-modify-write that concurrent starts passed together. The
        /// account count read here is now only the durable floor that
        /// survives a Redis restart; the cap that concurrent starts cannot
        /// pass is the atomic reservation in GuestClaimMailCap.
        /// </remarks>
        public static async Task<GuestClaimStart> PrepareStartAsync(
            FolkIdleDbContext db, long playerId, string email, string username, string password, long nowEpoch)
        {
            string normalizedEmail = AuthenticationEngine.NormalizeEmail(email);
            if (!AuthenticationEngine.IsValidEmailFormat(normalizedEmail))
            {
                return new GuestClaimStart(GuestClaimStartOutcome.InvalidEmail, null, string.Empty, 0L);
            }

            // The same rule as registration (AuthenticationEngine.RegisterWithEmailAsync).
            string trimmedUsername = (username ?? string.Empty).Trim();
            if (trimmedUsername.Length < 3 || trimmedUsername.Length > 20 || trimmedUsername.Contains('@'))
            {
                return new GuestClaimStart(GuestClaimStartOutcome.InvalidUsername, null, normalizedEmail, 0L);
            }

            if (!PasswordPolicy.IsAcceptable(password))
            {
                return new GuestClaimStart(GuestClaimStartOutcome.InvalidPassword, null, normalizedEmail, 0L);
            }

            var player = await db.PlayerRecords.AsNoTracking().FirstOrDefaultAsync(p => p.Id == playerId);
            if (player == null || !IsPureGuest(player))
            {
                return new GuestClaimStart(GuestClaimStartOutcome.NotAGuest, null, normalizedEmail, 0L);
            }

            // A username is public on every board, and registration already
            // answers "taken", so saying it here reveals nothing new.
            string loweredUsername = trimmedUsername.ToLower();
            if (await db.PlayerRecords.AnyAsync(p => p.Username != null && p.Username.ToLower() == loweredUsername && p.Id != playerId))
            {
                return new GuestClaimStart(GuestClaimStartOutcome.UsernameInUse, null, normalizedEmail, 0L);
            }

            var row = await db.GuestAccountClaims.AsNoTracking().FirstOrDefaultAsync(c => c.AccountId == player.PlayerGuid);
            if (row != null
                && nowEpoch - row.WindowStartedEpoch < CapWindowSeconds
                && row.MailsSentInWindow >= MailsPerAccountPerHour)
            {
                long retryAfter = Math.Max(1L, row.WindowStartedEpoch + CapWindowSeconds - nowEpoch);
                return new GuestClaimStart(GuestClaimStartOutcome.AccountCapReached, null, normalizedEmail, retryAfter);
            }

            // Modul: A TAKEN ADDRESS LOOKS FREE FROM OUTSIDE (design 4.5). The
            // response is the same 202 either way; the difference goes to the
            // mailbox, whose owner may know it. The row loses any live link -
            // its token is emptied - so only the newest start ever has one.
            bool addressTaken = await db.PlayerRecords.AnyAsync(p => p.Email == normalizedEmail);
            if (addressTaken)
            {
                var noLink = new GuestClaimPending(player.PlayerGuid, player.Id, normalizedEmail, trimmedUsername,
                    string.Empty, string.Empty, nowEpoch, nowEpoch + TokenLifetimeSeconds);
                return new GuestClaimStart(GuestClaimStartOutcome.AddressTakenMailed, null, normalizedEmail, 0L, noLink);
            }

            string token = PasswordResetEngine.GenerateToken();
            var pending = new GuestClaimPending(player.PlayerGuid, player.Id, normalizedEmail, trimmedUsername,
                PasswordResetEngine.HashToken(token), PasswordHasher.Hash(password), nowEpoch, nowEpoch + TokenLifetimeSeconds);
            return new GuestClaimStart(GuestClaimStartOutcome.LinkMailed, token, normalizedEmail, 0L, pending);
        }

        /// <summary>
        /// Counts one mail into the account's window in Postgres BEFORE it is
        /// sent, or refuses when the window is full. True: reserved, send it
        /// (and give it back with <see cref="ReleaseMailAsync"/> only when the
        /// mail provably did not leave). False: the account's cap is full.
        /// </summary>
        /// <remarks>
        /// Modul: THE DURABLE COUNT COMES BEFORE THE MAIL (post-Yule sprint,
        /// 2026-12-14). The first B2 pass counted the mail into this row only
        /// in the commit AFTER the send, so a commit that failed once the mail
        /// had left was counted by Redis alone - and production Redis keeps
        /// nothing across a restart. A failed commit plus a restart in the same
        /// hour gave the account a fourth mail
        /// (GuestClaimRateLimitTests.ACommitThatFails_ThenARedisRestart...,
        /// measured 4 mails before this change). Now the row counts first, in
        /// one conditional upsert, so whatever fails afterwards the count is
        /// already on disk.
        ///
        /// Modul: ONE STATEMENT, ATOMIC UNDER CONCURRENCY. ON CONFLICT takes
        /// the row lock and evaluates the WHERE on the row as it is after any
        /// concurrent reservation committed, so twenty concurrent reservations
        /// of one account pass exactly MailsPerAccountPerHour times
        /// (TwentyConcurrentReservations_PassExactlyTheCap). An existing row
        /// keeps its live link here: only the commit replaces the link, so a
        /// start whose mail never leaves does not kill the previous link. A NEW
        /// row is inserted with no link (empty hashes) until its commit.
        ///
        /// Modul: the Redis reservation (GuestClaimMailCap) still runs first:
        /// it carries the per-ADDRESS cap, which has no durable row, and it is
        /// the cheap refusal. This row is the authority for the per-account cap.
        /// </remarks>
        public static async Task<bool> ReserveMailAsync(FolkIdleDbContext db, GuestClaimPending pending, long nowEpoch)
            => await db.Database.ExecuteSqlInterpolatedAsync($@"
INSERT INTO guest_account_claims
  (""AccountId"", ""PlayerId"", ""EmailNormalized"", ""Username"", ""PasswordHash"", ""TokenHash"",
   ""CreatedEpoch"", ""ExpiresAtEpoch"", ""MailsSentInWindow"", ""WindowStartedEpoch"")
VALUES
  ({pending.AccountId}, {pending.PlayerId}, {pending.EmailNormalized}, {pending.Username}, {string.Empty}, {string.Empty},
   {pending.CreatedEpoch}, {pending.ExpiresAtEpoch}, 1, {nowEpoch})
ON CONFLICT (""AccountId"") DO UPDATE SET
  ""MailsSentInWindow"" = CASE WHEN {nowEpoch} - guest_account_claims.""WindowStartedEpoch"" >= {CapWindowSeconds}
                             THEN 1 ELSE guest_account_claims.""MailsSentInWindow"" + 1 END,
  ""WindowStartedEpoch"" = CASE WHEN {nowEpoch} - guest_account_claims.""WindowStartedEpoch"" >= {CapWindowSeconds}
                              THEN {nowEpoch} ELSE guest_account_claims.""WindowStartedEpoch"" END
WHERE {nowEpoch} - guest_account_claims.""WindowStartedEpoch"" >= {CapWindowSeconds}
   OR guest_account_claims.""MailsSentInWindow"" < {MailsPerAccountPerHour}") == 1;

        /// <summary>
        /// Gives back a <see cref="ReserveMailAsync"/> whose mail provably did
        /// not leave. A row that this reservation created and that holds no
        /// link is removed, so a failed first start leaves nothing behind;
        /// otherwise the count goes down by one, never below zero.
        /// </summary>
        public static Task<int> ReleaseMailAsync(FolkIdleDbContext db, Guid accountId)
            => db.Database.ExecuteSqlInterpolatedAsync($@"
WITH gone AS (
  DELETE FROM guest_account_claims
  WHERE ""AccountId"" = {accountId} AND ""TokenHash"" = '' AND ""PasswordHash"" = '' AND ""MailsSentInWindow"" <= 1
  RETURNING 1)
UPDATE guest_account_claims SET ""MailsSentInWindow"" = ""MailsSentInWindow"" - 1
WHERE ""AccountId"" = {accountId} AND ""MailsSentInWindow"" > 0 AND NOT EXISTS (SELECT 1 FROM gone)");

        /// <summary>
        /// Writes the pending claim of a start whose mail has left: the link,
        /// the address, the username and the password hash. The mail was
        /// already counted by <see cref="ReserveMailAsync"/>; this counts
        /// nothing.
        /// </summary>
        /// <remarks>
        /// Modul: AN UPDATE OF THE RESERVED ROW (post-Yule sprint). The row
        /// exists because the reservation wrote it; if this statement fails
        /// after the mail left, the count stands and the mailed link is dead
        /// (its hash was never stored). The last commit holds the live link,
        /// which is "only the newest link works" under concurrency. Zero rows
        /// means the reservation's row vanished, which no path does: it throws,
        /// so the start answers 500 rather than 202 with no link behind it.
        /// </remarks>
        public static async Task CommitStartAsync(FolkIdleDbContext db, GuestClaimPending pending, long nowEpoch)
        {
            int rows = await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE guest_account_claims SET
  ""PlayerId"" = {pending.PlayerId},
  ""EmailNormalized"" = {pending.EmailNormalized},
  ""Username"" = {pending.Username},
  ""PasswordHash"" = {pending.PasswordHash},
  ""TokenHash"" = {pending.TokenHash},
  ""CreatedEpoch"" = {pending.CreatedEpoch},
  ""ExpiresAtEpoch"" = {pending.ExpiresAtEpoch}
WHERE ""AccountId"" = {pending.AccountId}");
            if (rows != 1)
                throw new InvalidOperationException("The guest claim's reserved row is missing at commit.");
        }

        /// <summary>
        /// What the /claim page shows before Confirm: the masked address and
        /// the username. Changes nothing. Null when the link is not live.
        /// </summary>
        public static async Task<(string MaskedEmail, string Username)?> PreviewAsync(
            FolkIdleDbContext db, string token, long nowEpoch)
        {
            if (string.IsNullOrEmpty(token)) return null;
            string hash = PasswordResetEngine.HashToken(token);
            var row = await db.GuestAccountClaims.AsNoTracking().FirstOrDefaultAsync(c => c.TokenHash == hash);
            if (row == null || row.ExpiresAtEpoch <= nowEpoch) return null;
            return (MaskEmail(row.EmailNormalized), row.Username);
        }

        /// <summary>
        /// Binds the pending claim's address, username and password to the
        /// guest account, in one Serializable transaction (design 4.7).
        /// </summary>
        public static async Task<GuestClaimConfirm> ConfirmAsync(
            RetryingDbContextOptions authOptions, string token, long nowEpoch)
        {
            var none = new GuestClaimConfirm(GuestClaimConfirmOutcome.LinkInvalidOrExpired, Guid.Empty, 0L, string.Empty, string.Empty);
            if (string.IsNullOrEmpty(token)) return none;
            string hash = PasswordResetEngine.HashToken(token);

            await using var db = new FolkIdleDbContext(authOptions.Options);
            var strategy = db.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                // A retry starts from the token lookup again, so a retry after
                // a commit that did succeed finds no row and answers "link
                // spent" rather than binding twice.
                db.ChangeTracker.Clear();
                using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
                try
                {
                    var claim = await db.GuestAccountClaims.FirstOrDefaultAsync(c => c.TokenHash == hash);
                    if (claim == null || claim.ExpiresAtEpoch <= nowEpoch || claim.PasswordHash.Length == 0)
                    {
                        await transaction.SafeRollbackAsync();
                        return none;
                    }

                    // The row lock serialises two confirms of one account (two
                    // tabs, a double click): the second waits here and then
                    // sees the claim already gone.
                    var locked = await db.PlayerRecords
                        .FromSqlInterpolated($"SELECT * FROM \"PlayerRecords\" WHERE \"PlayerGuid\" = {claim.AccountId} FOR UPDATE")
                        .ToListAsync();
                    var player = locked.FirstOrDefault();
                    if (player == null)
                    {
                        db.GuestAccountClaims.Remove(claim);
                        await db.SaveChangesAsync();
                        await transaction.CommitAsync();
                        return none;
                    }

                    if (!IsPureGuest(player))
                    {
                        db.GuestAccountClaims.Remove(claim);
                        await db.SaveChangesAsync();
                        await transaction.CommitAsync();
                        return new GuestClaimConfirm(GuestClaimConfirmOutcome.AlreadyClaimed, player.PlayerGuid, player.Id, string.Empty, string.Empty);
                    }

                    // Somebody registered the address, or took the name, between
                    // start and confirm. Nothing changes; the guest stays a guest.
                    if (await db.PlayerRecords.AnyAsync(p => p.Email == claim.EmailNormalized && p.Id != player.Id))
                    {
                        await transaction.SafeRollbackAsync();
                        return new GuestClaimConfirm(GuestClaimConfirmOutcome.EmailInUse, player.PlayerGuid, player.Id, string.Empty, string.Empty);
                    }
                    string claimedLower = claim.Username.ToLower();
                    if (await db.PlayerRecords.AnyAsync(p => p.Username != null && p.Username.ToLower() == claimedLower && p.Id != player.Id))
                    {
                        await transaction.SafeRollbackAsync();
                        return new GuestClaimConfirm(GuestClaimConfirmOutcome.UsernameInUse, player.PlayerGuid, player.Id, string.Empty, string.Empty);
                    }

                    string newNonce = AuthenticationEngine.GenerateSessionNonce();
                    player.Email = claim.EmailNormalized;
                    player.Username = claim.Username;
                    player.PasswordHash = claim.PasswordHash;
                    player.DeviceId = null;
                    player.CurrentSessionNonce = newNonce;
                    db.GuestAccountClaims.Remove(claim);
                    await db.SaveChangesAsync();

                    await db.PlayerRefreshTokens
                        .Where(t => t.AccountId == player.PlayerGuid && t.RevokedEpoch == 0L)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(t => t.RevokedEpoch, nowEpoch));

                    await transaction.CommitAsync();
                    return new GuestClaimConfirm(GuestClaimConfirmOutcome.Success, player.PlayerGuid, player.Id, newNonce, player.Email);
                }
                catch (DbUpdateException ex) when (ex.InnerException is Npgsql.PostgresException pgEx && pgEx.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation)
                {
                    // The unique indexes are the final arbiter of a race the
                    // checks above lost (design 4.5).
                    await transaction.SafeRollbackAsync();
                    string constraint = pgEx.ConstraintName ?? string.Empty;
                    var outcome = constraint.Contains("Username", StringComparison.OrdinalIgnoreCase)
                        ? GuestClaimConfirmOutcome.UsernameInUse
                        : GuestClaimConfirmOutcome.EmailInUse;
                    return new GuestClaimConfirm(outcome, Guid.Empty, 0L, string.Empty, string.Empty);
                }
            });
        }

        /// <summary>
        /// Deletes claims whose link has expired and whose send-cap window has
        /// closed. Rows inside the window are kept, or deleting them would
        /// reset the cap.
        /// </summary>
        public static Task<int> SweepAsync(FolkIdleDbContext db, long nowEpoch)
            => db.GuestAccountClaims
                .Where(c => c.ExpiresAtEpoch <= nowEpoch && c.WindowStartedEpoch <= nowEpoch - CapWindowSeconds)
                .ExecuteDeleteAsync();

        /// <summary>"p***@example.com": enough to recognise one's own address.</summary>
        public static string MaskEmail(string email)
        {
            int at = email.IndexOf('@');
            if (at <= 0) return "***";
            return email[0] + "***" + email.Substring(at);
        }

        /// <summary>
        /// The link mail. Plain text only: a mail provider's click tracking
        /// rewrites links in the HTML part, and a rewritten link would hand
        /// the provider the token (design 4.4b). The token is in the fragment.
        /// </summary>
        public static string BuildLinkMailBody(string claimUrl)
        {
            return
                "Somebody asked to attach this address to a FolkIdle game played as a guest.\n\n" +
                "If it was you, open this link within 30 minutes and press Confirm:\n\n" +
                claimUrl + "\n\n" +
                "Opening the link changes nothing until you press Confirm. Only the latest link works.\n" +
                "After you confirm, the guest sign-in stops working everywhere and you sign in with this address and your new password.\n\n" +
                "If it was not you, ignore this mail. Nothing has changed.\n";
        }

        /// <summary>The mail to an address that already has an account. No link, nothing to do.</summary>
        public static string BuildAddressTakenMailBody()
        {
            return
                "Somebody asked to attach a FolkIdle guest game to this address.\n\n" +
                "This address already has a FolkIdle account, so nothing was attached. If it was you, " +
                "sign in to that account instead. The guest game stays on the device it was played on; " +
                "two accounts are never merged.\n\n" +
                "If it was not you, ignore this mail. Nothing has changed.\n";
        }
    }
}
