using System;
using System.Threading.Tasks;
using StackExchange.Redis;

namespace FolkIdle.Server.Engine
{
    public enum GuestClaimCapOutcome
    {
        /// <summary>One mail is reserved on both counters; send it, or release it.</summary>
        Reserved,
        AccountCapReached,
        AddressCapReached,
    }

    public readonly record struct GuestClaimCapReservation(GuestClaimCapOutcome Outcome, long RetryAfterSeconds);

    /// <summary>
    /// The two send caps of a guest claim start - per guest account and per
    /// address - checked and spent in ONE atomic Redis step, so concurrent
    /// starts on any number of server instances cannot pass the cap together.
    /// </summary>
    /// <remarks>
    /// Modul: B2 (RC13 pre-night review 2026-12-13). The per-account cap used
    /// to live only in the Postgres claim row, read before the mail went out
    /// and written after it: a read-modify-write with no lock. Twenty starts
    /// fired at once all read "0 sent", all mailed, and the saves then lost
    /// each other's increments - or, on an account's FIRST start, all tried to
    /// insert the row and all but one answered 500 AFTER their mail had left.
    /// With twenty different addresses the per-address cap did not help
    /// either. So the slot is now RESERVED here before anything is sent and
    /// given back (ReleaseAsync) only when the mail provably did not leave.
    ///
    /// Modul: ONE SCRIPT FOR BOTH COUNTERS. A Lua script runs atomically in
    /// Redis: no other command interleaves between the check and the INCR,
    /// whichever instance sent it. Both caps are checked before either is
    /// spent, so a start refused by the address cap does not use up the
    /// account's allowance and the other way round. A refused start spends
    /// nothing (the old address counter kept counting refusals).
    ///
    /// Modul: THE WINDOW IS FIXED, starting at the first mail: the key gets its
    /// TTL on the INCR that creates it, exactly as GuestAccountClaim's
    /// WindowStartedEpoch did. A key found without a TTL (a process that died
    /// between the old code's INCR and EXPIRE) gets one here, or that address
    /// would be blocked forever.
    ///
    /// Modul: REDIS HAS NO PERSISTENCE IN PRODUCTION (compose: --save "",
    /// appendonly no). A Redis restart empties both counters. The Postgres row
    /// still counts the account's mails (GuestClaimEngine.CommitStartAsync,
    /// an atomic upsert) and PrepareStartAsync refuses on it first, so a
    /// restart cannot reopen an account's window; only the per-address count
    /// is lost with Redis, as it always was.
    ///
    /// Modul: the two keys are in different hash slots. Production runs one
    /// Redis node, where that is fine; a Redis Cluster would refuse the script
    /// with CROSSSLOT and the start would answer 503 (fail closed). Moving to
    /// a cluster needs a shared hash tag in both keys.
    /// </remarks>
    public static class GuestClaimMailCap
    {
        // KEYS[1] account counter, KEYS[2] address counter.
        // ARGV[1] account limit, ARGV[2] address limit, ARGV[3] window seconds.
        // Returns {0, 0} reserved, {1, ttl} account full, {2, ttl} address full.
        private const string ReserveScript = @"
local window = tonumber(ARGV[3])
for i = 1, 2 do
  if redis.call('TTL', KEYS[i]) == -1 then redis.call('EXPIRE', KEYS[i], window) end
end
local sentByAccount = tonumber(redis.call('GET', KEYS[1]) or '0')
if sentByAccount >= tonumber(ARGV[1]) then return {1, redis.call('TTL', KEYS[1])} end
local sentToAddress = tonumber(redis.call('GET', KEYS[2]) or '0')
if sentToAddress >= tonumber(ARGV[2]) then return {2, redis.call('TTL', KEYS[2])} end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], window) end
if redis.call('INCR', KEYS[2]) == 1 then redis.call('EXPIRE', KEYS[2], window) end
return {0, 0}";

        // Gives one reserved mail back. Never below zero, and nothing for a
        // key that has expired meanwhile (its window is gone anyway).
        private const string ReleaseScript = @"
for i = 1, 2 do
  local v = tonumber(redis.call('GET', KEYS[i]) or '0')
  if v > 0 then redis.call('DECR', KEYS[i]) end
end
return 0";

        public static string AccountKey(Guid accountId) => "guestclaim:acct:" + accountId.ToString("N");

        public static string AddressKey(string normalizedEmail) => "guestclaim:addr:" + PasswordResetEngine.HashToken(normalizedEmail);

        /// <summary>
        /// Reserves one mail for the account and the address, or says which
        /// cap is full and for how long. Throws what StackExchange.Redis
        /// throws (RedisException, RedisTimeoutException); the caller must
        /// then send nothing.
        /// </summary>
        public static async Task<GuestClaimCapReservation> TryReserveAsync(
            IDatabase redis, Guid accountId, string normalizedEmail,
            int accountLimit = GuestClaimEngine.MailsPerAccountPerHour,
            int addressLimit = GuestClaimEngine.MailsPerAddressPerHour,
            long windowSeconds = GuestClaimEngine.CapWindowSeconds)
        {
            var result = (RedisResult[])(await redis.ScriptEvaluateAsync(
                ReserveScript,
                new RedisKey[] { AccountKey(accountId), AddressKey(normalizedEmail) },
                new RedisValue[] { accountLimit, addressLimit, windowSeconds }))!;
            long code = (long)result[0];
            long ttl = Math.Max(1L, (long)result[1]);
            return code switch
            {
                0 => new GuestClaimCapReservation(GuestClaimCapOutcome.Reserved, 0L),
                1 => new GuestClaimCapReservation(GuestClaimCapOutcome.AccountCapReached, ttl),
                _ => new GuestClaimCapReservation(GuestClaimCapOutcome.AddressCapReached, ttl),
            };
        }

        /// <summary>Gives back a reservation whose mail did not leave.</summary>
        public static Task ReleaseAsync(IDatabase redis, Guid accountId, string normalizedEmail)
            => redis.ScriptEvaluateAsync(
                ReleaseScript,
                new RedisKey[] { AccountKey(accountId), AddressKey(normalizedEmail) });
    }
}
