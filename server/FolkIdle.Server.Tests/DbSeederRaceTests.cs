using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Two server processes started at the same moment on an EMPTY database
    /// both ran DbSeeder, and one died on IX_CommodityRecords_PlayerId_ItemId
    /// (found by GuestClaimMultiProcessTests, 2026-12-14). The seeder runs
    /// outside Production only, so this is a dev, test and CI defect: two
    /// containers of a compose stack, or two test servers, starting together.
    /// </summary>
    [Collection("Postgres collection")]
    public class DbSeederRaceTests
    {
        private readonly PostgresTestFixture _fixture;

        public DbSeederRaceTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task FourSeedersAtOnce_OnAnEmptyDatabase_SeedOnce_AndNoneFails()
        {
            string name = "seedrace_" + Guid.NewGuid().ToString("N").Substring(0, 12);
            var admin = new NpgsqlConnectionStringBuilder(_fixture.ConnectionString);
            var target = new NpgsqlConnectionStringBuilder(_fixture.ConnectionString) { Database = name, Pooling = false };
            DbContextOptions<FolkIdleDbContext> Options() => new DbContextOptionsBuilder<FolkIdleDbContext>().UseNpgsql(target.ConnectionString).Options;

            await using (var conn = new NpgsqlConnection(admin.ConnectionString))
            {
                await conn.OpenAsync();
                await using var create = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", conn);
                await create.ExecuteNonQueryAsync();
            }
            try
            {
                await using (var db = new FolkIdleDbContext(Options()))
                    await db.Database.MigrateAsync();

                var errors = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(async () =>
                {
                    try
                    {
                        await using var db = new FolkIdleDbContext(Options());
                        await DbSeeder.SeedAllAsync(db);
                        return null;
                    }
                    catch (Exception ex)
                    {
                        return ex.GetType().Name + ": " + (ex.InnerException?.Message ?? ex.Message);
                    }
                })));

                Assert.True(errors.All(e => e == null), "seeders failed: " + string.Join(" | ", errors.Where(e => e != null)));
                await using var check = new FolkIdleDbContext(Options());
                Assert.Equal(3, await check.PlayerRecords.CountAsync());
                Assert.Equal(1, await check.WorldBossSnapshots.CountAsync());
                Assert.Equal(3, await check.CommodityRecords.CountAsync(c => c.ItemId == "gold"));
            }
            finally
            {
                NpgsqlConnection.ClearAllPools();
                await using var conn = new NpgsqlConnection(admin.ConnectionString);
                await conn.OpenAsync();
                await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{name}\" WITH (FORCE)", conn);
                await drop.ExecuteNonQueryAsync();
            }
        }
    }
}
