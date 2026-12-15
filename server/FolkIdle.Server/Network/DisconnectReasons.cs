using System.Collections.Concurrent;

namespace FolkIdle.Server.Network
{
    /// <summary>
    /// The close reasons the server sends when IT ends a live session, and what
    /// each one asks the client to do.
    /// </summary>
    /// <remarks>
    /// Modul: ONE REASON FOR EVERY KICK SIGNED HONEST PLAYERS OUT (2026-12-15).
    /// ForceDisconnect closed every kick with 1008 "Violent termination - token
    /// no longer valid", whatever the cause, and the client (connection.ts
    /// interpretClose) reads a 1008 naming the token as a dead login: sign-in
    /// screen, no retry. That is right for a security kick - an anti-cheat
    /// verdict, a blacklisted account, an invalid command - and wrong for a
    /// fault on the SERVER's side (a login dispatch that threw, a tick that
    /// threw, a migration dump that could not be read): a reconnect cures
    /// those, and the player was sent to a password form instead.
    ///
    /// Two kinds now, and only two:
    ///
    /// - SECURITY (ForceDisconnect, unchanged wording): 1008 and the word
    ///   "token". The client stops and shows sign-in. Every caller that existed
    ///   before stays here unless it is listed as a server fault.
    /// - SERVER FAULT (ForceDisconnectRetryable): 1011 Internal Error with a
    ///   reason that does NOT name the token. Every client already reconnects
    ///   on a 1011 with backoff, and a reconnect is a full handshake again -
    ///   JWT signature and expiry, the session nonce, the blacklist - so a
    ///   revoked or stolen token gains nothing from the retry.
    ///
    /// The retry cannot loop forever: <see cref="RetryableKickBudget"/> lets a
    /// player have <see cref="RetryableKickBudget.MaxKicks"/> server-fault kicks
    /// in <see cref="RetryableKickBudget.WindowMs"/>, and the next one inside
    /// that window is sent as a SECURITY kick, which stops every client,
    /// including the ones already released that do not cap their own retries.
    ///
    /// The handshake's own refusals ("Invalid or expired token", "Session
    /// revoked - token no longer valid", "Unknown account", "Account
    /// blacklisted") and "Superseded by a new login" are not routed through
    /// here and keep their wording.
    /// </remarks>
    public static class DisconnectReasons
    {
        /// <summary>The security kick. Must keep the word "token" (connection.ts).</summary>
        public const string Security = "Violent termination - token no longer valid";

        /// <summary>A fault on the server's side. Must NOT contain the word "token".</summary>
        public const string ServerFault = "Server error - reconnecting";
    }

    /// <summary>
    /// How many retryable (server-fault) kicks one player may take before the
    /// next is escalated to a security kick. Pure apart from its own map.
    /// </summary>
    public sealed class RetryableKickBudget
    {
        public const int MaxKicks = 5;
        public const long WindowMs = 120_000;

        private readonly ConcurrentDictionary<long, (int Count, long FirstMs)> _kicks = new();

        /// <summary>
        /// Records one server-fault kick at <paramref name="nowMs"/> and returns
        /// true when it must be ESCALATED (the budget for the window is spent).
        /// A window starts at the first kick and resets once it has passed.
        /// </summary>
        public bool RecordAndCheckEscalate(long playerId, long nowMs)
        {
            var entry = _kicks.AddOrUpdate(
                playerId,
                _ => (1, nowMs),
                (_, old) => nowMs - old.FirstMs >= WindowMs ? (1, nowMs) : (old.Count + 1, old.FirstMs));
            return entry.Count > MaxKicks;
        }
    }
}
