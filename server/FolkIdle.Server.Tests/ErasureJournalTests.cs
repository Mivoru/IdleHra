using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>R8 (owner, 2026-12-10): the erasure journal file on its own.</summary>
    public class ErasureJournalTests : IDisposable
    {
        private readonly string _path = Path.Combine(Path.GetTempPath(), "folkidle-journal-" + Guid.NewGuid().ToString("N") + ".log");

        public void Dispose()
        {
            if (File.Exists(_path)) File.Delete(_path);
        }

        [Fact]
        public async Task AnEntryIsAnIdAndATime_AndNothingElse()
        {
            var journal = new ErasureJournal(_path);
            var at = new DateTimeOffset(2026, 12, 10, 13, 0, 0, TimeSpan.Zero);
            await journal.RecordAsync(42, at);
            await journal.RecordAsync(7, at.AddMinutes(1));

            Assert.Equal(new[] { "42 2026-12-10T13:00:00.0000000Z", "7 2026-12-10T13:01:00.0000000Z" }, File.ReadAllLines(_path));
            var entries = await journal.ReadAsync();
            Assert.Equal(new long[] { 42, 7 }, entries.Select(e => e.PlayerId).ToArray());
            Assert.Equal(at, entries[0].ErasedAt);
        }

        [Fact]
        public async Task EntriesOutliveTheBackups_ThenGo()
        {
            var journal = new ErasureJournal(_path, retentionDays: 40);
            var now = new DateTimeOffset(2026, 12, 10, 0, 0, 0, TimeSpan.Zero);
            await journal.RecordAsync(1, now.AddDays(-41));
            await journal.RecordAsync(2, now.AddDays(-39));
            await journal.RecordAsync(3, now);

            Assert.Equal(1, await journal.PruneAsync(now));
            Assert.Equal(new long[] { 2, 3 }, (await journal.ReadAsync()).Select(e => e.PlayerId).ToArray());
            Assert.Equal(0, await journal.PruneAsync(now));
            Assert.False(File.Exists(_path + ".tmp"));
        }

        [Fact]
        public async Task ADamagedLineIsSkipped_NotFatal()
        {
            File.WriteAllText(_path, "5 2026-12-01T00:00:00.0000000Z\nnot a line\n-3 2026-12-01T00:00:00Z\n6 2026-12-02T00:00:00.0000000Z\n");
            var entries = await new ErasureJournal(_path).ReadAsync();
            Assert.Equal(new long[] { 5, 6 }, entries.Select(e => e.PlayerId).ToArray());
        }

        // Owner review 2026-12-10: in production the journal must be on a
        // mounted volume, never a silent file inside the container.
        [Fact]
        public void InProduction_AMissingPath_StopsTheStart()
        {
            string? saved = Environment.GetEnvironmentVariable(ErasureJournal.PathVariable);
            try
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, null);
                var ex = Assert.Throws<InvalidOperationException>(() => ErasureJournal.FromEnvironment(isProduction: true));
                Assert.Contains(ErasureJournal.PathVariable, ex.Message);
            }
            finally
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, saved);
            }
        }

        [Fact]
        public void InProduction_APathThatCannotBeWritten_StopsTheStart()
        {
            // A directory where the file should be: opening it for append fails.
            string blocked = Path.Combine(Path.GetTempPath(), "folkidle-journal-dir-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(blocked);
            string? saved = Environment.GetEnvironmentVariable(ErasureJournal.PathVariable);
            try
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, blocked);
                Assert.Throws<InvalidOperationException>(() => ErasureJournal.FromEnvironment(isProduction: true));
            }
            finally
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, saved);
                Directory.Delete(blocked);
            }
        }

        [Fact]
        public void AMountedPath_IsCreatedAndAccepted()
        {
            string directory = Path.Combine(Path.GetTempPath(), "folkidle-journal-mount-" + Guid.NewGuid().ToString("N"));
            string path = Path.Combine(directory, "journal.log");
            string? saved = Environment.GetEnvironmentVariable(ErasureJournal.PathVariable);
            try
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, path);
                var journal = ErasureJournal.FromEnvironment(isProduction: true);
                Assert.Equal(path, journal.FilePath);
                Assert.True(File.Exists(path));
                Assert.Equal(0, new FileInfo(path).Length);
            }
            finally
            {
                Environment.SetEnvironmentVariable(ErasureJournal.PathVariable, saved);
                if (Directory.Exists(directory)) Directory.Delete(directory, recursive: true);
            }
        }

        [Fact]
        public async Task NoFileIsAnEmptyJournal()
        {
            var journal = new ErasureJournal(_path);
            Assert.Empty(await journal.ReadAsync());
            Assert.Equal(0, await journal.PruneAsync(DateTimeOffset.UtcNow));
        }
    }
}
