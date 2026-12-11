using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F3 (2026-12-11): the Head of the household and the heir
    /// (docs/design/F3_HEAD_AND_HEIR_DESIGN_2026_12.md). Real PostgreSQL, as
    /// F1: the rules live in transactions - the row lock a rebirth shares, a
    /// refused change that must write nothing, a cull in the same commit.
    /// </summary>
    [Collection("Postgres collection")]
    public class FamilyHouseholdTests
    {
        private readonly PostgresTestFixture _fixture;

        public FamilyHouseholdTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private static long Genome(byte race)
        {
            var genome = new GeneticVector(0);
            genome.LocusRace = new Locus { Dominant = race, Recessive = race };
            return genome.RawValue;
        }

        /// <summary>
        /// A level-60 player whose members rank by index (member i has an
        /// aptitude total of 11 + i), member 0 the founder. Member i's father
        /// is member i-1, written to the chronicle as Birth rows so the family
        /// graph exists.
        /// </summary>
        private async Task<List<Guid>> SeedAsync(long playerId, int members, Action<int, CharacterRecord, CharacterLineageRegistry>? shape = null)
        {
            var ids = new List<Guid>();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var founder = Guid.NewGuid();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = founder, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 60 });
            for (int i = 0; i < members; i++)
            {
                var id = i == 0 ? founder : Guid.NewGuid();
                ids.Add(id);
                var character = new CharacterRecord { Id = id, PlayerId = playerId, Name = $"Member {i}", SlotIndex = i, IsFemale = i % 2 == 1, AgePhase = 1 };
                var lineage = new CharacterLineageRegistry
                {
                    CharacterId = id,
                    GenerationIndex = i,
                    ParentPaternalId = i == 0 ? null : ids[i - 1],
                    GeneticVector = Genome(RaceIds.Human),
                };
                lineage.SetAptitudeVector(new[] { 2 + i, 3, 3, 3 });
                shape?.Invoke(i, character, lineage);
                db.CharacterRecords.Add(character);
                db.CharacterLineages.Add(lineage);
                FamilyChronicle.RecordBirth(db, character, lineage, i == 0 ? ChronicleBirthOrigin.Founder : ChronicleBirthOrigin.BredWithKin, 1, 0);
            }
            await db.SaveChangesAsync();
            return ids;
        }

        private async Task<List<FamilyChronicleEvent>> HouseholdRowsAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            short head = (short)ChronicleEventKind.HeadNamed, heir = (short)ChronicleEventKind.HeirNamed;
            return await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && (e.Kind == head || e.Kind == heir))
                .OrderBy(e => e.Id).ToListAsync();
        }

        private async Task<PlayerRecord> PlayerAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId);
        }

        [Fact]
        public async Task ANewAccount_IsLedByItsFounder_WithNoRowsWritten()
        {
            const long playerId = 972_300_001L;
            var ids = await SeedAsync(playerId, 3);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var view = await FamilyHousehold.LoadAsync(db, playerId);

            Assert.NotNull(view);
            Assert.True(view!.HeadIsFounderByDefault);
            Assert.Equal(ids[0].ToString(), view.HeadId);
            Assert.Null(view.HeirId);
            Assert.Equal(1, view.Life);
            Assert.Single(view.Members, m => m.IsHead);
            Assert.Equal(FamilyHousehold.AlreadyHead, view.Members.Single(m => m.IsHead).HeadRefusal);
            Assert.Empty(await HouseholdRowsAsync(playerId));
        }

        [Fact]
        public async Task NamingAHead_WritesTheColumnAndOneSignedRow()
        {
            const long playerId = 972_300_002L;
            var ids = await SeedAsync(playerId, 3);

            var result = await FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[2]);

            Assert.True(result.Found);
            Assert.Null(result.Refusal);
            Assert.Equal(ids[2], (await PlayerAsync(playerId)).HeadCharacterId);
            var row = Assert.Single(await HouseholdRowsAsync(playerId));
            Assert.Equal((short)ChronicleEventKind.HeadNamed, row.Kind);
            Assert.Equal(ids[2], row.CharacterId);
            Assert.Equal(FamilyChronicle.HeadKey(1, 1), row.DedupKey);
            Assert.Equal((int)HouseholdReason.NamedByPlayer, row.Value);
            Assert.Equal(1, row.Life);
        }

        [Fact]
        public async Task TheHeadCanChangeAsOftenAsThePlayerLikes_AndEveryChangeIsRecorded()
        {
            const long playerId = 972_300_003L;
            var ids = await SeedAsync(playerId, 4);

            foreach (int i in new[] { 1, 2, 3, 1 })
            {
                var result = await FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[i]);
                Assert.Null(result.Refusal);
            }

            var rows = await HouseholdRowsAsync(playerId);
            Assert.Equal(new[] { 1, 2, 3, 4 }.Select(n => FamilyChronicle.HeadKey(1, n)), rows.Select(r => r.DedupKey));
            Assert.Equal(ids[1], (await PlayerAsync(playerId)).HeadCharacterId);
        }

        [Fact]
        public async Task TheRulesRefuse_AChild_ALockedRace_AnotherAccountsMember_AndTheHeadAsHeir_WritingNothing()
        {
            const long playerId = 972_300_004L;
            const long otherId = 972_300_005L;
            var ids = await SeedAsync(playerId, 4, (i, c, l) =>
            {
                if (i == 1) { c.AgePhase = AgePhaseCurve.Child; }
                if (i == 2) { l.GeneticVector = Genome(RaceIds.Draugr); } // never unlocked
            });
            var other = await SeedAsync(otherId, 1);
            var f = _fixture.DbContextFactory;

            Assert.Equal(FamilyHousehold.Child, (await FamilyHousehold.SetHeadAsync(f, playerId, ids[1])).Refusal);
            Assert.Equal(FamilyHousehold.Child, (await FamilyHousehold.SetHeirAsync(f, playerId, ids[1])).Refusal);
            Assert.Equal(FamilyHousehold.RaceLocked, (await FamilyHousehold.SetHeadAsync(f, playerId, ids[2])).Refusal);
            Assert.Equal(FamilyHousehold.RaceLocked, (await FamilyHousehold.SetHeirAsync(f, playerId, ids[2])).Refusal);
            Assert.Equal(FamilyHousehold.IsHead, (await FamilyHousehold.SetHeirAsync(f, playerId, ids[0])).Refusal);
            Assert.Equal(FamilyHousehold.AlreadyHead, (await FamilyHousehold.SetHeadAsync(f, playerId, ids[0])).Refusal);

            // Another account's member reads exactly like one that does not exist.
            var foreign = await FamilyHousehold.SetHeirAsync(f, playerId, other[0]);
            Assert.False(foreign.Found);
            Assert.False((await FamilyHousehold.SetHeadAsync(f, playerId, Guid.NewGuid())).Found);

            Assert.Empty(await HouseholdRowsAsync(playerId));
            var player = await PlayerAsync(playerId);
            Assert.Null(player.HeadCharacterId);
            Assert.Null(player.HeirCharacterId);
        }

        [Fact]
        public async Task AnUnlockedRace_Qualifies()
        {
            const long playerId = 972_300_006L;
            var ids = await SeedAsync(playerId, 2, (i, c, l) => { if (i == 1) l.GeneticVector = Genome(RaceIds.Vila); });
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRaceUnlocks.Add(new PlayerRaceUnlock { PlayerId = playerId, RaceId = RaceIds.Vila });
                await db.SaveChangesAsync();
            }

            Assert.Null((await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[1])).Refusal);
        }

        [Fact]
        public async Task NamingTheHeirAsHead_ClearsTheHeir_InTheSameChange()
        {
            const long playerId = 972_300_007L;
            var ids = await SeedAsync(playerId, 3);
            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[2]);

            await FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[2]);

            var player = await PlayerAsync(playerId);
            Assert.Equal(ids[2], player.HeadCharacterId);
            Assert.Null(player.HeirCharacterId);
            var rows = await HouseholdRowsAsync(playerId);
            Assert.Equal(3, rows.Count);
            Assert.Equal((int)HouseholdReason.ClearedBecameHead, rows.Last().Value);
            Assert.Equal(ids[2], rows.Last().CharacterId); // the history can name who stepped up
        }

        [Fact]
        public async Task ClearingTheHeir_IsRecorded_AndClearingNothingWritesNothing()
        {
            const long playerId = 972_300_008L;
            var ids = await SeedAsync(playerId, 2);

            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, null);
            Assert.Empty(await HouseholdRowsAsync(playerId));

            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[1]);
            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, null);
            var rows = await HouseholdRowsAsync(playerId);
            Assert.Equal(2, rows.Count);
            Assert.Equal((int)HouseholdReason.ClearedByPlayer, rows[1].Value);
            Assert.Equal(ids[1], rows[1].CharacterId);
            Assert.Null((await PlayerAsync(playerId)).HeirCharacterId);
        }

        [Fact]
        public async Task TwoChangesAtOnce_BothLand_InOrder_WithoutADuplicateKey()
        {
            const long playerId = 972_300_009L;
            var ids = await SeedAsync(playerId, 3);

            var results = await Task.WhenAll(
                FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[1]),
                FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[2]));

            Assert.All(results, r => Assert.Null(r.Refusal));
            var rows = await HouseholdRowsAsync(playerId);
            Assert.Equal(new[] { FamilyChronicle.HeadKey(1, 1), FamilyChronicle.HeadKey(1, 2) }, rows.Select(r => r.DedupKey));
            Assert.Equal(rows.Last().CharacterId, (await PlayerAsync(playerId)).HeadCharacterId);
        }

        // The owner's rule: neither the Head nor the heir is ever culled. The
        // seed makes members 1-3 the weakest of 13, so a plain cull to 10
        // would let exactly them go.
        [Fact]
        public async Task TheHandover_KeepsTheHeadAndTheHeirThroughTheCull_AndTheHeirLeadsTheNextLife()
        {
            const long playerId = 972_300_010L;
            var ids = await SeedAsync(playerId, 13);
            await FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[1]);
            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[2]);

            var preview = await new RebirthEngine(_fixture.ServiceProvider).PreviewAsync(playerId);
            Assert.Equal("Member 1", preview!.HeadName);
            Assert.Equal("Member 2", preview.HandoverHeir);
            Assert.Null(preview.HandoverHeirProblem);
            Assert.DoesNotContain("Member 1", preview.HallLetGo);
            Assert.DoesNotContain("Member 2", preview.HallLetGo);
            Assert.Contains("Member 3", preview.HallLetGo);

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(playerId, expectedRebirthCount: 0);
            Assert.Equal(RebirthResult.Ok, outcome.Result);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var alive = await verify.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId).Select(c => c.Id).ToListAsync();
            Assert.Equal(HallOfAncestorsRules.CapFor(0, 0), alive.Count);
            Assert.Contains(ids[0], alive); // the founder
            Assert.Contains(ids[1], alive); // the retiring Head
            Assert.Contains(ids[2], alive); // the heir
            Assert.DoesNotContain(ids[3], alive);

            var player = await PlayerAsync(playerId);
            Assert.Equal(ids[2], player.HeadCharacterId);
            Assert.Null(player.HeirCharacterId);

            var handover = await verify.FamilyChronicleEvents.AsNoTracking()
                .SingleAsync(e => e.PlayerId == playerId && e.Kind == (short)ChronicleEventKind.Handover);
            Assert.Equal(ids[1], handover.CharacterId);
            Assert.Equal(1, handover.Life);

            var rows = await HouseholdRowsAsync(playerId);
            var promoted = Assert.Single(rows, r => r.Kind == (short)ChronicleEventKind.HeadNamed && r.Life == 2);
            Assert.Equal(ids[2], promoted.CharacterId);
            Assert.Equal((int)HouseholdReason.Handover, promoted.Value);
            Assert.Equal(FamilyChronicle.HeadKey(2, 1), promoted.DedupKey);
            Assert.Single(rows, r => r.Kind == (short)ChronicleEventKind.HeirNamed && r.Life == 2 && r.Value == (int)HouseholdReason.ClearedBecameHead);

            // The new life's view: member 2 leads, member 1 led one life.
            var view = await FamilyHousehold.LoadAsync(verify, playerId);
            Assert.Equal(ids[2].ToString(), view!.HeadId);
            Assert.Equal(1, view.Members.Single(m => m.CharacterId == ids[1].ToString()).LivesLed);
            Assert.Equal("handover", view.History.First(h => h.Life == 1).Kind);
        }

        [Fact]
        public async Task AnHeirWhoNoLongerQualifies_IsNotPromoted_TheHeadStays_AndThePreviewSaysSo()
        {
            const long playerId = 972_300_011L;
            var ids = await SeedAsync(playerId, 4, (i, c, l) => { if (i == 3) l.GeneticVector = Genome(RaceIds.Kobold); });
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRaceUnlocks.Add(new PlayerRaceUnlock { PlayerId = playerId, RaceId = RaceIds.Kobold });
                await db.SaveChangesAsync();
            }
            Assert.Null((await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[3])).Refusal);

            // No code path removes a race unlock today; the rule is still
            // checked at the handover, so the test removes it by hand.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.PlayerRaceUnlocks.Where(u => u.PlayerId == playerId).ExecuteDeleteAsync();
            }

            var preview = await new RebirthEngine(_fixture.ServiceProvider).PreviewAsync(playerId);
            Assert.Equal(FamilyHousehold.RaceLocked, preview!.HandoverHeirProblem);

            Assert.Equal(RebirthResult.Ok, (await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(playerId, 0)).Result);

            var player = await PlayerAsync(playerId);
            Assert.Null(player.HeadCharacterId); // the founder still leads
            Assert.Null(player.HeirCharacterId);
            var cleared = Assert.Single(await HouseholdRowsAsync(playerId), r => r.Life == 2);
            Assert.Equal((int)HouseholdReason.ClearedNoLongerQualified, cleared.Value);
            Assert.Equal(ids[3], cleared.CharacterId);
        }

        [Fact]
        public async Task ARebirthWithNoHeir_KeepsTheHead_AndSignsTheHandoverWithIt()
        {
            const long playerId = 972_300_012L;
            var ids = await SeedAsync(playerId, 3);
            await FamilyHousehold.SetHeadAsync(_fixture.DbContextFactory, playerId, ids[2]);

            Assert.Equal(RebirthResult.Ok, (await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(playerId, 0)).Result);

            Assert.Equal(ids[2], (await PlayerAsync(playerId)).HeadCharacterId);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var handover = await db.FamilyChronicleEvents.AsNoTracking()
                .SingleAsync(e => e.PlayerId == playerId && e.Kind == (short)ChronicleEventKind.Handover);
            Assert.Equal(ids[2], handover.CharacterId);
            Assert.DoesNotContain(await HouseholdRowsAsync(playerId), r => r.Life == 2);
        }

        [Fact]
        public async Task ADoubleSubmittedHandover_PromotesOnce()
        {
            const long playerId = 972_300_013L;
            var ids = await SeedAsync(playerId, 3);
            await FamilyHousehold.SetHeirAsync(_fixture.DbContextFactory, playerId, ids[1]);
            var engine = new RebirthEngine(_fixture.ServiceProvider);

            var results = await Task.WhenAll(engine.RebirthAsync(playerId, 0), engine.RebirthAsync(playerId, 0));

            Assert.Single(results, r => r.Result == RebirthResult.Ok);
            Assert.Single(await HouseholdRowsAsync(playerId), r => r.Kind == (short)ChronicleEventKind.HeadNamed);
            Assert.Equal(ids[1], (await PlayerAsync(playerId)).HeadCharacterId);
        }

        // Kinship over the chronicle graph. Shape:
        //   A x B -> C, D (full siblings);  A x E -> F (half-sibling of C)
        //   C x G -> H;  D x I -> J  (H and J are first cousins)
        [Fact]
        public async Task Kinship_NamesParentsGrandchildrenSiblingsHalfSiblingsCousinsAndCoParents()
        {
            const long playerId = 972_300_014L;
            var A = Guid.NewGuid();
            var n = new Dictionary<string, Guid> { ["A"] = A };
            foreach (var name in new[] { "B", "C", "D", "E", "F", "G", "H", "I", "J" }) n[name] = Guid.NewGuid();
            var parents = new Dictionary<string, (string F, string M)>
            {
                ["C"] = ("A", "B"), ["D"] = ("A", "B"), ["F"] = ("A", "E"), ["H"] = ("C", "G"), ["J"] = ("D", "I"),
            };
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = A, AuthenticatorToken = Guid.NewGuid() });
                foreach (var (name, id) in n)
                {
                    var c = new CharacterRecord { Id = id, PlayerId = playerId, Name = name, SlotIndex = db.CharacterRecords.Local.Count };
                    var l = new CharacterLineageRegistry { CharacterId = id, GeneticVector = Genome(RaceIds.Human) };
                    if (parents.TryGetValue(name, out var p)) { l.ParentPaternalId = n[p.F]; l.ParentMaternalId = n[p.M]; }
                    db.CharacterRecords.Add(c);
                    db.CharacterLineages.Add(l);
                    FamilyChronicle.RecordBirth(db, c, l, ChronicleBirthOrigin.BredWithKin, 1, 0);
                }
                await db.SaveChangesAsync();
            }

            await using var read = await _fixture.DbContextFactory.CreateDbContextAsync();
            var graph = await FamilyTree.LoadAsync(read, playerId);
            FamilyKinship.Kinship K(string a, string b) => FamilyKinship.Between(graph, n[a], n[b])!;

            Assert.Equal((0, 1), (K("A", "C").Up, K("A", "C").Down));     // C is A's child
            Assert.Equal((1, 0), (K("C", "A").Up, K("C", "A").Down));     // A is C's parent
            Assert.Equal((0, 2), (K("A", "H").Up, K("A", "H").Down));     // grandchild
            var siblings = K("C", "D");
            Assert.Equal((1, 1, false), (siblings.Up, siblings.Down, siblings.Half));
            var half = K("C", "F");
            Assert.Equal((1, 1, true), (half.Up, half.Down, half.Half));
            Assert.Equal((1, 2), (K("C", "J").Up, K("C", "J").Down));     // J is C's niece or nephew
            var cousins = K("H", "J");
            Assert.Equal((2, 2, false), (cousins.Up, cousins.Down, cousins.Half));
            Assert.True(K("A", "B").CoParents);
            Assert.False(K("A", "B").Related);                            // founders: no recorded blood
            Assert.False(K("G", "I").Related);
            Assert.False(K("G", "I").CoParents);
        }

        [Fact]
        public void TheCullRules_GuaranteeTheHousehold_LikeTheFounder()
        {
            Guid Id(int i) { var b = new byte[16]; b[0] = (byte)i; return new Guid(b); }
            var members = new List<HallOfAncestorsRules.Member>
            {
                new(Id(1), true, false, false, 4, 0),             // founder
                new(Id(2), false, false, false, 1, 0, true),      // the Head, weakest of all
                new(Id(3), false, true, false, 40, 0),            // marked
                new(Id(4), false, true, false, 40, 0),            // marked
                new(Id(5), false, false, false, 2, 0, true),      // the heir
            };

            var survivors = HallOfAncestorsRules.ChooseSurvivors(members, cap: 3);

            Assert.Equal(new[] { Id(1), Id(2), Id(5) }.OrderBy(g => g), survivors.OrderBy(g => g));
        }
    }
}
