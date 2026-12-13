using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// A PRODUCTION `--migrate` WITHOUT ITS ERASURE JOURNAL CHANGES NOTHING.
    ///
    /// The image test of 2026-12-13 found the order wrong: the container's
    /// `--migrate` applied every migration, and only the server that followed
    /// refused to start for want of FOLKIDLE_ERASURE_JOURNAL - a migrated
    /// database under a server that would not run. MigrationEntrypoint now
    /// checks the journal first. These tests run it against a real, empty
    /// Postgres database and look at the database afterwards, not at the
    /// exception alone: the point is that nothing reached it.
    /// </summary>
    [Collection("Postgres collection")]
    public class MigrationEntrypointTests : IAsyncLifetime
    {
        private readonly PostgresTestFixture _fixture;
        private string _databaseName = string.Empty;
        private string _connectionString = string.Empty;
        private string _journalDirectory = string.Empty;

        public MigrationEntrypointTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        public async Task InitializeAsync()
        {
            _databaseName = $"migentry_{Guid.NewGuid():N}";
            _journalDirectory = Path.Combine(Path.GetTempPath(), "folkidle-migentry-" + Guid.NewGuid().ToString("N"));

            await using (var admin = new Npgsql.NpgsqlConnection(_fixture.ConnectionString))
            {
                await admin.OpenAsync();
                await using var create = admin.CreateCommand();
                create.CommandText = $"CREATE DATABASE \"{_databaseName}\"";
                await create.ExecuteNonQueryAsync();
            }

            _connectionString = new Npgsql.NpgsqlConnectionStringBuilder(_fixture.ConnectionString)
            {
                Database = _databaseName,
            }.ConnectionString;
        }

        public async Task DisposeAsync()
        {
            Npgsql.NpgsqlConnection.ClearAllPools();
            await using (var admin = new Npgsql.NpgsqlConnection(_fixture.ConnectionString))
            {
                await admin.OpenAsync();
                await using var drop = admin.CreateCommand();
                drop.CommandText = $"DROP DATABASE IF EXISTS \"{_databaseName}\" WITH (FORCE)";
                await drop.ExecuteNonQueryAsync();
            }

            if (Directory.Exists(_journalDirectory)) Directory.Delete(_journalDirectory, recursive: true);
        }

        private async Task<long> TablesInPublicAsync()
        {
            await using var conn = new Npgsql.NpgsqlConnection(_connectionString);
            await conn.OpenAsync();
            await using var count = conn.CreateCommand();
            count.CommandText = "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'";
            return (long)(await count.ExecuteScalarAsync())!;
        }

        [Fact]
        public async Task InProduction_NoJournalPath_StopsBeforeTheDatabaseIsTouched()
        {
            var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
                MigrationEntrypoint.RunAsync(_connectionString, journalPath: null, journalRetentionDays: null, isProduction: true));

            Assert.Contains(ErasureJournal.PathVariable, ex.Message);
            Assert.Equal(0, await TablesInPublicAsync());
        }

        [Fact]
        public async Task InProduction_AJournalThatCannotBeWritten_StopsBeforeTheDatabaseIsTouched()
        {
            // A directory where the file should be: opening it for append fails,
            // as a read-only or wrongly mounted volume would.
            Directory.CreateDirectory(_journalDirectory);

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                MigrationEntrypoint.RunAsync(_connectionString, _journalDirectory, journalRetentionDays: null, isProduction: true));

            Assert.Equal(0, await TablesInPublicAsync());
        }

        [Fact]
        public async Task InProduction_AWritableJournal_MigratesEverything()
        {
            string journalPath = Path.Combine(_journalDirectory, "journal.log");

            await MigrationEntrypoint.RunAsync(_connectionString, journalPath, journalRetentionDays: null, isProduction: true);

            Assert.True(File.Exists(journalPath));
            Assert.Equal(0, new FileInfo(journalPath).Length);

            var options = new DbContextOptionsBuilder<FolkIdleDbContext>().UseNpgsql(_connectionString).Options;
            await using var db = new FolkIdleDbContext(options);
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            Assert.Equal(db.Database.GetMigrations().Count(), (await db.Database.GetAppliedMigrationsAsync()).Count());
        }
    }
}
