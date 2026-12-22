using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace FolkIdle.Server.Models
{
    /// <summary>
    /// The Masterwork keystone's open choice on one crafted piece: which of the
    /// offered affixes to keep. One row per piece, deleted when the player
    /// picks. See MasterworkEngine.
    /// </summary>
    /// <remarks>
    /// Modul: ITS OWN TABLE, NOT A COLUMN ON EquipmentInstances. That table is
    /// the largest in the game and is copied column by column into the market
    /// and the bank; an offer belongs to neither. The foreign key cascades, so
    /// a piece that is sold, fused, salvaged or listed takes its offer along.
    /// </remarks>
    [Table("masterwork_offers")]
    public class MasterworkOffer
    {
        [Key, DatabaseGenerated(DatabaseGeneratedOption.None)]
        public long EquipmentInstanceId { get; set; }

        public long PlayerId { get; set; }

        /// <summary>
        /// The offered affixes as a JSON object of payload key to magnitude, in
        /// order. The first is the one the piece already carries.
        /// </summary>
        [MaxLength(512)]
        public string OptionsJson { get; set; } = "{}";

        public EquipmentInstance? Piece { get; set; }
    }
}
