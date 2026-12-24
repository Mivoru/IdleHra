// Modul: THE FORGE AS ONE ROW PER ITEM (task 100), and the ledger that keeps a
// quick second Fuse from naming a piece the first one already ate.
//
// The Fusion panel used to open with a chip per (item, rarity) pair - about 75
// of them, 1,750 px at 390 px - and a chip only filled three native selects
// further down. A row per BASE item says the one thing a player is deciding
// ("3 Mythic -> 1 Relic, up to 12k gold") and carries its own Fuse. Pure, so
// the grouping, the choice of target and the ledger are tested without a DOM.

/** ForgeSplicingEngine.FusionFee: BaseGoldCost * 2.5^currentTier, rounded up (was 200 * 1.35^tier until 2026-10-07). */
export const FORGE_BASE_FEE = 10000;
export const FORGE_FEE_GROWTH = 2.5;

/**
 * The fee before discounts. Luck and the Diamond Star event take up to 25 %
 * off server-side, so this is a ceiling and the UI says "up to".
 */
export function fusionFeeCeiling(currentTier: number): number {
  const fee = Math.ceil(FORGE_BASE_FEE * Math.pow(FORGE_FEE_GROWTH, currentTier));
  return currentTier >= DEMONIC_TIER ? fee * TOP_TIER_FEE_MULTIPLIER : fee;
}

/**
 * The first Forge level that can fuse. A fusion makes at least rarity 2 and the
 * Forge's level has to reach it (ClientCommandValidator.ValidateForgeSplicingRequest).
 */
export const FIRST_FUSING_FORGE_LEVEL = 2;

/** A Forge that is built and still cannot fuse anything. */
export function forgeTooSmallToFuse(level: number): boolean {
  return level > 0 && level < FIRST_FUSING_FORGE_LEVEL;
}

/** RarityTier.Demonic. */
export const DEMONIC_TIER = 12;
/** ForgeSplicingEngine.TopTierFeeMultiplier - fusions out of Demonic and Godly cost double (2026-11-21). */
export const TOP_TIER_FEE_MULTIPLIER = 2;

/**
 * ForgeSplicingEngine.PiecesFor: identical pieces one fusion consumes, the
 * survivor included - 3, then 4 out of Demonic and 5 out of Godly. A fusion
 * that takes more than three goes through the stack command, which picks the
 * pieces server-side; the three-id command cannot name them.
 */
export function piecesFor(fromTier: number): number {
  if (fromTier === DEMONIC_TIER) return 4;
  if (fromTier > DEMONIC_TIER) return 5;
  return 3;
}

/**
 * What one piece of `tier` is worth in Normal pieces: 3^(t-1) up to Demonic,
 * then x4 and x5 (piecesFor). Fusing greedily is carrying in this mixed radix,
 * so a stack of spares reaches rarity T exactly when the sum of
 * min(unitsOf(t), unitsOf(T)) reaches unitsOf(T)
 * (docs/design/ENDGAME_FUSION_SIMULATION_2026-12-15.md).
 */
export function unitsOf(tier: number): number {
  let units = 1;
  for (let t = 1; t < tier; t++) units *= piecesFor(t);
  return units;
}

export interface RarityProgress {
  /** The rarity the spares are working toward. */
  target: number;
  /** What the spares below `target` are worth, in Normal pieces. */
  units: number;
  /** What one piece of `target` costs, in Normal pieces. */
  needed: number;
  /** units / needed, 0..1 (1 when the spares already make one). */
  fraction: number;
  /** Spare pieces already at or above `target`. */
  ready: number;
}

/**
 * Modul: HOW FAR THE SPARES ARE FROM THE NEXT RARITY (Variant A, 2026-12-15).
 *
 * The row only offered the one fusion it could do now; a worn line with no
 * three-of-a-kind said nothing about how far it was from the next step. The
 * chase to a high rarity is weeks of copies (Demonic about two months for the
 * fastest build), so "62% of the way to a Relic" is the one number the
 * player is waiting on.
 *
 * The target is the first rarity above both the worn piece and the best
 * spare that the spares CANNOT yet make - a stack that already makes an
 * Uncommon is told how far it is from a Rare, because the Fuse button
 * already says the Uncommon is there. It never passes `maxTier` (the
 * Forge's ceiling); at the ceiling `fraction` is 1. Null means there is
 * nothing to measure (no spares, or a worn piece already at the top).
 * Read-only: nothing here changes what a fusion does or costs.
 */
export function rarityProgress(
  counts: readonly FusionTierCount[],
  wornTier: number,
  maxTier: number,
): RarityProgress | null {
  if (counts.length === 0) return null;
  const best = Math.max(wornTier, ...counts.map((c) => c.tier));
  let target = Math.min(best + 1, maxTier);
  if (target <= wornTier) return null;
  const worth = (t: number) => {
    let units = 0;
    let ready = 0;
    for (const c of counts) {
      if (c.tier >= t) ready += c.count;
      else units += c.count * unitsOf(c.tier);
    }
    return { units, ready };
  };
  let { units, ready } = worth(target);
  // Already reachable: aim one higher (units below the target only grow as
  // it rises, so the first rarity out of reach is found by stepping up).
  while (ready === 0 && units >= unitsOf(target) && target < maxTier) {
    target++;
    ({ units, ready } = worth(target));
  }
  const needed = unitsOf(target);
  const fraction = ready > 0 ? 1 : Math.min(1, units / needed);
  return { target, units, needed, fraction, ready };
}

/**
 * Modul: THE DISTANCE AS A NUMBER OF COPIES (signposts review, 2026-12-16).
 *
 * "33% of the way to Rare" says how far, not what to do. A player collects
 * copies, so the row also says how many more copies of the rarity they
 * already hold in bulk would close the gap: the LOWEST rarity among the
 * spares, because that is what a new drop of this item most often is.
 * Exact under greedy fusion - each copy of rarity L is worth unitsOf(L)
 * Normal pieces, the same sum rarityProgress measures - and rounded up, so
 * "2 more" never leaves the player one short. A higher-rarity copy counts
 * for more, which the row's tooltip says. Null when the spares already make
 * the target (fraction 1) or there is nothing below it.
 */
export function copiesShort(progress: RarityProgress | null, counts: readonly FusionTierCount[]): { tier: number; copies: number } | null {
  if (!progress || progress.fraction >= 1 || progress.ready > 0) return null;
  const below = counts.filter((c) => c.tier < progress.target && c.count > 0);
  if (below.length === 0) return null;
  const tier = Math.min(...below.map((c) => c.tier));
  const missing = progress.needed - progress.units;
  if (missing <= 0) return null;
  return { tier, copies: Math.ceil(missing / unitsOf(tier)) };
}

/**
 * The progress as the row prints it. Floored, so a stack one piece short never
 * reads "100%"; under one percent reads "<1%" rather than a discouraging 0.
 */
export function formatProgressPct(fraction: number): string {
  if (fraction >= 1) return '100%';
  if (fraction > 0 && fraction < 0.01) return '<1%';
  return `${Math.floor(fraction * 100)}%`;
}

export interface FusionPiece {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  IsAffixLocked: boolean;
  Affixes?: Record<string, number> | null;
}

export interface FusionTierCount {
  tier: number;
  count: number;
}

export interface FusionRow {
  baseItemId: string;
  /** A piece of this item is worn by the active character. */
  worn: boolean;
  /** The worn piece's rarity, 0 when nothing of this item is worn. */
  wornTier: number;
  /** Fusable pieces (loose, unlocked) per rarity, highest rarity first. */
  counts: FusionTierCount[];
  /**
   * The single fusion the row offers: the HIGHEST rarity with three fusable
   * pieces, below the top of the ladder. Null when no rarity has three.
   */
  next: { tier: number; target: number; sacrifices: [number, number]; pieces: number } | null;
  /**
   * The lowest rarity with three fusable pieces - where "the whole stack"
   * starts - and one piece of it, which is all the stack command needs.
   */
  stack: { tier: number; sampleId: number } | null;
  /** Every fusable piece of this item. */
  total: number;
  /** How far the spares are from the next rarity; null when there is nothing to measure. */
  progress: RarityProgress | null;
}

function affixCount(piece: FusionPiece): number {
  return piece.Affixes ? Object.keys(piece.Affixes).length : 0;
}

/**
 * Group what the player owns into one row per base item.
 *
 * `worn` is the active character's equipped instance ids: those pieces are
 * never offered as a target or a sacrifice (ForgeSplicingEngine refuses an
 * equipped piece), and they put their item's line FIRST, because the fusion a
 * player wants most is the one for the gear they are fighting in. `hidden` is
 * the ledger's - pieces a fusion still in flight has already claimed.
 *
 * Rows with no fusion are dropped, except a worn line, which stays so the
 * player can see how far it is from the next step.
 */
export function buildFusionRows(
  owned: readonly FusionPiece[],
  worn: ReadonlySet<number>,
  hidden: ReadonlySet<number>,
  maxTier: number,
): FusionRow[] {
  const byBase = new Map<string, { pieces: FusionPiece[]; wornTier: number }>();
  for (const piece of owned) {
    if (hidden.has(piece.Id)) continue;
    let group = byBase.get(piece.BaseItemId);
    if (!group) {
      group = { pieces: [], wornTier: 0 };
      byBase.set(piece.BaseItemId, group);
    }
    if (worn.has(piece.Id)) {
      group.wornTier = Math.max(group.wornTier, piece.QualityTier);
      continue;
    }
    if (piece.IsAffixLocked) continue;
    group.pieces.push(piece);
  }

  const rows: FusionRow[] = [];
  for (const [baseItemId, group] of byBase) {
    const byTier = new Map<number, FusionPiece[]>();
    for (const piece of group.pieces) {
      const list = byTier.get(piece.QualityTier) ?? [];
      list.push(piece);
      byTier.set(piece.QualityTier, list);
    }

    const counts = [...byTier.entries()]
      .map(([tier, list]) => ({ tier, count: list.length }))
      .sort((a, b) => b.tier - a.tier);

    const fusable = counts.filter((c) => c.count >= piecesFor(c.tier) && c.tier < maxTier);
    let next: FusionRow['next'] = null;
    if (fusable.length > 0) {
      const tier = fusable[0].tier;
      // Modul: THE TARGET IS THE PIECE WITH THE MOST AFFIXES. The target
      // survives the fusion with its roll intact plus one new affix; the two
      // sacrifices are destroyed. Keeping the best-rolled piece is the choice
      // a player would make by hand in the selects, so the one-tap path makes
      // it too. Ties go to the lowest id, so the pick is stable between
      // renders.
      const pieces = [...(byTier.get(tier) ?? [])].sort((a, b) => affixCount(b) - affixCount(a) || a.Id - b.Id);
      next = { tier, target: pieces[0].Id, sacrifices: [pieces[1].Id, pieces[2].Id], pieces: piecesFor(tier) };
    }

    const lowest = fusable.length > 0 ? fusable[fusable.length - 1] : null;
    const stack = lowest ? { tier: lowest.tier, sampleId: Math.min(...(byTier.get(lowest.tier) ?? []).map((p) => p.Id)) } : null;

    if (!next && group.wornTier === 0) continue;
    rows.push({
      baseItemId,
      worn: group.wornTier > 0,
      wornTier: group.wornTier,
      counts,
      next,
      stack,
      total: group.pieces.length,
      progress: rarityProgress(counts, group.wornTier, maxTier),
    });
  }

  return rows.sort(
    (a, b) =>
      Number(b.worn) - Number(a.worn) ||
      (b.next?.tier ?? 0) - (a.next?.tier ?? 0) ||
      a.baseItemId.localeCompare(b.baseItemId),
  );
}

// ---------------------------------------------------------------------------
// Reroll before the fusion
// ---------------------------------------------------------------------------

export interface RerollHint {
  itemId: number;
  baseItemId: string;
  /** One reroll now, and one after the fusion - both the server's own quote. */
  now: number;
  after: number;
}

/**
 * Whether to say "reroll this piece before you fuse it". Rerolls cost more at
 * higher item rarity and a fusion keeps the surviving piece's affixes, so a
 * player who still wants other affixes pays less by changing them first. Null
 * when the server quotes no dearer price, or the piece has nothing to reroll.
 */
export function rerollHint(
  piece:
    | (FusionPiece & { RerollGoldCost?: number; RerollGoldCostAfterFusion?: number })
    | null
    | undefined,
): RerollHint | null {
  if (!piece || affixCount(piece) === 0) return null;
  const now = piece.RerollGoldCost ?? 0;
  const after = piece.RerollGoldCostAfterFusion ?? 0;
  return now > 0 && after > now ? { itemId: piece.Id, baseItemId: piece.BaseItemId, now, after } : null;
}

// ---------------------------------------------------------------------------
// The in-flight ledger
// ---------------------------------------------------------------------------

/**
 * One fusion the server has been sent and whose result the Forge's list does
 * not show yet.
 */
export interface PendingFusion {
  target: number;
  sacrifices: readonly number[];
  /** Date.now() past which the entry is dropped whatever the list says. */
  expiresAt: number;
}

/**
 * How long a sent fusion hides its pieces if the list never confirms it. A
 * refused fusion leaves its sacrifices in place, so they come back after this;
 * a successful one is settled much sooner, by the refetch.
 */
export const PENDING_FUSION_TTL_MS = 8000;

/**
 * Modul: WHY THIS EXISTS - "when I fuse quickly the forge breaks for a second".
 *
 * A fusion is a WebSocket command; the list the next one is picked from is a
 * REST fetch that only refreshes after the server answers and commits. So a
 * quick second Fuse picked from the OLD list - which still held the two pieces
 * the first fusion destroyed - and sent their ids again. The server answered
 * TargetNotFound and then tore the session down (fixed server-side too:
 * ForgeTickCoordinator). Hiding the claimed pieces until the list confirms
 * they are gone means the second tap picks three pieces that still exist.
 */
export function hiddenByPending(pending: readonly PendingFusion[], now: number): Set<number> {
  const hidden = new Set<number>();
  for (const entry of pending) {
    if (entry.expiresAt <= now) continue;
    hidden.add(entry.target);
    for (const id of entry.sacrifices) hidden.add(id);
  }
  return hidden;
}

/**
 * Drop entries the list has caught up with - none of their sacrifices is in
 * it any more, so the fusion committed and the target's new rarity is what the
 * list shows - and entries past their expiry.
 */
export function settlePending(
  pending: readonly PendingFusion[],
  ownedIds: ReadonlySet<number>,
  now: number,
): PendingFusion[] {
  return pending.filter((entry) => entry.expiresAt > now && entry.sacrifices.some((id) => ownedIds.has(id)));
}
