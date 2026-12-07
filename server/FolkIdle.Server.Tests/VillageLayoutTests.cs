using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    // Modul: THE VILLAGE MAP (2026-12-07). The player arranges buildings on an
    // invisible grid, so the positions are game state the server must refuse
    // to corrupt: no building off the map, no two footprints on one tile, no
    // half a map. And a player who never touched the editor must see the
    // default village, not an empty field.
    public class VillageLayoutTests
    {
        private static Dictionary<int, (int X, int Y)> Defaults() => new(VillageLayout.DefaultLayout());

        [Fact]
        public void DefaultLayout_IsValid_AndCoversEveryBuilding()
        {
            Assert.Null(VillageLayout.Validate(VillageLayout.DefaultLayout()));
            foreach (uint id in Enumerable.Range(1, 20).Select(i => (uint)i))
                Assert.Equal(VillageManagementEngine.IsValidBuildingId(id), VillageLayout.BuildingIds.Contains((int)id));
        }

        [Fact]
        public void Validate_RefusesOffTheMap()
        {
            var layout = Defaults();
            layout[VillageManagementEngine.TownHallBuildingId] = (VillageLayout.GridSize - 3, 0); // 4 wide
            Assert.Equal("out_of_bounds", VillageLayout.Validate(layout));
            layout[VillageManagementEngine.TownHallBuildingId] = (-1, 0);
            Assert.Equal("out_of_bounds", VillageLayout.Validate(layout));
        }

        [Fact]
        public void Validate_RefusesOverlap_ButAllowsTouching()
        {
            var layout = Defaults();
            var (hx, hy) = layout[VillageManagementEngine.TownHallBuildingId];
            // The Forge's 3x3 corner on the Town Hall's last tile.
            layout[VillageManagementEngine.ForgeBuildingId] = (hx - 2, hy - 2);
            Assert.Equal("overlap", VillageLayout.Validate(layout));
            // Edge to edge is fine: the Forge ends where the Town Hall starts.
            layout[VillageManagementEngine.ForgeBuildingId] = (hx - 3, hy);
            Assert.Null(VillageLayout.Validate(layout));
        }

        [Fact]
        public void Validate_RefusesIncompleteAndUnknown()
        {
            var layout = Defaults();
            layout.Remove(VillageManagementEngine.ShrineBuildingId);
            Assert.Equal("incomplete", VillageLayout.Validate(layout));
            layout = Defaults();
            layout[4] = (0, 0); // the retired Academy
            Assert.Equal("unknown_building", VillageLayout.Validate(layout));
        }
    }

    [Collection("Postgres collection")]
    public class VillageLayoutStoreTests
    {
        private readonly PostgresTestFixture _fixture;
        public VillageLayoutStoreTests(PostgresTestFixture fixture) => _fixture = fixture;

        private async Task SeedPlayerAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
            await db.SaveChangesAsync();
        }

        [Fact]
        public async Task NoRows_LoadsTheDefaultVillage()
        {
            const long player = 953_200_001;
            await SeedPlayerAsync(player);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var layout = await VillageLayout.LoadAsync(db, player);
            Assert.Equal(VillageLayout.DefaultLayout().OrderBy(p => p.Key), layout.OrderBy(p => p.Key));
        }

        [Fact]
        public async Task Save_StoresTheWholeMap_AndRefusalChangesNothing()
        {
            const long player = 953_200_002;
            await SeedPlayerAsync(player);
            var moved = new Dictionary<int, (int X, int Y)>(VillageLayout.DefaultLayout())
            {
                [VillageManagementEngine.ShrineBuildingId] = (0, 0),
            };
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Null(await VillageLayout.SaveAsync(db, player, moved));

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.Equal(VillageLayout.BuildingIds.Length, await db.VillageLayout.CountAsync(p => p.PlayerId == player));
                Assert.Equal((0, 0), (await VillageLayout.LoadAsync(db, player))[VillageManagementEngine.ShrineBuildingId]);

                var bad = new Dictionary<int, (int X, int Y)>(moved)
                {
                    [VillageManagementEngine.ForgeBuildingId] = (0, 0), // on the Shrine
                };
                Assert.Equal("overlap", await VillageLayout.SaveAsync(db, player, bad));
            }

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Equal(moved.OrderBy(p => p.Key), (await VillageLayout.LoadAsync(db, player)).OrderBy(p => p.Key));
        }

        [Fact]
        public async Task ConcurrentSaves_LeaveOneWholeLegalMap()
        {
            const long player = 953_200_003;
            await SeedPlayerAsync(player);
            // Two arrangements, each legal alone, that overlap if mixed row by row.
            var a = new Dictionary<int, (int X, int Y)>(VillageLayout.DefaultLayout())
            {
                [VillageManagementEngine.ShrineBuildingId] = (0, 0),
                [VillageManagementEngine.MineBuildingId] = (20, 20),
            };
            var b = new Dictionary<int, (int X, int Y)>(VillageLayout.DefaultLayout())
            {
                [VillageManagementEngine.MineBuildingId] = (0, 0),
                [VillageManagementEngine.ShrineBuildingId] = (20, 20),
            };
            var saves = Enumerable.Range(0, 6).Select(async i =>
            {
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                return await VillageLayout.SaveAsync(db, player, i % 2 == 0 ? a : b);
            });
            Assert.All(await Task.WhenAll(saves), Assert.Null);

            await using var check = await _fixture.DbContextFactory.CreateDbContextAsync();
            var rows = await check.VillageLayout.AsNoTracking().Where(p => p.PlayerId == player).ToListAsync();
            var stored = rows.ToDictionary(r => r.BuildingId, r => (r.X, r.Y));
            Assert.Null(VillageLayout.Validate(stored));
        }
    }
}
