using System;
using System.IO;
using System.Text.RegularExpressions;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The rollback runbook's chronicle back-fill and the migration's are one
    /// statement written down twice.
    /// </summary>
    /// <remarks>
    /// Modul: TWO COPIES OF ONE STATEMENT NEED A MECHANICAL GUARD (R-1,
    /// 2026-12-15). Characters created while production runs a build without
    /// the family chronicle (a rollback window) get no Birth row: the
    /// AddFamilyChronicle migration back-filled only the characters that
    /// existed when it ran. The rollback runbook's answer is to re-run
    /// ops/oracle/rollback/chronicle-backfill.sql by hand after the return,
    /// and its header says "the same statement as FamilyChronicle.BackfillSql;
    /// if that constant changes, change this file with it". Nothing checked
    /// that. A drifted copy would run against live data during a rollback, the
    /// worst moment to find out. This compares the two, whitespace aside.
    /// The re-run itself (idempotent, adds only missing births, rewrites no
    /// row) is FamilyChronicleTests.TheBackfill_RunAgain_AddsOnlyTheMissingBirths_AndChangesNoRow.
    /// </remarks>
    public class ChronicleBackfillSqlTests
    {
        [Fact]
        public void TheRunbookBackfill_IsTheMigrationsStatement()
        {
            string path = Path.Combine(RepoRoot(), "ops", "oracle", "rollback", "chronicle-backfill.sql");
            string file = File.ReadAllText(path);

            // The file's first statement, comments stripped; its check query follows.
            string withoutComments = Regex.Replace(file, @"--[^\n]*", string.Empty);
            int end = withoutComments.IndexOf(';');
            Assert.True(end > 0, "chronicle-backfill.sql has no statement");
            string runbook = Normalise(withoutComments.Substring(0, end + 1));

            Assert.Equal(Normalise(FamilyChronicle.BackfillSql), runbook);
        }

        [Fact]
        public void TheRunbookBackfill_EndsWithItsZeroCheck()
        {
            string file = File.ReadAllText(Path.Combine(RepoRoot(), "ops", "oracle", "rollback", "chronicle-backfill.sql"));
            Assert.Contains("characters without a birth row=", file);
        }

        private static string Normalise(string sql) => Regex.Replace(sql, @"\s+", " ").Trim();

        private static string RepoRoot()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "ops", "oracle"))) dir = dir.Parent;
            return dir?.FullName ?? throw new InvalidOperationException("repository root not found");
        }
    }
}
