using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace FolkIdle.Server.Models
{
    // Modul: THE FAMILY CHRONICLE (F1, family design spec 5.5). An append-only
    // log of what happened to the family. The Hall cull deletes a character
    // AND its lineage row (HallOfAncestorsEngine.CullToCapAsync), so before
    // this table the family forgot everyone it let go. A chronicle row is
    // never updated and never deleted by gameplay: a new fact is a new row.
    //
    // Only account erasure removes rows (AccountErasurePlan, by PlayerId).
    // "The family never forgets" is a gameplay rule, not a retention rule.
    //
    // No foreign key to characters, on purpose: the chronicle has to outlive
    // the character it describes.
    //
    // One table rather than a memorial table plus a deed table: a memorial is
    // the character's Birth row plus whatever later rows name it, and an
    // identity never changes after birth (no code writes the name, sex,
    // genome, aptitudes or traits of an existing character), so the birth
    // snapshot is complete and nothing has to be rewritten.
    [Table("family_chronicle_events")]
    public class FamilyChronicleEvent
    {
        [Key]
        public long Id { get; set; }

        public long PlayerId { get; set; }

        /// <summary>Engine.ChronicleEventKind.</summary>
        public short Kind { get; set; }

        /// <summary>
        /// What makes the event happen once: "birth:{characterId}",
        /// "retired:{characterId}", "handover:{rebirthCountAfter}". Unique per
        /// player (index in FolkIdleDbContext), so a replay, a second tab or a
        /// re-run backfill cannot write the same fact twice.
        /// </summary>
        [MaxLength(96)]
        public string DedupKey { get; set; } = string.Empty;

        /// <summary>The character the event is about, if any. Never a foreign key.</summary>
        public Guid? CharacterId { get; set; }

        /// <summary>
        /// The life it happened in: RebirthCount + 1 at the time. Null when
        /// unknown, which is every backfilled row.
        /// </summary>
        public int? Life { get; set; }

        /// <summary>When it happened, in Unix seconds. 0 when unknown.</summary>
        public long OccurredAtEpoch { get; set; }

        /// <summary>When this row was written. For a backfilled row, the day the chronicle began.</summary>
        public DateTime RecordedAtUtc { get; set; }

        /// <summary>
        /// True for rows written from what still existed when the chronicle
        /// began, not at the moment the event happened. Such a row says less
        /// than it would have: no life, and no history of anyone already culled.
        /// </summary>
        public bool IsBackfill { get; set; }

        // ---- Birth: the identity as it was at birth. Null on other kinds. ----

        /// <summary>Engine.ChronicleBirthOrigin. 0 = unknown (backfill).</summary>
        public short? Origin { get; set; }

        [MaxLength(64)]
        public string? Name { get; set; }

        public bool? IsFemale { get; set; }

        /// <summary>The genome; the race is its first locus (GeneticVector.LocusRace).</summary>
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

        /// <summary>
        /// A parent from the Inn has no character row and its newcomer row is
        /// deleted at the next rebirth, so the child's birth keeps what is
        /// known about it here. Its aptitudes and traits already live on in
        /// the child.
        /// </summary>
        public int? NewcomerRaceId { get; set; }

        public bool? NewcomerIsFemale { get; set; }

        // ---- Handover: the level the life ended at. Retired: unused. ----

        public int? Value { get; set; }
    }
}
