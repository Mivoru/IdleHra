using System;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace FolkIdle.Server.Network
{
    // Modul: N4, the guest claim (docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md).
    // Three POST routes and NO GET route: a mail scanner, a link preview or a
    // browser prefetch issues GETs, and none of them may complete a claim
    // (design 4.4a). All three are in the auth IP budget (RouteCoreAsync).
    // None of them logs a request body or a token.
    public partial class NetworkBroadcastSystem
    {
        internal const string GuestClaimStartPath = "/api/v1/auth/claim-guest";
        internal const string GuestClaimPreviewPath = "/api/v1/auth/claim-guest/preview";
        internal const string GuestClaimConfirmPath = "/api/v1/auth/claim-guest/confirm";

        /// <summary>
        /// POST claim-guest {email, username, password}, from the signed-in
        /// guest. Answers 202 "check your mail" whether or not the address
        /// already has an account (design 4.5).
        /// </summary>
        private async Task HandleGuestClaimStart(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId == 0L)
                {
                    context.Response.StatusCode = 401;
                    context.Response.Close();
                    return;
                }

                // Modul: NO MAIL, NO CLAIM. With the disabled sender the start
                // says so rather than promise a mail nothing sends (design 4.3).
                var sender = _serviceProvider.GetService<IEmailSender>();
                if (sender is null or DisabledEmailSender)
                {
                    await WriteGuestClaimAnswerAsync(context, 503, new { Reason = "MailUnavailable" });
                    return;
                }

                string email = string.Empty, username = string.Empty, password = string.Empty;
                try
                {
                    using var document = JsonDocument.Parse(await ReadBodyAsync(context));
                    if (document.RootElement.TryGetProperty("email", out var e)) email = e.GetString() ?? string.Empty;
                    if (document.RootElement.TryGetProperty("username", out var u)) username = u.GetString() ?? string.Empty;
                    if (document.RootElement.TryGetProperty("password", out var p)) password = p.GetString() ?? string.Empty;
                }
                catch (JsonException)
                {
                    context.Response.StatusCode = 400;
                    context.Response.Close();
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                long nowEpoch = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var start = await GuestClaimEngine.PrepareStartAsync(db, playerId, email, username, password, nowEpoch);

                switch (start.Outcome)
                {
                    case GuestClaimStartOutcome.NotAGuest:
                        await WriteGuestClaimAnswerAsync(context, 403, new { Reason = "NotAGuest" });
                        return;
                    case GuestClaimStartOutcome.UsernameInUse:
                        await WriteGuestClaimAnswerAsync(context, 409, new { Reason = "UsernameInUse" });
                        return;
                    case GuestClaimStartOutcome.AccountCapReached:
                        context.Response.Headers["Retry-After"] = start.RetryAfterSeconds.ToString();
                        await WriteGuestClaimAnswerAsync(context, 429, new { Reason = "TooManyMails" });
                        return;
                    case GuestClaimStartOutcome.InvalidEmail:
                    case GuestClaimStartOutcome.InvalidUsername:
                    case GuestClaimStartOutcome.InvalidPassword:
                        await WriteGuestClaimAnswerAsync(context, 400, new { Reason = start.Outcome.ToString() });
                        return;
                }

                // Modul: BOTH SEND CAPS ARE ONE ATOMIC REDIS STEP (B2,
                // GuestClaimMailCap): per account and per address across
                // accounts (design 4.8), reserved before the mail is sent, so
                // concurrent starts on any instance cannot pass together. It
                // FAILS CLOSED: without Redis nothing is sent, because an open
                // failure would let anybody mail a stranger without limit.
                // RedisTimeoutException is a TimeoutException, not a
                // RedisException, so both are caught; the old catch missed it
                // and answered 500.
                var pending = start.Pending!;
                var redis = _serviceProvider.GetService<IConnectionMultiplexer>();
                if (redis == null || !redis.IsConnected)
                {
                    await WriteGuestClaimAnswerAsync(context, 503, new { Reason = "MailUnavailable" });
                    return;
                }
                var redisDb = redis.GetDatabase();
                GuestClaimCapReservation reservation;
                try
                {
                    reservation = await GuestClaimMailCap.TryReserveAsync(redisDb, pending.AccountId, start.EmailNormalized);
                }
                catch (Exception ex) when (ex is RedisException or TimeoutException)
                {
                    await WriteGuestClaimAnswerAsync(context, 503, new { Reason = "MailUnavailable" });
                    return;
                }
                if (reservation.Outcome != GuestClaimCapOutcome.Reserved)
                {
                    // One answer for both caps. The account's own window is
                    // the caller's to know; the address cap may be about a
                    // stranger's mailbox, so it keeps the old fixed hour and
                    // does not reveal when that address was first mailed.
                    long retryAfter = reservation.Outcome == GuestClaimCapOutcome.AccountCapReached
                        ? reservation.RetryAfterSeconds
                        : GuestClaimEngine.CapWindowSeconds;
                    context.Response.Headers["Retry-After"] = retryAfter.ToString();
                    await WriteGuestClaimAnswerAsync(context, 429, new { Reason = "TooManyMails" });
                    return;
                }

                // Modul: THE DURABLE COUNT, BEFORE THE MAIL (post-Yule sprint
                // 2026-12-14, GuestClaimEngine.ReserveMailAsync). Redis alone
                // forgot a mail whose commit failed if Redis then restarted in
                // the same hour; the claim row now counts the mail before it
                // leaves. A failure here sends nothing and gives the Redis
                // reservation back, then answers 500 through the catch below.
                bool durable;
                try
                {
                    durable = await GuestClaimEngine.ReserveMailAsync(db, pending, nowEpoch);
                }
                catch
                {
                    try { await GuestClaimMailCap.ReleaseAsync(redisDb, pending.AccountId, start.EmailNormalized); }
                    catch (Exception releaseEx) { Console.WriteLine("Guest claim reservation not given back: " + releaseEx.GetType().Name); }
                    throw;
                }
                if (!durable)
                {
                    // Redis had lost this account's count (a restart) but the
                    // row had not: the row's window decides.
                    try { await GuestClaimMailCap.ReleaseAsync(redisDb, pending.AccountId, start.EmailNormalized); }
                    catch (Exception releaseEx) { Console.WriteLine("Guest claim reservation not given back: " + releaseEx.GetType().Name); }
                    var full = await db.GuestAccountClaims.AsNoTracking().FirstOrDefaultAsync(c => c.AccountId == pending.AccountId);
                    long rowRetry = full == null ? GuestClaimEngine.CapWindowSeconds
                        : Math.Max(1L, full.WindowStartedEpoch + GuestClaimEngine.CapWindowSeconds - nowEpoch);
                    context.Response.Headers["Retry-After"] = rowRetry.ToString();
                    await WriteGuestClaimAnswerAsync(context, 429, new { Reason = "TooManyMails" });
                    return;
                }

                bool sent;
                if (start.Outcome == GuestClaimStartOutcome.LinkMailed)
                {
                    // THE TOKEN TRAVELS IN THE FRAGMENT, like the reset link:
                    // a browser never sends it, so it is in no access log and
                    // no Referer header (design 4.4b).
                    string claimUrl = ResolveClientOrigin(context.Request) + "/#claim=" + start.Token;
                    sent = await sender.SendAsync(start.EmailNormalized, "Keep your FolkIdle guest game", GuestClaimEngine.BuildLinkMailBody(claimUrl));
                }
                else
                {
                    sent = await sender.SendAsync(start.EmailNormalized, "About your FolkIdle guest game", GuestClaimEngine.BuildAddressTakenMailBody());
                }

                if (!sent)
                {
                    // Nothing written, the reservation given back: a mail
                    // that never left must not spend either cap. (A sender
                    // that THROWS keeps the reservation: the mail may have
                    // left, and the safe error is one mail fewer.)
                    //
                    // Modul: the give-back is best effort, whatever it throws
                    // (B2 failure review 2026-12-14): a Redis gone between the
                    // reservation and here leaves the slot spent - one mail
                    // fewer, never one more - and the answer stays 503 rather
                    // than turning into a 500. A closed multiplexer threw a
                    // type the old RedisException/TimeoutException filter
                    // missed.
                    try { await GuestClaimMailCap.ReleaseAsync(redisDb, pending.AccountId, start.EmailNormalized); }
                    catch (Exception releaseEx)
                    {
                        Console.WriteLine("Guest claim reservation not given back: " + releaseEx.GetType().Name);
                    }
                    // The durable count too, on the same rule: best effort, and
                    // a failure leaves one mail fewer, never one more.
                    try { await GuestClaimEngine.ReleaseMailAsync(db, pending.AccountId); }
                    catch (Exception releaseEx)
                    {
                        Console.WriteLine("Guest claim durable count not given back: " + releaseEx.GetType().Name);
                    }
                    await WriteGuestClaimAnswerAsync(context, 503, new { Reason = "MailUnavailable" });
                    return;
                }

                // Modul: A FAILED COMMIT AFTER THE MAIL LEFT (B2 failure review
                // 2026-12-14) answers 500 through the catch below. The
                // reservation stays spent - the mail did leave - so the cap
                // still holds; the mailed link is dead because its hash was
                // never stored (preview answers 410), and the previous link,
                // if any, stays live. The claim row counted the mail before it
                // left (ReserveMailAsync), so a Redis restart cannot reopen
                // the window either; GuestClaimRateLimitTests pins all of this.
                await GuestClaimEngine.CommitStartAsync(db, pending, nowEpoch);

                // Modul: THE SWEEP IS HOUSEKEEPING. The mail has left and the
                // claim is written; a failing delete of OTHER accounts' expired
                // rows used to turn that success into a 500, which invites a
                // retry that spends another mail. The next start sweeps again.
                try
                {
                    await GuestClaimEngine.SweepAsync(db, nowEpoch);
                }
                catch (Exception sweepEx)
                {
                    Console.WriteLine("Guest claim sweep skipped: " + sweepEx.GetType().Name);
                }
                await WriteGuestClaimAnswerAsync(context, 202, new { EmailDelivery = true });
            }
            catch (Exception ex)
            {
                // The type only: a message could carry the address.
                Console.WriteLine("Guest claim start error: " + ex.GetType().Name);
                try { context.Response.StatusCode = 500; context.Response.Close(); } catch { }
            }
        }

        /// <summary>
        /// POST claim-guest/preview {token}: what the /claim page shows before
        /// Confirm. Changes nothing; 410 when the link is not live.
        /// </summary>
        private async Task HandleGuestClaimPreview(HttpListenerContext context)
        {
            try
            {
                string token = await ReadGuestClaimTokenAsync(context);
                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var preview = await GuestClaimEngine.PreviewAsync(db, token, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
                if (preview == null)
                {
                    await WriteGuestClaimAnswerAsync(context, 410, new { Reason = "LinkInvalidOrExpired" });
                    return;
                }

                await WriteGuestClaimAnswerAsync(context, 200, new { Email = preview.Value.MaskedEmail, Username = preview.Value.Username });
            }
            catch (Exception ex)
            {
                Console.WriteLine("Guest claim preview error: " + ex.GetType().Name);
                try { context.Response.StatusCode = 500; context.Response.Close(); } catch { }
            }
        }

        /// <summary>
        /// POST claim-guest/confirm {token}: binds the claim. Sent only by the
        /// /claim page's Confirm button. Issues no session (owner decision 2).
        /// </summary>
        private async Task HandleGuestClaimConfirm(HttpListenerContext context)
        {
            try
            {
                string token = await ReadGuestClaimTokenAsync(context);
                var authOptions = _serviceProvider.GetRequiredService<RetryingDbContextOptions>();
                var result = await GuestClaimEngine.ConfirmAsync(authOptions, token, DateTimeOffset.UtcNow.ToUnixTimeSeconds());

                if (result.Outcome == GuestClaimConfirmOutcome.Success)
                {
                    // Modul: AFTER THE COMMIT, THE CACHE. The nonce is in the
                    // database, but every handshake and REST call reads the
                    // in-memory cache; without this every pre-claim token stays
                    // valid until a restart, and the open socket keeps playing.
                    await EvictAccountSessionAsync(result.AccountId, result.NewNonce);
                    Console.WriteLine($"Guest claim completed for player {result.PlayerId}.");
                    await WriteGuestClaimAnswerAsync(context, 200, new { Email = result.Email });
                    return;
                }

                int status = result.Outcome == GuestClaimConfirmOutcome.LinkInvalidOrExpired ? 410 : 409;
                await WriteGuestClaimAnswerAsync(context, status, new { Reason = result.Outcome.ToString() });
            }
            catch (Exception ex)
            {
                Console.WriteLine("Guest claim confirm error: " + ex.GetType().Name);
                try { context.Response.StatusCode = 500; context.Response.Close(); } catch { }
            }
        }

        private async Task<string> ReadGuestClaimTokenAsync(HttpListenerContext context)
        {
            if (!context.Request.HasEntityBody) return string.Empty;
            try
            {
                using var document = JsonDocument.Parse(await ReadBodyAsync(context));
                return document.RootElement.TryGetProperty("token", out var t) ? (t.GetString() ?? string.Empty) : string.Empty;
            }
            catch (JsonException)
            {
                return string.Empty;
            }
        }

        private static async Task WriteGuestClaimAnswerAsync(HttpListenerContext context, int status, object body)
        {
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/json";
            await JsonSerializer.SerializeAsync(context.Response.OutputStream, body);
            context.Response.Close();
        }
    }
}
