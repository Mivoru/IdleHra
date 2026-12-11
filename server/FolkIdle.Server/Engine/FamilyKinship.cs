using System;
using System.Collections.Generic;
using System.Linq;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// F3: how two members of one family are related, read from F2's graph.
    /// </summary>
    /// <remarks>
    /// Modul: STRUCTURE HERE, WORDS IN THE CLIENT. The answer is the shape of
    /// the relation - steps up from the first member to the nearest shared
    /// ancestor, steps down from it to the second - and the client turns
    /// (Up 2, Down 0) into "grandmother". One computation, so the Household
    /// tab and any later screen cannot disagree about who is whose cousin.
    ///
    /// The graph is built from Birth rows, so a culled ancestor still links
    /// its descendants. An ancestor culled BEFORE the chronicle began is an
    /// "unknown" node keyed by its id, which still links two of its children:
    /// the relation is real even though the person is not recorded. Two
    /// children of one Inn newcomer share the newcomer's node, so they are
    /// half-siblings, which they are. What the graph cannot see it does not
    /// guess: no shared node means "no recorded blood relation".
    /// </remarks>
    public static class FamilyKinship
    {
        public sealed class Kinship
        {
            /// <summary>False when no shared ancestor is recorded.</summary>
            public bool Related { get; set; }
            /// <summary>Steps from the first member up to the shared ancestor. 0: the first member is the ancestor.</summary>
            public int Up { get; set; }
            /// <summary>Steps from the shared ancestor down to the second member. 0: the second member is the ancestor.</summary>
            public int Down { get; set; }
            /// <summary>Related through one shared ancestor where a full relation has two (half-siblings, half-cousins).</summary>
            public bool Half { get; set; }
            /// <summary>The two are the parents of a child together. Independent of Related.</summary>
            public bool CoParents { get; set; }
        }

        /// <summary>Every ancestor of a node with its nearest distance. The node itself at 0.</summary>
        public static Dictionary<string, int> AncestorDepths(FamilyTree.Graph graph, string key)
        {
            var depth = new Dictionary<string, int> { [key] = 0 };
            var queue = new Queue<string>();
            queue.Enqueue(key);
            while (queue.Count > 0)
            {
                var at = queue.Dequeue();
                int next = depth[at] + 1;
                foreach (var (parent, _) in graph.Parents(at))
                {
                    if (depth.ContainsKey(parent)) continue;
                    depth[parent] = next;
                    queue.Enqueue(parent);
                }
            }
            return depth;
        }

        /// <summary>How member b is related to member a. Null when either is not in the graph.</summary>
        public static Kinship? Between(FamilyTree.Graph graph, Guid a, Guid b)
        {
            string ka = FamilyTree.MemberKey(a);
            string kb = FamilyTree.MemberKey(b);
            if (!graph.Contains(ka) || !graph.Contains(kb)) return null;
            return Between(graph, ka, kb, AncestorDepths(graph, ka));
        }

        /// <summary>As above, with a's ancestor depths computed once for many b.</summary>
        public static Kinship Between(FamilyTree.Graph graph, string ka, string kb, Dictionary<string, int> aDepths)
        {
            var result = new Kinship
            {
                CoParents = ka != kb && graph.Children(ka).Intersect(graph.Children(kb)).Any(),
            };
            if (ka == kb)
            {
                result.Related = true;
                return result;
            }

            var bDepths = AncestorDepths(graph, kb);

            // The nearest shared ancestor: the smallest total distance, then
            // the smaller larger leg, then the key, so the answer is stable.
            int bestUp = -1, bestDown = -1;
            string? best = null;
            foreach (var (node, up) in aDepths)
            {
                if (!bDepths.TryGetValue(node, out int down)) continue;
                if (best == null
                    || up + down < bestUp + bestDown
                    || (up + down == bestUp + bestDown && Math.Max(up, down) < Math.Max(bestUp, bestDown))
                    || (up + down == bestUp + bestDown && Math.Max(up, down) == Math.Max(bestUp, bestDown) && string.CompareOrdinal(node, best) < 0))
                {
                    best = node;
                    bestUp = up;
                    bestDown = down;
                }
            }
            if (best == null) return result;

            result.Related = true;
            result.Up = bestUp;
            result.Down = bestDown;

            // Half: a collateral relation (neither is the other's ancestor)
            // through a single shared ancestor at that distance. Full siblings
            // share two parents; half-siblings one. The same holds a step
            // further up for cousins.
            if (bestUp > 0 && bestDown > 0)
            {
                int sharedAtBest = aDepths.Count(kv => kv.Value == bestUp && bDepths.TryGetValue(kv.Key, out int d) && d == bestDown);
                result.Half = sharedAtBest < 2;
            }
            return result;
        }
    }
}
