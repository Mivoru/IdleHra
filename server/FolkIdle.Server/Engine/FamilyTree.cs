using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// F2: the family tree, read from the F1 chronicle
    /// (docs/design/F2_FAMILY_TREE_DESIGN_2026_12.md). Read-only.
    /// </summary>
    /// <remarks>
    /// Modul: IT IS A GRAPH, NOT A TREE. Breeding with kin is allowed, so one
    /// ancestor can stand on both the father's and the mother's side (pedigree
    /// collapse). Every member is ONE node, reached by as many edges as there
    /// are paths to it; nothing is ever duplicated, so the size cannot grow
    /// exponentially with depth however inbred the family is.
    ///
    /// THREE KINDS OF NODE, and two of them are not people with a profile:
    /// - a member: a Birth row (name, sex, genome, parents, aptitudes);
    /// - an unknown ancestor: a parent id some Birth row names that has no
    ///   Birth row itself (culled before F1 existed). Nothing is invented for
    ///   it: no name, no sex, no race - F1 refuses to guess and so does this;
    /// - an Inn newcomer: the other parent of an Inn birth, drawn from the
    ///   child's snapshot (F1, 3ad8b710), one node per NewcomerId, so two
    ///   children of one newcomer share it.
    ///
    /// ONE ACCOUNT'S BIRTH ROWS ARE READ WHOLE, then cut in memory. The design
    /// sketched recursive CTEs; at the planned size (about 1,000 members after
    /// a year, tested at 5,000 over 60 generations) one account's graph columns
    /// are a few hundred kilobytes read through F1's (PlayerId, Kind) index,
    /// and the pedigree-collapse, placeholder and newcomer rules are far
    /// clearer and testable in C#. FamilyTreeTests measures it at 5,000
    /// members; if it ever misses the budget the CTEs are the next step, and
    /// no migration is needed until then.
    /// </remarks>
    public static class FamilyTree
    {
        public const int MaxFocusMembers = 200;
        public const int MaxUp = 6;
        public const int MaxDown = 4;
        public const int DefaultPageSize = 50;
        public const int MaxPageSize = 100;
        public const int MinSearchLength = 2;

        public const string KindMember = "member";
        public const string KindUnknown = "unknown";
        public const string KindNewcomer = "newcomer";

        public const string StatusRoster = "roster";
        public const string StatusRetired = "retired";
        public const string StatusRemembered = "remembered";

        public sealed class FamilyNode
        {
            public string Key { get; set; } = string.Empty;
            public string Kind { get; set; } = KindMember;
            public Guid? CharacterId { get; set; }
            public string? Name { get; set; }
            public bool? IsFemale { get; set; }
            public int? RaceId { get; set; }
            public int? Generation { get; set; }
            public string? Status { get; set; }
            public short? Origin { get; set; }
            public long? BornAtEpoch { get; set; }
            public int? AptitudeStrength { get; set; }
            public int? AptitudeSkill { get; set; }
            public int? AptitudeEndurance { get; set; }
            public int? AptitudeFortune { get; set; }
            public long? TraitMask { get; set; }
            public bool? IsInbred { get; set; }
            public bool? IsEpicMutation { get; set; }
            /// <summary>A parent of this node exists in the family but is outside the window.</summary>
            public bool MoreUp { get; set; }
            /// <summary>A child of this node exists in the family but is outside the window.</summary>
            public bool MoreDown { get; set; }
        }

        public sealed class FamilyEdge
        {
            public string Parent { get; set; } = string.Empty;
            public string Child { get; set; } = string.Empty;
            /// <summary>"father", "mother", or "parent" when the Inn newcomer's side is the unknown one.</summary>
            public string Role { get; set; } = "parent";
        }

        public sealed class FocusView
        {
            public string Focus { get; set; } = string.Empty;
            public int Up { get; set; }
            public int Down { get; set; }
            public bool Truncated { get; set; }
            public List<FamilyNode> Nodes { get; set; } = new();
            public List<FamilyEdge> Edges { get; set; } = new();
        }

        public sealed class GenerationCount
        {
            public int Generation { get; set; }
            public int Count { get; set; }
        }

        public sealed class RaceCount
        {
            public int RaceId { get; set; }
            public int Count { get; set; }
        }

        public sealed class SummaryView
        {
            public int Members { get; set; }
            public int DeepestGeneration { get; set; }
            public int UnknownAncestors { get; set; }
            public int Newcomers { get; set; }
            public string? DefaultFocus { get; set; }
            public List<GenerationCount> ByGeneration { get; set; } = new();
            public List<RaceCount> ByRace { get; set; } = new();
            public List<FamilyNode> Founders { get; set; } = new();

            // Modul: BLOOD GOALS (2026-12-20). The Family tab's blood collection
            // needs "which traits has this family carried", and the members
            // route pages at 50 (max 100): a veteran family would take a dozen
            // requests for one OR. So the summary folds it here, read-only.
            // MEMBERS only: an Inn newcomer stands in the tree as a child's
            // parent but never joined the family. "Carried" is "known to the
            // family tree": births before the chronicle began are not in it.
            // An older server sends none of these, and the client shows
            // "not known yet" rather than an empty collection.
            /// <summary>OR of every member's TraitMask.</summary>
            public long CarriedTraitMask { get; set; }
            /// <summary>Whether any member was born an epic mutation.</summary>
            public bool CarriedEpic { get; set; }
            /// <summary>Where each trait can come from: BreedingTraits.SourcesOf, so the client keeps no copy of the rules.</summary>
            public List<TraitSource> TraitSources { get; set; } = new();
        }

        public sealed class MembersQuery
        {
            public int? GenerationFrom { get; set; }
            public int? GenerationTo { get; set; }
            public int? RaceId { get; set; }
            /// <summary>The descendants of this member, the member included.</summary>
            public Guid? Branch { get; set; }
            public string? Status { get; set; }
            public string? Search { get; set; }
            public string? Cursor { get; set; }
            public int Limit { get; set; } = DefaultPageSize;
        }

        public sealed class MembersPage
        {
            public List<FamilyNode> Items { get; set; } = new();
            public string? NextCursor { get; set; }
            public int Total { get; set; }
        }

        /// <summary>The whole family of one account as a graph. Built per request; read-only.</summary>
        public sealed class Graph
        {
            internal readonly Dictionary<string, FamilyNode> Nodes = new(StringComparer.Ordinal);
            internal readonly Dictionary<string, List<(string Parent, string Role)>> ParentsOf = new(StringComparer.Ordinal);
            internal readonly Dictionary<string, List<string>> ChildrenOf = new(StringComparer.Ordinal);
            /// <summary>Members only, in (generation, birth time, id) order: the Members view's order.</summary>
            internal readonly List<FamilyNode> Members = new();

            public int MemberCount => Members.Count;
            public bool Contains(string key) => Nodes.ContainsKey(key);
            public FamilyNode? Node(string key) => Nodes.TryGetValue(key, out var n) ? n : null;
            public IReadOnlyList<(string Parent, string Role)> Parents(string key) =>
                ParentsOf.TryGetValue(key, out var p) ? p : (IReadOnlyList<(string, string)>)Array.Empty<(string, string)>();
            public IReadOnlyList<string> Children(string key) =>
                ChildrenOf.TryGetValue(key, out var c) ? c : (IReadOnlyList<string>)Array.Empty<string>();
        }

        public static string MemberKey(Guid id) => "m:" + id.ToString("D");
        public static string UnknownKey(Guid id) => "u:" + id.ToString("D");
        public static string NewcomerKey(long newcomerId) => "n:" + newcomerId.ToString(CultureInfo.InvariantCulture);
        /// <summary>An Inn birth without a NewcomerId (a backfilled row) still gets its own newcomer node.</summary>
        public static string LoneNewcomerKey(Guid childId) => "n:c:" + childId.ToString("D");

        /// <summary>The race in a member's own genome: the dominant race locus, as RaceIcon shows.</summary>
        public static int? RaceOf(long? geneticVector) => geneticVector.HasValue ? (int)(geneticVector.Value & 0xFF) : null;

        private sealed class BirthRow
        {
            public Guid CharacterId { get; set; }
            public long Id { get; set; }
            public long OccurredAtEpoch { get; set; }
            public short? Origin { get; set; }
            public string? Name { get; set; }
            public bool? IsFemale { get; set; }
            public long? GeneticVector { get; set; }
            public int? GenerationIndex { get; set; }
            public Guid? ParentPaternalId { get; set; }
            public Guid? ParentMaternalId { get; set; }
            public int? AptitudeStrength { get; set; }
            public int? AptitudeSkill { get; set; }
            public int? AptitudeEndurance { get; set; }
            public int? AptitudeFortune { get; set; }
            public long? TraitMask { get; set; }
            public bool? IsEpicMutation { get; set; }
            public bool? IsInbred { get; set; }
            public long? NewcomerId { get; set; }
            public int? NewcomerRaceId { get; set; }
            public bool? NewcomerIsFemale { get; set; }
            public int? NewcomerAptitudeStrength { get; set; }
            public int? NewcomerAptitudeSkill { get; set; }
            public int? NewcomerAptitudeEndurance { get; set; }
            public int? NewcomerAptitudeFortune { get; set; }
            public long? NewcomerTraitMask { get; set; }
        }

        /// <summary>Reads one account's family. Another account's rows are never read.</summary>
        public static async Task<Graph> LoadAsync(FolkIdleDbContext db, long playerId, CancellationToken cancellationToken = default)
        {
            short birth = (short)ChronicleEventKind.Birth;
            short retired = (short)ChronicleEventKind.Retired;

            var births = await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.Kind == birth && e.CharacterId != null)
                .Select(e => new BirthRow
                {
                    CharacterId = e.CharacterId!.Value,
                    Id = e.Id,
                    OccurredAtEpoch = e.OccurredAtEpoch,
                    Origin = e.Origin,
                    Name = e.Name,
                    IsFemale = e.IsFemale,
                    GeneticVector = e.GeneticVector,
                    GenerationIndex = e.GenerationIndex,
                    ParentPaternalId = e.ParentPaternalId,
                    ParentMaternalId = e.ParentMaternalId,
                    AptitudeStrength = e.AptitudeStrength,
                    AptitudeSkill = e.AptitudeSkill,
                    AptitudeEndurance = e.AptitudeEndurance,
                    AptitudeFortune = e.AptitudeFortune,
                    TraitMask = e.TraitMask,
                    IsEpicMutation = e.IsEpicMutation,
                    IsInbred = e.IsInbred,
                    NewcomerId = e.NewcomerId,
                    NewcomerRaceId = e.NewcomerRaceId,
                    NewcomerIsFemale = e.NewcomerIsFemale,
                    NewcomerAptitudeStrength = e.NewcomerAptitudeStrength,
                    NewcomerAptitudeSkill = e.NewcomerAptitudeSkill,
                    NewcomerAptitudeEndurance = e.NewcomerAptitudeEndurance,
                    NewcomerAptitudeFortune = e.NewcomerAptitudeFortune,
                    NewcomerTraitMask = e.NewcomerTraitMask,
                })
                .ToListAsync(cancellationToken);

            var retiredIds = (await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.Kind == retired && e.CharacterId != null)
                .Select(e => e.CharacterId!.Value)
                .ToListAsync(cancellationToken)).ToHashSet();

            var rosterIds = (await db.CharacterRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .Select(c => c.Id)
                .ToListAsync(cancellationToken)).ToHashSet();

            return Build(births, rosterIds, retiredIds);
        }

        private static Graph Build(List<BirthRow> births, HashSet<Guid> rosterIds, HashSet<Guid> retiredIds)
        {
            var graph = new Graph();

            // A character has one Birth row (F1's DedupKey); if a corrupt pair
            // ever exists, the first recorded one wins rather than two nodes.
            foreach (var b in births.OrderBy(b => b.Id))
            {
                string key = MemberKey(b.CharacterId);
                if (graph.Nodes.ContainsKey(key)) continue;
                var node = new FamilyNode
                {
                    Key = key,
                    Kind = KindMember,
                    CharacterId = b.CharacterId,
                    Name = b.Name,
                    IsFemale = b.IsFemale,
                    RaceId = RaceOf(b.GeneticVector),
                    Generation = b.GenerationIndex ?? 0,
                    // In the roster wins over retired: a Retired row followed by
                    // a return is not a path today, but the live row is the truth.
                    Status = rosterIds.Contains(b.CharacterId) ? StatusRoster
                           : retiredIds.Contains(b.CharacterId) ? StatusRetired
                           : StatusRemembered,
                    Origin = b.Origin,
                    BornAtEpoch = b.OccurredAtEpoch,
                    AptitudeStrength = b.AptitudeStrength,
                    AptitudeSkill = b.AptitudeSkill,
                    AptitudeEndurance = b.AptitudeEndurance,
                    AptitudeFortune = b.AptitudeFortune,
                    TraitMask = b.TraitMask,
                    IsInbred = b.IsInbred,
                    IsEpicMutation = b.IsEpicMutation,
                };
                graph.Nodes[key] = node;
            }

            var memberIds = births.Select(b => b.CharacterId).ToHashSet();
            foreach (var b in births.OrderBy(b => b.Id))
            {
                string child = MemberKey(b.CharacterId);
                if (graph.ParentsOf.ContainsKey(child)) continue; // duplicate row, see above

                var parents = new List<(string, string)>();
                AddParent(graph, parents, b.ParentPaternalId, "father", memberIds);
                AddParent(graph, parents, b.ParentMaternalId, "mother", memberIds);

                // The Inn parent: the side the hero does not fill.
                bool innBirth = b.Origin == (short)ChronicleBirthOrigin.BredWithNewcomer || b.NewcomerId.HasValue;
                if (innBirth && (b.ParentPaternalId == null || b.ParentMaternalId == null))
                {
                    string key = b.NewcomerId.HasValue ? NewcomerKey(b.NewcomerId.Value) : LoneNewcomerKey(b.CharacterId);
                    if (!graph.Nodes.ContainsKey(key))
                    {
                        graph.Nodes[key] = new FamilyNode
                        {
                            Key = key,
                            Kind = KindNewcomer,
                            IsFemale = b.NewcomerIsFemale,
                            RaceId = b.NewcomerRaceId,
                            AptitudeStrength = b.NewcomerAptitudeStrength,
                            AptitudeSkill = b.NewcomerAptitudeSkill,
                            AptitudeEndurance = b.NewcomerAptitudeEndurance,
                            AptitudeFortune = b.NewcomerAptitudeFortune,
                            TraitMask = b.NewcomerTraitMask,
                        };
                    }
                    string role = b.ParentPaternalId == null && b.ParentMaternalId != null ? "father"
                                : b.ParentMaternalId == null && b.ParentPaternalId != null ? "mother"
                                : "parent";
                    Link(parents, key, role);
                }

                graph.ParentsOf[child] = parents;
                foreach (var (parent, _) in parents)
                {
                    if (!graph.ChildrenOf.TryGetValue(parent, out var list)) graph.ChildrenOf[parent] = list = new List<string>();
                    list.Add(child);
                }
            }

            graph.Members.AddRange(graph.Nodes.Values
                .Where(n => n.Kind == KindMember)
                .OrderBy(n => n.Generation ?? 0)
                .ThenBy(n => n.BornAtEpoch ?? 0)
                .ThenBy(n => n.CharacterId!.Value));

            // Children in birth order, so a strip reads oldest first.
            foreach (var list in graph.ChildrenOf.Values)
            {
                list.Sort((a, c) =>
                {
                    var na = graph.Nodes[a];
                    var nc = graph.Nodes[c];
                    int byTime = (na.BornAtEpoch ?? 0).CompareTo(nc.BornAtEpoch ?? 0);
                    return byTime != 0 ? byTime : string.CompareOrdinal(a, c);
                });
            }

            return graph;
        }

        private static void AddParent(Graph graph, List<(string, string)> parents, Guid? parentId, string role, HashSet<Guid> memberIds)
        {
            if (parentId == null || parentId == Guid.Empty) return;
            string key;
            if (memberIds.Contains(parentId.Value))
            {
                key = MemberKey(parentId.Value);
            }
            else
            {
                key = UnknownKey(parentId.Value);
                if (!graph.Nodes.ContainsKey(key))
                {
                    // Deliberately empty: an ancestor whose name was not kept.
                    graph.Nodes[key] = new FamilyNode { Key = key, Kind = KindUnknown };
                }
            }
            Link(parents, key, role);
        }

        private static void Link(List<(string, string)> parents, string parent, string role)
        {
            // Both parent columns naming one character (a corrupt row) is one edge, not two.
            if (parents.Any(p => p.Item1 == parent)) return;
            parents.Add((parent, role));
        }

        /// <summary>
        /// One member in the middle and the family around it: ancestors up to
        /// <paramref name="up"/> generations, descendants down to
        /// <paramref name="down"/>, and the focus's siblings. Every node once.
        /// Null when the member is not in this account's family.
        /// </summary>
        public static FocusView? Focus(Graph graph, Guid memberId, int up, int down)
        {
            string focus = MemberKey(memberId);
            if (!graph.Contains(focus)) return null;
            up = Math.Clamp(up, 0, MaxUp);
            down = Math.Clamp(down, 0, MaxDown);

            var included = new HashSet<string>(StringComparer.Ordinal) { focus };
            var order = new List<string> { focus };
            bool truncated = false;

            bool Add(string key)
            {
                if (included.Contains(key)) return true;
                if (included.Count >= MaxFocusMembers) { truncated = true; return false; }
                included.Add(key);
                order.Add(key);
                return true;
            }

            // Upward, breadth first: nearer ancestors before farther ones, so
            // the cap cuts the far edge of the window, never a parent.
            var frontier = new List<string> { focus };
            for (int depth = 0; depth < up && frontier.Count > 0 && !truncated; depth++)
            {
                var next = new List<string>();
                foreach (var key in frontier)
                {
                    foreach (var (parent, _) in graph.Parents(key))
                    {
                        bool isNew = !included.Contains(parent);
                        if (!Add(parent)) break;
                        if (isNew) next.Add(parent);
                    }
                    if (truncated) break;
                }
                frontier = next;
            }

            // Siblings: the other children of the focus's parents.
            foreach (var (parent, _) in graph.Parents(focus))
            {
                foreach (var sibling in graph.Children(parent))
                {
                    if (!Add(sibling)) break;
                }
                if (truncated) break;
            }

            frontier = new List<string> { focus };
            for (int depth = 0; depth < down && frontier.Count > 0 && !truncated; depth++)
            {
                var next = new List<string>();
                foreach (var key in frontier)
                {
                    foreach (var child in graph.Children(key))
                    {
                        bool isNew = !included.Contains(child);
                        if (!Add(child)) break;
                        if (isNew) next.Add(child);
                    }
                    if (truncated) break;
                }
                frontier = next;
            }

            var view = new FocusView { Focus = focus, Up = up, Down = down, Truncated = truncated };
            foreach (var key in order)
            {
                var source = graph.Node(key)!;
                var copy = Copy(source);
                copy.MoreUp = graph.Parents(key).Any(p => !included.Contains(p.Parent));
                copy.MoreDown = graph.Children(key).Any(c => !included.Contains(c));
                view.Nodes.Add(copy);
                foreach (var (parent, role) in graph.Parents(key))
                {
                    if (included.Contains(parent)) view.Edges.Add(new FamilyEdge { Parent = parent, Child = key, Role = role });
                }
            }
            return view;
        }

        public static SummaryView Summary(Graph graph)
        {
            var members = graph.Members;
            var summary = new SummaryView
            {
                Members = members.Count,
                DeepestGeneration = members.Count == 0 ? 0 : members.Max(m => m.Generation ?? 0),
                UnknownAncestors = graph.Nodes.Values.Count(n => n.Kind == KindUnknown),
                Newcomers = graph.Nodes.Values.Count(n => n.Kind == KindNewcomer),
                ByGeneration = members.GroupBy(m => m.Generation ?? 0).OrderBy(g => g.Key)
                    .Select(g => new GenerationCount { Generation = g.Key, Count = g.Count() }).ToList(),
                ByRace = members.Where(m => m.RaceId.HasValue).GroupBy(m => m.RaceId!.Value).OrderBy(g => g.Key)
                    .Select(g => new RaceCount { RaceId = g.Key, Count = g.Count() }).ToList(),
                // A founder has no parent of any kind in the chronicle.
                Founders = members.Where(m => graph.Parents(m.Key).Count == 0).Take(50).Select(Copy).ToList(),
                CarriedTraitMask = members.Aggregate(0L, (mask, m) => mask | (m.TraitMask ?? 0L)),
                CarriedEpic = members.Any(m => m.IsEpicMutation == true),
                TraitSources = BreedingTraits.AllSources().ToList(),
            };
            // Owner decision 3 (recommended): the newest member of the roster,
            // or the newest member at all when nobody is in the roster.
            var newest = members.Where(m => m.Status == StatusRoster).OrderByDescending(m => m.BornAtEpoch ?? 0).ThenByDescending(m => m.Key, StringComparer.Ordinal).FirstOrDefault()
                      ?? members.OrderByDescending(m => m.BornAtEpoch ?? 0).FirstOrDefault();
            summary.DefaultFocus = newest?.CharacterId?.ToString("D");
            return summary;
        }

        /// <summary>The descendants of one member, the member included; empty when it is not a member.</summary>
        public static HashSet<string> Branch(Graph graph, Guid memberId)
        {
            var result = new HashSet<string>(StringComparer.Ordinal);
            string root = MemberKey(memberId);
            if (!graph.Contains(root)) return result;
            var stack = new Stack<string>();
            stack.Push(root);
            while (stack.Count > 0)
            {
                var key = stack.Pop();
                if (!result.Add(key)) continue; // a collapsed pedigree reaches a descendant twice
                foreach (var child in graph.Children(key)) stack.Push(child);
            }
            return result;
        }

        /// <summary>
        /// The Members view: filtered, in (generation, birth time, id) order,
        /// paged by a keyset cursor so a page never repeats or skips a member
        /// while the family grows between two requests.
        /// </summary>
        public static MembersPage Members(Graph graph, MembersQuery query)
        {
            int limit = Math.Clamp(query.Limit <= 0 ? DefaultPageSize : query.Limit, 1, MaxPageSize);
            HashSet<string>? branch = query.Branch.HasValue ? Branch(graph, query.Branch.Value) : null;
            string? search = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim();
            if (search != null && search.Length < MinSearchLength) search = null;
            string? status = query.Status is StatusRoster or StatusRetired or StatusRemembered ? query.Status : null;

            IEnumerable<FamilyNode> filtered = graph.Members.Where(m =>
                (query.GenerationFrom == null || (m.Generation ?? 0) >= query.GenerationFrom) &&
                (query.GenerationTo == null || (m.Generation ?? 0) <= query.GenerationTo) &&
                (query.RaceId == null || m.RaceId == query.RaceId) &&
                (branch == null || branch.Contains(m.Key)) &&
                (status == null || m.Status == status) &&
                (search == null || (m.Name ?? string.Empty).Contains(search, StringComparison.OrdinalIgnoreCase)));

            var all = filtered.ToList();
            var page = new MembersPage { Total = all.Count };

            IEnumerable<FamilyNode> after = all;
            if (TryParseCursor(query.Cursor, out var cursor))
            {
                after = all.Where(m => Compare(m, cursor) > 0);
            }

            var items = after.Take(limit + 1).ToList();
            bool more = items.Count > limit;
            if (more) items.RemoveAt(limit);
            page.Items = items.Select(Copy).ToList();
            if (more) page.NextCursor = CursorOf(items[^1]);
            return page;
        }

        private readonly record struct CursorKey(int Generation, long Born, Guid Id);

        private static int Compare(FamilyNode m, CursorKey c)
        {
            int g = (m.Generation ?? 0).CompareTo(c.Generation);
            if (g != 0) return g;
            int t = (m.BornAtEpoch ?? 0).CompareTo(c.Born);
            if (t != 0) return t;
            return m.CharacterId!.Value.CompareTo(c.Id);
        }

        public static string CursorOf(FamilyNode m) =>
            string.Join('_', (m.Generation ?? 0).ToString(CultureInfo.InvariantCulture),
                (m.BornAtEpoch ?? 0).ToString(CultureInfo.InvariantCulture), m.CharacterId!.Value.ToString("N"));

        private static bool TryParseCursor(string? text, out CursorKey cursor)
        {
            cursor = default;
            if (string.IsNullOrEmpty(text)) return false;
            var parts = text.Split('_');
            if (parts.Length != 3) return false;
            if (!int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out int g)) return false;
            if (!long.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out long t)) return false;
            if (!Guid.TryParseExact(parts[2], "N", out var id)) return false;
            cursor = new CursorKey(g, t, id);
            return true;
        }

        private static FamilyNode Copy(FamilyNode n) => new()
        {
            Key = n.Key,
            Kind = n.Kind,
            CharacterId = n.CharacterId,
            Name = n.Name,
            IsFemale = n.IsFemale,
            RaceId = n.RaceId,
            Generation = n.Generation,
            Status = n.Status,
            Origin = n.Origin,
            BornAtEpoch = n.BornAtEpoch,
            AptitudeStrength = n.AptitudeStrength,
            AptitudeSkill = n.AptitudeSkill,
            AptitudeEndurance = n.AptitudeEndurance,
            AptitudeFortune = n.AptitudeFortune,
            TraitMask = n.TraitMask,
            IsInbred = n.IsInbred,
            IsEpicMutation = n.IsEpicMutation,
        };
    }
}
