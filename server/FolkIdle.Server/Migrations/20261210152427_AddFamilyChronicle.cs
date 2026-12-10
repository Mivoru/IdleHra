using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace FolkIdle.Server.Migrations
{
    /// <inheritdoc />
    public partial class AddFamilyChronicle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "family_chronicle_events",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    PlayerId = table.Column<long>(type: "bigint", nullable: false),
                    Kind = table.Column<short>(type: "smallint", nullable: false),
                    DedupKey = table.Column<string>(type: "character varying(96)", maxLength: 96, nullable: false),
                    CharacterId = table.Column<Guid>(type: "uuid", nullable: true),
                    Life = table.Column<int>(type: "integer", nullable: true),
                    OccurredAtEpoch = table.Column<long>(type: "bigint", nullable: false),
                    RecordedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    IsBackfill = table.Column<bool>(type: "boolean", nullable: false),
                    Origin = table.Column<short>(type: "smallint", nullable: true),
                    Name = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    IsFemale = table.Column<bool>(type: "boolean", nullable: true),
                    GeneticVector = table.Column<long>(type: "bigint", nullable: true),
                    GenerationIndex = table.Column<int>(type: "integer", nullable: true),
                    ParentPaternalId = table.Column<Guid>(type: "uuid", nullable: true),
                    ParentMaternalId = table.Column<Guid>(type: "uuid", nullable: true),
                    AptitudeStrength = table.Column<int>(type: "integer", nullable: true),
                    AptitudeSkill = table.Column<int>(type: "integer", nullable: true),
                    AptitudeEndurance = table.Column<int>(type: "integer", nullable: true),
                    AptitudeFortune = table.Column<int>(type: "integer", nullable: true),
                    TraitMask = table.Column<long>(type: "bigint", nullable: true),
                    IsEpicMutation = table.Column<bool>(type: "boolean", nullable: true),
                    IsInbred = table.Column<bool>(type: "boolean", nullable: true),
                    NewcomerRaceId = table.Column<int>(type: "integer", nullable: true),
                    NewcomerIsFemale = table.Column<bool>(type: "boolean", nullable: true),
                    Value = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_family_chronicle_events", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_family_chronicle_events_PlayerId_DedupKey",
                table: "family_chronicle_events",
                columns: new[] { "PlayerId", "DedupKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_family_chronicle_events_PlayerId_Kind",
                table: "family_chronicle_events",
                columns: new[] { "PlayerId", "Kind" });

            // Modul: F1 BACKFILL, after the unique index it conflicts on. One
            // Birth row, marked IsBackfill, for every character alive when
            // the chronicle begins. Nobody culled earlier can be recovered,
            // and the backfill does not pretend to. See FamilyChronicle.BackfillSql.
            migrationBuilder.Sql(FolkIdle.Server.Engine.FamilyChronicle.BackfillSql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "family_chronicle_events");
        }
    }
}
