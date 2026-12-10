using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FolkIdle.Server.Migrations
{
    /// <inheritdoc />
    public partial class AddChronicleNewcomerSnapshot : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NewcomerAptitudeEndurance",
                table: "family_chronicle_events",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "NewcomerAptitudeFortune",
                table: "family_chronicle_events",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "NewcomerAptitudeSkill",
                table: "family_chronicle_events",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "NewcomerAptitudeStrength",
                table: "family_chronicle_events",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "NewcomerArrivedAtEpoch",
                table: "family_chronicle_events",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "NewcomerId",
                table: "family_chronicle_events",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "NewcomerTraitMask",
                table: "family_chronicle_events",
                type: "bigint",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NewcomerAptitudeEndurance",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerAptitudeFortune",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerAptitudeSkill",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerAptitudeStrength",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerArrivedAtEpoch",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerId",
                table: "family_chronicle_events");

            migrationBuilder.DropColumn(
                name: "NewcomerTraitMask",
                table: "family_chronicle_events");
        }
    }
}
