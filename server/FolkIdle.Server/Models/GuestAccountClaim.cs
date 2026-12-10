using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace FolkIdle.Server.Models
{
    /// <summary>
    /// One pending "attach an email and a password to my guest game" request
    /// (N4, docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md, 4.2).
    /// </summary>
    /// <remarks>
    /// Modul: ONE ROW PER ACCOUNT. A new start overwrites the row, which is
    /// what makes an older mailed link stop working. A completed claim DELETES
    /// the row in the transaction that binds the address, so a spent link has
    /// nothing left to replay. The raw token exists only in the mail; this row
    /// holds its SHA-256, as password_reset_tokens does. A start to an address
    /// that already has an account keeps a row too, with an EMPTY TokenHash:
    /// that mail carries no link, but it must count against the per-account
    /// send cap all the same.
    /// </remarks>
    [Table("guest_account_claims")]
    public class GuestAccountClaim
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.None)]
        public Guid AccountId { get; set; }

        /// <summary>For the erasure plan (F6): deleted with the player.</summary>
        public long PlayerId { get; set; }

        [Required]
        [MaxLength(254)]
        public string EmailNormalized { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Username { get; set; } = string.Empty;

        /// <summary>Hashed at start, so the plain password never waits in the database.</summary>
        [Required]
        public string PasswordHash { get; set; } = string.Empty;

        /// <summary>Base64 SHA-256 of the mailed token; empty when the mail carried no link.</summary>
        [MaxLength(64)]
        public string TokenHash { get; set; } = string.Empty;

        public long CreatedEpoch { get; set; }

        public long ExpiresAtEpoch { get; set; }

        public int MailsSentInWindow { get; set; }

        public long WindowStartedEpoch { get; set; }
    }
}
