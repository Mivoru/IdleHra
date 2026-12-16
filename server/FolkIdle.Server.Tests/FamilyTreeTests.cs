using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F2 (2026-12-11): the family tree read from the F1 chronicle, the test
    /// plan of F2_FAMILY_TREE_DESIGN_2026_12.md section 6.
    /// </summary>
    [Collection("Postgres collection")]
    public class FamilyTreeTests
    {
        private readonly PostgresTestFixture _fixture;
        private readonly ITestOutputHelper _output;
        private static readonly Random Ids = new();

        public FamilyTreeTests(PostgresTestFixture fixture, ITestOutputHelper output)
        {
            _fixture = fixture;
            _output = output;
            ContentRegistry.Initialize();
        }

        private static long NewPlayerId() { lock (Ids) return 9_200_000_000L + Ids.Next(1, 1_000_000_000); }

        private static long Genome(byte race)
        {
            var genome = new GeneticVector(0);
            genome.LocusRace = new Locus { Dominant = race, Recessive = race };
            return genome.RawValue;
        }

        private sealed class Person
        {
            public Guid Id = Guid.NewGuid();
            public string Name = "Someone";
            public bool Female;
            public byte Race = RaceIds.Human;
            public int Generation;
            public Guid? Father;
            public Guid? Mother;
            public long Born;
            public short Origin = (short)ChronicleBirthOrigin.BredWithKin;
            public long? NewcomerId;
            public int? NewcomerRace;
            public bool? NewcomerFemale;
        }

        private static FamilyChronicleEvent BirthOf(long playerId, Person p) => new()
        {
            PlayerId = playerId,
            Kind = (short)ChronicleEventKind.Birth,
            DedupKey = FamilyChronicle.BirthKey(p.Id),
            CharacterId = p.Id,
            Life = 1,
            OccurredAtEpoch = p.Born,
            RecordedAtUtc = DateTime.UtcNow,
            Origin = p.Origin,
            Name = p.Name,
            IsFemale = p.Female,
            GeneticVector = Genome(p.Race),
            GenerationIndex = p.Generation,
            ParentPaternalId = p.Father,
            ParentMaternalId = p.Mother,
            AptitudeStrength = 5, AptitudeSkill = 5, AptitudeEndurance = 5, AptitudeFortune = 5,
            TraitMask = 0,
            IsEpicMutation = false,
            IsInbred = p.Father.HasValue && p.Mother.HasValue && p.Generation > 1,
            NewcomerId = p.NewcomerId,
            NewcomerRaceId = p.NewcomerRace,
            NewcomerIsFemale = p.NewcomerFemale,
            NewcomerAptitudeStrength = p.NewcomerId.HasValue ? 4 : null,
            NewcomerAptitudeSkill = p.NewcomerId.HasValue ? 4 : null,
            NewcomerAptitudeEndurance = p.NewcomerId.HasValue ? 4 : null,
            NewcomerAptitudeFortune = p.NewcomerId.HasValue ? 4 : null,
            NewcomerTraitMask = p.NewcomerId.HasValue ? 0 : null,
        };

        private async Task<long> SeedAsync(IEnumerable<Person> people, IEnumerable<Guid>? roster = null, IEnumerable<Guid>? retired = null)
        {
            long playerId = NewPlayerId();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
            foreach (var p in people) db.FamilyChronicleEvents.Add(BirthOf(playerId, p));
            int slot = 0;
            foreach (var id in roster ?? Array.Empty<Guid>())
            {
                db.CharacterRecords.Add(new CharacterRecord { Id = id, PlayerId = playerId, Name = "Live", AgePhase = 1, SlotIndex = slot++ });
            }
            foreach (var id in retired ?? Array.Empty<Guid>())
            {
                db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
                {
                    PlayerId = playerId, Kind = (short)ChronicleEventKind.Retired, DedupKey = FamilyChronicle.RetiredKey(id),
                    CharacterId = id, Life = 1, OccurredAtEpoch = 2_000, RecordedAtUtc = DateTime.UtcNow,
                });
            }
            await db.SaveChangesAsync();
            return playerId;
        }

        private async Task<FamilyTree.Graph> LoadAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await FamilyTree.LoadAsync(db, playerId);
        }

        // Test 1: pedigree collapse. Brigid is the mother of both Aed and Eithne,
        // whose child Cian therefore has her on both sides: ONE node, two edges.
        [Fact]
        public async Task ARepeatedAncestor_IsOneNode_ReachedByEveryPath()
        {
            var brigid = new Person { Name = "Brigid", Female = true, Generation = 0, Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var donn = new Person { Name = "Donn", Generation = 0, Born = 2, Origin = (short)ChronicleBirthOrigin.Founder };
            var aed = new Person { Name = "Aed", Generation = 1, Father = donn.Id, Mother = brigid.Id, Born = 10 };
            var eithne = new Person { Name = "Eithne", Female = true, Generation = 1, Father = donn.Id, Mother = brigid.Id, Born = 11 };
            var cian = new Person { Name = "Cian", Generation = 2, Father = aed.Id, Mother = eithne.Id, Born = 20 };
            long playerId = await SeedAsync(new[] { brigid, donn, aed, eithne, cian });

            var view = FamilyTree.Focus(await LoadAsync(playerId), cian.Id, up: 3, down: 2)!;

            Assert.Equal(5, view.Nodes.Count);
            Assert.Single(view.Nodes, n => n.CharacterId == brigid.Id);
            Assert.Equal(2, view.Edges.Count(e => e.Parent == FamilyTree.MemberKey(brigid.Id)));
            Assert.Equal(view.Nodes.Count, view.Nodes.Select(n => n.Key).Distinct().Count());
            Assert.Equal("father", view.Edges.Single(e => e.Child == FamilyTree.MemberKey(cian.Id) && e.Parent == FamilyTree.MemberKey(aed.Id)).Role);
        }

        // Test 2: an unknown ancestor is a placeholder, never a guessed profile.
        [Fact]
        public async Task AParentWithoutABirthRow_IsAnUnknownAncestor_WithNothingInvented()
        {
            var gone = Guid.NewGuid();
            var mother = new Person { Name = "Muirenn", Female = true, Generation = 0, Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var child = new Person { Name = "Fiach", Generation = 1, Father = gone, Mother = mother.Id, Born = 5 };
            long playerId = await SeedAsync(new[] { mother, child });

            var graph = await LoadAsync(playerId);
            var view = FamilyTree.Focus(graph, child.Id, up: 2, down: 0)!;
            var unknown = Assert.Single(view.Nodes, n => n.Kind == FamilyTree.KindUnknown);
            Assert.Equal(FamilyTree.UnknownKey(gone), unknown.Key);
            Assert.Null(unknown.Name);
            Assert.Null(unknown.IsFemale);
            Assert.Null(unknown.RaceId);
            Assert.Null(unknown.CharacterId);
            Assert.Equal(1, FamilyTree.Summary(graph).UnknownAncestors);
            // The member list holds members only: a placeholder is not a person to page through.
            Assert.Equal(2, FamilyTree.Members(graph, new FamilyTree.MembersQuery()).Total);
        }

        // Test 3: an Inn newcomer comes from the child's snapshot, one node for two children.
        [Fact]
        public async Task TwoChildrenOfOneNewcomer_ShareOneNewcomerNode_FromTheSnapshot()
        {
            var hero = new Person { Name = "Orla", Female = true, Generation = 2, Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var first = new Person { Name = "Ronan", Generation = 3, Mother = hero.Id, Born = 10, Origin = (short)ChronicleBirthOrigin.BredWithNewcomer, NewcomerId = 77, NewcomerRace = RaceIds.Vodnik, NewcomerFemale = false };
            var second = new Person { Name = "Saoirse", Female = true, Generation = 3, Mother = hero.Id, Born = 11, Origin = (short)ChronicleBirthOrigin.BredWithNewcomer, NewcomerId = 77, NewcomerRace = RaceIds.Vodnik, NewcomerFemale = false };
            long playerId = await SeedAsync(new[] { hero, first, second });

            var view = FamilyTree.Focus(await LoadAsync(playerId), hero.Id, up: 0, down: 1)!;
            Assert.Empty(view.Nodes.Where(n => n.Kind == FamilyTree.KindNewcomer)); // the newcomer is the children's parent, not the hero's

            view = FamilyTree.Focus(await LoadAsync(playerId), first.Id, up: 1, down: 0)!;
            var newcomer = Assert.Single(view.Nodes, n => n.Kind == FamilyTree.KindNewcomer);
            Assert.Equal(FamilyTree.NewcomerKey(77), newcomer.Key);
            Assert.Equal(RaceIds.Vodnik, newcomer.RaceId);
            Assert.False(newcomer.IsFemale);
            Assert.Null(newcomer.Name);
            Assert.Equal(4, newcomer.AptitudeStrength);
            Assert.All(view.Edges.Where(e => e.Parent == newcomer.Key), e => Assert.Equal("father", e.Role));
            // The sibling is in the window too, through the same newcomer node.
            Assert.Equal(2, view.Edges.Count(e => e.Parent == newcomer.Key));
        }

        // Test 4: status from the roster and the Retired rows.
        [Fact]
        public async Task Status_IsRoster_Retired_OrRemembered()
        {
            var live = new Person { Name = "Live", Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var culled = new Person { Name = "Culled", Born = 2, Origin = (short)ChronicleBirthOrigin.Founder };
            var old = new Person { Name = "Old", Born = 3, Origin = (short)ChronicleBirthOrigin.Founder };
            long playerId = await SeedAsync(new[] { live, culled, old }, roster: new[] { live.Id }, retired: new[] { culled.Id });

            var graph = await LoadAsync(playerId);
            string StatusOf(Person p) => graph.Node(FamilyTree.MemberKey(p.Id))!.Status!;
            Assert.Equal(FamilyTree.StatusRoster, StatusOf(live));
            Assert.Equal(FamilyTree.StatusRetired, StatusOf(culled));
            Assert.Equal(FamilyTree.StatusRemembered, StatusOf(old));
            Assert.Equal(live.Id.ToString("D"), FamilyTree.Summary(graph).DefaultFocus);
            Assert.Single(FamilyTree.Members(graph, new FamilyTree.MembersQuery { Status = FamilyTree.StatusRetired }).Items);
        }

        // Test 6: the 200-node cap and the "more" flags at the window's edge.
        [Fact]
        public async Task AWindow_IsCappedAt200_AndFlagsWhatIsBeyondIt()
        {
            var people = new List<Person>();
            var root = new Person { Name = "Root", Generation = 0, Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var mate = new Person { Name = "Mate", Female = true, Generation = 0, Born = 2, Origin = (short)ChronicleBirthOrigin.Founder };
            people.Add(root); people.Add(mate);
            for (int i = 0; i < 300; i++) people.Add(new Person { Name = $"Child {i}", Generation = 1, Father = root.Id, Mother = mate.Id, Born = 10 + i });
            // A chain above the root's first child, to see MoreUp at the top edge.
            var deep = new Person { Name = "Deep", Generation = 2, Father = people[2].Id, Mother = people[3].Id, Born = 1_000 };
            people.Add(deep);
            long playerId = await SeedAsync(people);
            var graph = await LoadAsync(playerId);

            var wide = FamilyTree.Focus(graph, root.Id, up: 0, down: 2)!;
            Assert.Equal(FamilyTree.MaxFocusMembers, wide.Nodes.Count);
            Assert.True(wide.Truncated);
            Assert.True(wide.Nodes.Single(n => n.Key == wide.Focus).MoreDown);

            var narrow = FamilyTree.Focus(graph, deep.Id, up: 1, down: 0)!;
            Assert.False(narrow.Truncated);
            Assert.True(narrow.Nodes.Where(n => n.Generation == 1).All(n => n.MoreUp), "the parents' own parents are outside a one-generation window");
            Assert.False(narrow.Nodes.Single(n => n.Key == narrow.Focus).MoreUp);
        }

        // Test 7: another account's member is not found, not leaked.
        [Fact]
        public async Task AnotherAccountsMember_IsNotFound()
        {
            var mine = new Person { Name = "Mine", Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            var theirs = new Person { Name = "Theirs", Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            long me = await SeedAsync(new[] { mine });
            await SeedAsync(new[] { theirs });

            var graph = await LoadAsync(me);
            Assert.Null(FamilyTree.Focus(graph, theirs.Id, 3, 2));
            Assert.Empty(FamilyTree.Members(graph, new FamilyTree.MembersQuery { Branch = theirs.Id }).Items);
            Assert.DoesNotContain(FamilyTree.Members(graph, new FamilyTree.MembersQuery()).Items, n => n.CharacterId == theirs.Id);
        }

        // Test 8: after an account erasure (F6) the family is empty.
        [Fact]
        public async Task AfterAnErasure_TheFamilyIsEmpty()
        {
            var a = new Person { Name = "Gone", Born = 1, Origin = (short)ChronicleBirthOrigin.Founder };
            long playerId = await SeedAsync(new[] { a }, roster: new[] { a.Id });
            Assert.Equal(1, (await LoadAsync(playerId)).MemberCount);

            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null);
            Assert.True(await engine.ExecuteGdprPurgeAsync(playerId));

            var graph = await LoadAsync(playerId);
            Assert.Equal(0, graph.MemberCount);
            Assert.Null(FamilyTree.Summary(graph).DefaultFocus);
        }

        /// <summary>
        /// Sixty generations of about 83 members, each child of two members of
        /// the generation above chosen at random from a fixed seed - which
        /// collapses pedigrees all over, as kin breeding does - with a few
        /// unknown parents and Inn newcomers mixed in.
        /// </summary>
        private static List<Person> SyntheticFamily(int generations, int total, int seed)
        {
            var random = new Random(seed);
            var people = new List<Person>();
            int perGeneration = total / generations;
            List<Person> previous = new();
            long born = 1;
            for (int g = 0; g < generations; g++)
            {
                var current = new List<Person>();
                int count = g == generations - 1 ? total - people.Count : perGeneration;
                for (int i = 0; i < count; i++)
                {
                    var p = new Person { Name = $"Member {g}-{i} Ní Bhriain", Female = random.Next(2) == 0, Generation = g, Born = born++, Race = (byte)(1 + random.Next(6)) };
                    if (g == 0)
                    {
                        p.Origin = (short)ChronicleBirthOrigin.Founder;
                    }
                    else if (random.Next(20) == 0)
                    {
                        p.Origin = (short)ChronicleBirthOrigin.BredWithNewcomer;
                        p.Mother = previous[random.Next(previous.Count)].Id;
                        p.NewcomerId = 1_000_000 + people.Count;
                        p.NewcomerRace = RaceIds.Human;
                        p.NewcomerFemale = false;
                    }
                    else
                    {
                        p.Father = random.Next(40) == 0 ? Guid.NewGuid() : previous[random.Next(previous.Count)].Id; // an unknown, now and then
                        p.Mother = previous[random.Next(previous.Count)].Id;
                    }
                    current.Add(p);
                }
                people.AddRange(current);
                previous = current;
            }
            return people;
        }

        // Tests 5 and the measurement: 5,000 members over 60 generations.
        [Fact]
        public async Task SixtyGenerations_FiveThousandMembers_PageExactlyOnce_AndStayWithinBudget()
        {
            var people = SyntheticFamily(60, 5_000, seed: 2026);
            var roster = people.TakeLast(3).Select(p => p.Id).ToArray();
            var retired = people.Skip(100).Take(40).Select(p => p.Id).ToArray();
            long playerId = await SeedAsync(people, roster, retired);
            var graph = await LoadAsync(playerId);
            Assert.Equal(5_000, graph.MemberCount);
            Assert.Equal(59, FamilyTree.Summary(graph).DeepestGeneration);

            // Walking every page returns each member once, in order.
            async Task<List<FamilyTree.FamilyNode>> WalkAsync(FamilyTree.MembersQuery query)
            {
                var seen = new List<FamilyTree.FamilyNode>();
                string? cursor = null;
                int pages = 0;
                do
                {
                    query.Cursor = cursor;
                    var page = FamilyTree.Members(graph, query);
                    Assert.True(page.Items.Count <= FamilyTree.MaxPageSize);
                    seen.AddRange(page.Items);
                    cursor = page.NextCursor;
                    Assert.True(++pages < 1_000, "the cursor never ended");
                } while (cursor != null);
                await Task.CompletedTask;
                return seen;
            }

            var everyone = await WalkAsync(new FamilyTree.MembersQuery { Limit = 100 });
            Assert.Equal(5_000, everyone.Count);
            Assert.Equal(5_000, everyone.Select(n => n.CharacterId).Distinct().Count());
            for (int i = 1; i < everyone.Count; i++)
            {
                var (a, b) = (everyone[i - 1], everyone[i]);
                Assert.True(a.Generation < b.Generation || (a.Generation == b.Generation && a.BornAtEpoch <= b.BornAtEpoch), $"out of order at {i}");
            }

            // Each filter, walked, equals the same filter applied directly.
            var byId = people.ToDictionary(p => p.Id);
            var branchRoot = people[200];
            var branch = FamilyTree.Branch(graph, branchRoot.Id);
            var cases = new (FamilyTree.MembersQuery Query, Func<Person, bool> Expect)[]
            {
                (new() { GenerationFrom = 10, GenerationTo = 12, Limit = 37 }, p => p.Generation is >= 10 and <= 12),
                (new() { RaceId = 3, Limit = 50 }, p => p.Race == 3),
                (new() { Status = FamilyTree.StatusRetired }, p => retired.Contains(p.Id)),
                (new() { Search = "41-7", Limit = 5 }, p => p.Name.Contains("41-7")),
                (new() { Branch = branchRoot.Id, Limit = 64 }, p => branch.Contains(FamilyTree.MemberKey(p.Id))),
            };
            foreach (var (query, expect) in cases)
            {
                var walked = (await WalkAsync(query)).Select(n => n.CharacterId!.Value).ToHashSet();
                var direct = people.Where(expect).Select(p => p.Id).ToHashSet();
                Assert.True(direct.SetEquals(walked), $"filter mismatch: walked {walked.Count}, expected {direct.Count}");
            }
            Assert.True(branch.Count > 1, "the branch has descendants");
            Assert.Contains(FamilyTree.MemberKey(branchRoot.Id), branch);

            // The measurement (design section 6): load + focus and load + a
            // members page, 100 requests each, at the server, in process.
            var focusId = roster[0];
            var json = new JsonSerializerOptions { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
            var focusTimes = new List<double>();
            var pageTimes = new List<double>();
            int focusBytes = 0, pageBytes = 0;
            for (int i = 0; i < 100; i++)
            {
                var clock = Stopwatch.StartNew();
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    var g = await FamilyTree.LoadAsync(db, playerId);
                    var view = FamilyTree.Focus(g, focusId, 3, 2)!;
                    focusBytes = JsonSerializer.SerializeToUtf8Bytes(view, json).Length;
                }
                focusTimes.Add(clock.Elapsed.TotalMilliseconds);

                clock.Restart();
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    var g = await FamilyTree.LoadAsync(db, playerId);
                    var page = FamilyTree.Members(g, new FamilyTree.MembersQuery { GenerationFrom = 30, Limit = 50 });
                    pageBytes = JsonSerializer.SerializeToUtf8Bytes(page, json).Length;
                }
                pageTimes.Add(clock.Elapsed.TotalMilliseconds);
            }
            static double Pct(List<double> xs, double p) { var s = xs.OrderBy(x => x).ToList(); return s[(int)Math.Min(s.Count - 1, Math.Floor(p * s.Count))]; }
            _output.WriteLine($"focus: median {Pct(focusTimes, 0.5):F1} ms, p95 {Pct(focusTimes, 0.95):F1} ms, {focusBytes} bytes");
            _output.WriteLine($"members page: median {Pct(pageTimes, 0.5):F1} ms, p95 {Pct(pageTimes, 0.95):F1} ms, {pageBytes} bytes");
            Console.WriteLine($"F2 MEASUREMENT focus median {Pct(focusTimes, 0.5):F1} ms p95 {Pct(focusTimes, 0.95):F1} ms {focusBytes} B; members median {Pct(pageTimes, 0.5):F1} ms p95 {Pct(pageTimes, 0.95):F1} ms {pageBytes} B");

            Assert.True(focusBytes < 40_000, $"a focus answer is {focusBytes} bytes");
            Assert.True(pageBytes < 40_000, $"a members page is {pageBytes} bytes");
            // A regression guard, deliberately above the 50 ms design budget: the
            // budget is reported from a quiet machine, this catches several-fold worse.
            Assert.True(Pct(focusTimes, 0.5) < 250, $"focus median {Pct(focusTimes, 0.5):F1} ms");
            Assert.True(Pct(pageTimes, 0.5) < 250, $"members median {Pct(pageTimes, 0.5):F1} ms");
        }
    }
}
