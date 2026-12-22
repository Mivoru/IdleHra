using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// The server-side allowlist of test identities (masterplan P0-4): the one
    /// configured path, besides <c>--seed-dev</c> and the operator's
    /// <c>--mark-test</c>, that sets <see cref="PlayerRecord.IsTest"/>.
    ///
    /// Read from <c>FOLKIDLE_TEST_IDENTITIES</c>, a comma- or
    /// semicolon-separated list of entries:
    /// <list type="bullet">
    ///   <item><c>email:dev@folkidle.local</c> - one address, exact (case-insensitive);</item>
    ///   <item><c>device:e2e-smoke-guest-v1</c> - one guest device id, exact;</item>
    ///   <item><c>email-suffix:@folkidle.local</c> - every address ending in it.
    ///   It must start with '@', so it can only ever name a whole domain.</item>
    /// </list>
    ///
    /// Modul: EXACT IDENTITIES, NEVER A GUESS. The plan's rule is that test
    /// accounts are listed, not inferred: no "inactive for N days", no pattern
    /// a real player could fall into. The suffix form exists for dev boxes,
    /// where <c>exercise.mjs</c> registers <c>exercise&lt;stamp&gt;@folkidle.local</c>
    /// on every run; <c>.local</c> is not a deliverable domain, so no real player
    /// can hold such an address. Production should list exact entries only.
    ///
    /// Modul: IT ONLY EVER SETS. A login that matches marks the account; one
    /// that does not leaves the flag alone, so an account the operator marked
    /// by hand is not cleared by its next login. Clearing is the operator's
    /// <c>--mark-test --clear</c>.
    /// </summary>
    public static class TestIdentities
    {
        public const string EnvironmentVariable = "FOLKIDLE_TEST_IDENTITIES";

        private sealed record Rules(HashSet<string> Emails, HashSet<string> Devices, List<string> EmailSuffixes);

        private static Rules? _rules;

        /// <summary>Replaces the configured list; null re-reads the environment on next use. For tests.</summary>
        public static void Configure(string? raw) => _rules = raw == null ? null : Parse(raw);

        private static Rules Current => _rules ??= Parse(Environment.GetEnvironmentVariable(EnvironmentVariable));

        private static Rules Parse(string? raw)
        {
            var rules = new Rules(new HashSet<string>(StringComparer.OrdinalIgnoreCase), new HashSet<string>(StringComparer.Ordinal), new List<string>());
            if (string.IsNullOrWhiteSpace(raw)) return rules;
            foreach (var token in raw.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                int colon = token.IndexOf(':');
                if (colon <= 0 || colon == token.Length - 1)
                {
                    Console.WriteLine($"[test-identities] ignored an entry without a kind: '{token}'");
                    continue;
                }
                string kind = token[..colon].Trim().ToLowerInvariant();
                string value = token[(colon + 1)..].Trim();
                switch (kind)
                {
                    case "email":
                        rules.Emails.Add(value);
                        break;
                    case "device":
                        rules.Devices.Add(value);
                        break;
                    case "email-suffix":
                        if (value.StartsWith('@') && value.Length > 1 && !value[1..].Contains('@')) rules.EmailSuffixes.Add(value.ToLowerInvariant());
                        else Console.WriteLine($"[test-identities] ignored an email suffix that is not a whole domain: '{value}'");
                        break;
                    default:
                        Console.WriteLine($"[test-identities] ignored an entry of unknown kind '{kind}'");
                        break;
                }
            }
            return rules;
        }

        /// <summary>
        /// Whether the configured list names this account: by its email when
        /// it has one, by its device id only when it has none.
        /// </summary>
        /// <remarks>
        /// Modul: AN ACCOUNT WITH AN ADDRESS IS JUDGED BY THE ADDRESS ALONE. A
        /// device id is the client's own string, and an email login rebinds
        /// the account to whatever device id the client sends. Matching a
        /// registered account by device would let a real player send the smoke
        /// guest's id once and drop off every board. A guest has no address,
        /// so for a guest the device id is the only identity there is.
        /// </remarks>
        public static bool Matches(string? email, string? deviceId)
        {
            var rules = Current;
            if (!string.IsNullOrWhiteSpace(email))
            {
                string e = email.Trim();
                if (rules.Emails.Contains(e)) return true;
                string lower = e.ToLowerInvariant();
                return rules.EmailSuffixes.Any(s => lower.EndsWith(s, StringComparison.Ordinal));
            }
            return !string.IsNullOrWhiteSpace(deviceId) && rules.Devices.Contains(deviceId.Trim());
        }

        /// <summary>
        /// How many of these accounts are real: what "N online" tells a player.
        /// Bots and probes on the live server are marked, and a count that
        /// included them would promise company that never answers.
        /// </summary>
        public static async Task<int> CountRealAsync(FolkIdleDbContext db, IReadOnlyCollection<long> playerIds)
        {
            if (playerIds.Count == 0) return 0;
            int marked = await db.PlayerRecords.AsNoTracking().CountAsync(p => playerIds.Contains(p.Id) && p.IsTest);
            return playerIds.Count - marked;
        }

        /// <summary>
        /// At login: marks the account a test account when the list names it.
        /// Never clears the flag. One conditional UPDATE, so a login that does
        /// not match costs a set lookup and nothing else.
        /// </summary>
        public static async Task MarkIfListedAsync(FolkIdleDbContext db, long playerId, string? email, string? deviceId)
        {
            if (playerId <= 0 || !Matches(email, deviceId)) return;
            int changed = await db.PlayerRecords
                .Where(p => p.Id == playerId && !p.IsTest)
                .ExecuteUpdateAsync(set => set.SetProperty(p => p.IsTest, true));
            if (changed > 0) Console.WriteLine($"[test-identities] player {playerId} marked as a test account at login");
        }
    }
}
