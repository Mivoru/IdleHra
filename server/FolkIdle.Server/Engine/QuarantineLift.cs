using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// Ends an account's restriction everywhere it is stored. The admin unban
    /// and --lift-quarantine both come here.
    /// </summary>
    /// <remarks>
    /// Modul: THE COMMAND LINE LIFTED HALF OF IT (2026-12-24). The two paths were
    /// written apart, and only the admin route learned about the Redis frame,
    /// whose own is_quarantined the write-behind copies back onto the row. A
    /// lift from the box read as done and was undone minutes later, and the
    /// penalty stayed open in the history.
    /// </remarks>
    public static class QuarantineLift
    {
        /// <summary>
        /// False when there is no such player. A session that is running keeps
        /// its own copy of the flag; the caller tells it (QuarantineNotification)
        /// or the player signs out first.
        /// </summary>
        public static async Task<bool> LiftAsync(FolkIdleDbContext db, IConnectionMultiplexer? redis, long playerId, string? liftedBy)
        {
            var player = await db.PlayerRecords.FirstOrDefaultAsync(p => p.Id == playerId);
            if (player == null) return false;

            player.IsQuarantined = false;
            player.Quarantine_Active = false;
            await db.SaveChangesAsync();

            // The restriction froze the open market listings too.
            await db.Database.ExecuteSqlRawAsync(
                "UPDATE \"MarketOrderRecords\" SET \"IsQuarantined\" = FALSE WHERE \"SellerId\" = {0}", playerId);

            // Stamped, not deleted: "flagged in August, cleared in September" is
            // the history that makes a second flag readable.
            long liftedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            await db.AccountPenalties
                .Where(p => p.PlayerId == playerId && p.LiftedAtEpochMs == null)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(p => p.LiftedAtEpochMs, liftedAt)
                    .SetProperty(p => p.LiftedBy, liftedBy));

            // After the row, or the write-behind could copy the old flag back
            // between the two. Only a frame that exists is touched.
            if (redis is { IsConnected: true })
            {
                var frames = redis.GetDatabase();
                RedisKey frame = RedisSessionCache.SessionStateKey(playerId);
                if (await frames.HashExistsAsync(frame, "is_quarantined")) await frames.HashSetAsync(frame, "is_quarantined", 0);
            }
            return true;
        }
    }
}
