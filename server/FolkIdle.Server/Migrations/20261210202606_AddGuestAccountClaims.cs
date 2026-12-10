using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FolkIdle.Server.Migrations
{
    /// <inheritdoc />
    public partial class AddGuestAccountClaims : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "guest_account_claims",
                columns: table => new
                {
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    PlayerId = table.Column<long>(type: "bigint", nullable: false),
                    EmailNormalized = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    Username = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    PasswordHash = table.Column<string>(type: "text", nullable: false),
                    TokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CreatedEpoch = table.Column<long>(type: "bigint", nullable: false),
                    ExpiresAtEpoch = table.Column<long>(type: "bigint", nullable: false),
                    MailsSentInWindow = table.Column<int>(type: "integer", nullable: false),
                    WindowStartedEpoch = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_guest_account_claims", x => x.AccountId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_guest_account_claims_TokenHash",
                table: "guest_account_claims",
                column: "TokenHash",
                unique: true,
                filter: "\"TokenHash\" <> ''");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "guest_account_claims");
        }
    }
}
