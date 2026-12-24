using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Network
{
    // Task 54: the cosmetics endpoints. REST, not the wire - nothing here is
    // on StateUpdatePacket, and every POST runs under the router's per-account
    // stripe lock. A refusal answers 200 with its Result so the screen can say
    // why (the "silent rollback" rule), never a bare 4xx for a state race.
    public partial class NetworkBroadcastSystem
    {
        /// <summary>Routes /api/v1/cosmetics*; true when it answered.</summary>
        private async Task<bool> TryHandleCosmeticsAsync(HttpListenerContext context, string requestPath)
        {
            string method = context.Request.HttpMethod;

            // Task 55: the boss challenges, and which are done.
            if (requestPath == "/api/v1/boss-challenges" && method == "GET")
            {
                await HandleBossChallenges(context);
                return true;
            }

            // Task 87: the Boss Ascension ladder per boss - read-only. STARTING a
            // step is the StartBossAscension command, because the fight lives on
            // the tick thread's payload; a REST handler cannot arm it.
            if (requestPath == "/api/v1/boss-ascension" && method == "GET")
            {
                await HandleBossAscension(context);
                return true;
            }

            // Seasonal event pets: what exists, what this account owns and who
            // each one follows. Placing one is a POST under the stripe lock; a
            // pet changes no payload balance, only a character's totals, which
            // travel back the way an equip's do.
            // The seasonal boss's tiers: who each one is, what its first clear
            // pays and whether it is cleared. FIGHTING one is StartSeasonalBoss.
            if (requestPath == "/api/v1/seasonal-boss" && method == "GET")
            {
                await HandleSeasonalBoss(context);
                return true;
            }

            if (requestPath == "/api/v1/pets" && method == "GET")
            {
                await HandlePets(context);
                return true;
            }
            if (requestPath == "/api/v1/pets/assign" && method == "POST")
            {
                await HandlePetAssign(context);
                return true;
            }
            if (requestPath == "/api/v1/pets/seen" && method == "POST")
            {
                await HandlePetSeen(context);
                return true;
            }

            // The seasonal event: dates, phase and shop. Answers signed out too,
            // because the login screen wears the event's theme; the Owned flags
            // need a session. BUYING is the BuyEventShopItem command - the
            // balance lives on the tick's payload.
            if (requestPath == "/api/v1/event" && method == "GET")
            {
                await HandleSeasonalEvent(context);
                return true;
            }
            // The event's present (Yule's Christmas Eve gift): opened once, by hand.
            if (requestPath == "/api/v1/event/gift" && method == "POST")
            {
                await HandleSeasonalGift(context);
                return true;
            }

            if (requestPath == "/api/v1/great-works" && method == "GET")
            {
                await HandleGreatWorks(context);
                return true;
            }

            if (requestPath.StartsWith("/api/v1/market/cosmetics", StringComparison.Ordinal))
            {
                if (requestPath == "/api/v1/market/cosmetics" && method == "GET") { await HandleCosmeticListings(context); return true; }
                if (method == "POST" && (requestPath == "/api/v1/market/cosmetics/list"
                    || requestPath == "/api/v1/market/cosmetics/buy"
                    || requestPath == "/api/v1/market/cosmetics/cancel"))
                {
                    await HandleCosmeticMarketAction(context, requestPath);
                    return true;
                }
                return false;
            }

            // Public content: what each race does, built from the constants
            // the simulation reads (RaceBonusRegistry). The Wiki and the race
            // mastery panel show it.
            if (requestPath == "/api/v1/races" && method == "GET") { await HandleRaceDescriptions(context); return true; }

            // Public content: which monster drops each armour set's pieces
            // (SetSourceCatalog, read from EquipmentDropTable). The Character
            // screen's set line names where a missing piece is found.
            if (requestPath == "/api/v1/sets/sources" && method == "GET") { await HandleSetSources(context); return true; }

            // Public content: which monsters drop each piece of equipment, for
            // the Wiki's item database (the same catalogue, before it is
            // grouped into sets).
            if (requestPath == "/api/v1/items/sources" && method == "GET")
            {
                await WriteJsonAsync(context, FolkIdle.Server.Engine.SetSourceCatalog.MonstersByBaseId);
                context.Response.Close();
                return true;
            }

            if (!requestPath.StartsWith("/api/v1/cosmetics", StringComparison.Ordinal)) return false;

            if (requestPath == "/api/v1/cosmetics/catalogue" && method == "GET") { await HandleCosmeticsCatalogue(context); return true; }
            if (requestPath == "/api/v1/cosmetics" && method == "GET") { await HandleCosmeticsView(context); return true; }
            if (requestPath == "/api/v1/cosmetics/open" && method == "POST") { await HandleCosmeticsOpen(context); return true; }
            if (requestPath == "/api/v1/cosmetics/unravel" && method == "POST") { await HandleCosmeticsThreads(context, null); return true; }
            if (requestPath == "/api/v1/cosmetics/buy" && method == "POST") { await HandleCosmeticsThreads(context, "buy"); return true; }
            if (requestPath == "/api/v1/cosmetics/equip" && method == "POST") { await HandleCosmeticsEquip(context); return true; }
            if (requestPath == "/api/v1/cosmetics/worn" && method == "GET") { await HandleCosmeticsWorn(context); return true; }
            return false;
        }

        private static async Task WriteJsonAsync(HttpListenerContext context, object value)
        {
            context.Response.StatusCode = 200;
            context.Response.ContentType = "application/json";
            await JsonSerializer.SerializeAsync(context.Response.OutputStream, value);
        }

        private static async Task HandleSetSources(HttpListenerContext context)
        {
            try
            {
                await WriteJsonAsync(context, FolkIdle.Server.Engine.SetSourceCatalog.All);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Set sources error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private static async Task HandleRaceDescriptions(HttpListenerContext context)
        {
            try
            {
                await WriteJsonAsync(context, FolkIdle.Server.Engine.RaceBonusRegistry.Describe());
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Race descriptions error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleCosmeticsCatalogue(HttpListenerContext context)
        {
            try
            {
                // Public content, like /gamedata: no player state in it.
                await WriteJsonAsync(context, new
                {
                    RarityNames = CosmeticRegistry.RarityNames,
                    Items = CosmeticRegistry.All.Select(d => new { d.Id, Kind = (byte)d.Kind, d.Rarity, d.Name, d.Art, d.Bound }),
                    ChestChancePerKill = Enumerable.Range(0, CosmeticRegistry.MaxRarity + 1)
                        .Select(r => r == 0 ? 0.0 : CosmeticRegistry.ChestChancePerKill(r)),
                    CosmeticRegistry.LevelsPerChest,
                    // The odds a chest is opened against, so the Wardrobe
                    // shows the server's table rather than a copy of it.
                    CosmeticRegistry.ChestContentPermille,
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics catalogue error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleCosmeticsView(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, await CosmeticEngine.ViewAsync(db, playerId));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics view error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>{ "Rarity": 1-4 } - opens one chest of that rarity.</summary>
        // POST /api/v1/cosmetics/unravel - every spare copy into threads.
        // POST /api/v1/cosmetics/buy { Id } - one piece for threads.
        // Both answer the Wardrobe view, with Result naming the outcome.
        private async Task HandleCosmeticsThreads(HttpListenerContext context, string? action)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                string? id = null;
                if (action == "buy")
                {
                    try
                    {
                        string body = await ReadBodyAsync(context);
                        using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                        id = parsed.RootElement.TryGetProperty("Id", out var e) && e.ValueKind == JsonValueKind.String ? e.GetString() : null;
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return; }
                    if (string.IsNullOrEmpty(id)) { context.Response.StatusCode = 400; return; }
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                string result;
                if (action == "buy")
                {
                    result = (await WardrobeThreads.BuyAsync(db, playerId, id!, GameClock.UtcNow)).ToString();
                }
                else
                {
                    var (outcome, pieces, threads) = await WardrobeThreads.UnravelAsync(db, playerId);
                    result = outcome == WardrobeThreads.UnravelOutcome.Ok ? $"Unravelled:{pieces}:{threads}" : outcome.ToString();
                }
                db.ChangeTracker.Clear();
                await WriteJsonAsync(context, await CosmeticEngine.ViewAsync(db, playerId, result));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics threads error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleCosmeticsOpen(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                int rarity;
                try
                {
                    using var parsed = JsonDocument.Parse(await ReadBodyAsync(context));
                    if (!parsed.RootElement.TryGetProperty("Rarity", out var el) || !el.TryGetInt32(out rarity))
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                }
                catch (JsonException)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var (result, opened) = await CosmeticEngine.OpenAsync(db, playerId, rarity, Random.Shared, GameClock.UtcNow);
                if (result == CosmeticResult.Ok) FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.WardrobeChestOpened);
                await WriteJsonAsync(context, await CosmeticEngine.ViewAsync(db, playerId, result.ToString(), opened));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics open error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>{ "Kind": 1 avatar | 2 frame, "Id": definition id or null for the default }.</summary>
        private async Task HandleCosmeticsEquip(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                int kind;
                string? id;
                try
                {
                    using var parsed = JsonDocument.Parse(await ReadBodyAsync(context));
                    var root = parsed.RootElement;
                    if (!root.TryGetProperty("Kind", out var kindEl) || !kindEl.TryGetInt32(out kind)
                        || !root.TryGetProperty("Id", out var idEl))
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                    if (idEl.ValueKind == JsonValueKind.Null) id = null;
                    else if (idEl.ValueKind == JsonValueKind.String) id = idEl.GetString();
                    else { context.Response.StatusCode = 400; return; }
                }
                catch (JsonException)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var result = await CosmeticEngine.EquipAsync(db, playerId, (CosmeticKind)kind, id);
                await WriteJsonAsync(context, await CosmeticEngine.ViewAsync(db, playerId, result.ToString()));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics equip error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>
        /// ?ids=1,2,3 - what each of those players wears, for chat. Capped so a
        /// crafted query cannot ask for the whole table.
        /// </summary>
        private async Task HandleCosmeticsWorn(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                var query = System.Web.HttpUtility.ParseQueryString(context.Request.Url?.Query ?? string.Empty);
                var ids = (query["ids"] ?? string.Empty)
                    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                    .Select(s => long.TryParse(s, out long v) ? v : 0L)
                    .Where(v => v > 0)
                    .Distinct()
                    .Take(MaxWornLookup)
                    .ToList();

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, new { Players = await CosmeticEngine.WornAsync(db, ids) });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetics worn error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private const int MaxWornLookup = 100;

        private async Task HandleBossChallenges(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, new { Regions = await FolkIdle.Server.Domain.Combat.BossChallengeEngine.ViewAsync(db, playerId) });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Boss challenges error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        // Task 84: the Great Works - read-only. A DEPOSIT is the DepositGreatWork
        // command: the materials leave in the same transaction that raises the stage.
        private async Task HandleGreatWorks(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, await FolkIdle.Server.Domain.Progression.GreatWorksEngine.ViewAsync(db, playerId));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Great works error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleSeasonalBoss(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }
                var (current, phase) = SeasonalEventRegistry.Current(GameClock.UtcNowOffset);
                if (current == null)
                {
                    await WriteJsonAsync(context, new { EventId = 0, Tiers = Array.Empty<object>() });
                    return;
                }
                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, new
                {
                    EventId = current.Id,
                    Phase = (int)phase,
                    Name = current.Boss?.Name ?? string.Empty,
                    Art = current.Boss?.Art ?? string.Empty,
                    current.CurrencyName,
                    Tiers = await FolkIdle.Server.Domain.Combat.SeasonalBossEngine.ViewAsync(db, playerId, current.Id),
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Seasonal boss error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandlePets(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var characters = await db.CharacterRecords.AsNoTracking()
                    .Where(c => c.PlayerId == playerId)
                    .OrderBy(c => c.Name)
                    .Select(c => new { c.Id, c.Name })
                    .ToListAsync();
                await WriteJsonAsync(context, new
                {
                    Pets = await PetEngine.ViewAsync(db, playerId),
                    Characters = characters,
                    // The monster pets' odds, from the constant the roll uses.
                    MonsterPetChancePerKill = PetRegistry.MonsterPetPerKill,
                    RareMonsterPetChancePerKill = PetRegistry.RareMonsterPetPerKill,
                    DuplicateDiamonds = PetRegistry.DuplicateDiamonds,
                    // Task 114: the second pet slot and what opens it.
                    SecondSlotOpen = await db.PlayerRecords.AsNoTracking()
                        .Where(p => p.Id == playerId).Select(p => p.RebirthCount).FirstOrDefaultAsync() >= FolkIdle.Server.Engine.RebirthRules.SecondPetSlotRebirths,
                    SecondSlotRebirths = FolkIdle.Server.Engine.RebirthRules.SecondPetSlotRebirths,
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Pets error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>{"PetId": "pet_ghostie", "CharacterId": "guid" | null} - null rests the pet.</summary>
        private async Task HandlePetAssign(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                string? petId = null;
                Guid? characterId = null;
                int slot = 0;
                try
                {
                    using var parsed = JsonDocument.Parse(await ReadBodyAsync(context));
                    if (parsed.RootElement.TryGetProperty("PetId", out var p) && p.ValueKind == JsonValueKind.String) petId = p.GetString();
                    if (parsed.RootElement.TryGetProperty("CharacterId", out var c) && c.ValueKind == JsonValueKind.String
                        && Guid.TryParse(c.GetString(), out var g)) characterId = g;
                    if (parsed.RootElement.TryGetProperty("Slot", out var s) && s.ValueKind == JsonValueKind.Number && s.TryGetInt32(out var si)) slot = si;
                }
                catch (JsonException) { }

                if (PetRegistry.Find(petId) == null)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var (result, updates) = await PetEngine.AssignAsync(db, playerId, petId!, characterId, slot);
                if (result == PetAssignResult.Ok && _playerSessionRegistry != null)
                {
                    foreach (var update in updates) _playerSessionRegistry.EquipmentSlotUpdateQueue.Enqueue(update);
                }
                await WriteJsonAsync(context, new
                {
                    Result = result.ToString(),
                    Pets = await PetEngine.ViewAsync(db, playerId),
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Pet assign error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>
        /// {"PetId": "pet_hugin"} - the player closed the "a pet found you"
        /// window. Answers the pets view, like an assign, so the client's
        /// cache moves to the next owed window without a second request.
        /// </summary>
        private async Task HandlePetSeen(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                string? petId = null;
                try
                {
                    using var parsed = JsonDocument.Parse(await ReadBodyAsync(context));
                    if (parsed.RootElement.TryGetProperty("PetId", out var p) && p.ValueKind == JsonValueKind.String) petId = p.GetString();
                }
                catch (JsonException) { }

                if (PetRegistry.Find(petId) == null)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                bool owned = await PetEngine.MarkSeenAsync(db, playerId, petId!, GameClock.UtcNow);
                await WriteJsonAsync(context, new
                {
                    Result = owned ? "Ok" : "NotOwned",
                    Pets = await PetEngine.ViewAsync(db, playerId),
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Pet seen error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleSeasonalEvent(HttpListenerContext context)
        {
            try
            {
                var (current, phase) = SeasonalEventRegistry.Current(GameClock.UtcNowOffset);
                if (current == null)
                {
                    await WriteJsonAsync(context, new { Event = (object?)null });
                    return;
                }

                // Modul: THE RARE PET IS TOLD, NOT JUST ROLLED (owner, 2026-10-10:
                // "nowhere do I see that a rare pet can drop"). The Witch dropped
                // for a player while no screen named her, her chance or her
                // bonuses. Her odds travel from PetRegistry here, so the shop
                // and the Wiki print the number the roll uses.
                var rarePet = PetRegistry.RareDropOf(current.Id);
                var bossPet = PetRegistry.BossPetOf(current.Id);

                HashSet<string> owned = new(StringComparer.Ordinal);
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId > 0)
                {
                    using var scope = _serviceProvider.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                    var ids = current.Shop.Select(i => i.Id).ToList();
                    if (rarePet != null) ids.Add(rarePet.Id);
                    if (bossPet != null) ids.Add(bossPet.Id);
                    if (current.Gift != null) ids.AddRange(current.Gift.Avatars.Select(a => a.Id));
                    owned = await EventShopEngine.OwnedAsync(db, playerId, ids);
                }

                object? DescribePet(PetDefinition? pet) => pet == null ? null : new
                {
                    pet.Id,
                    pet.Name,
                    pet.Art,
                    Bonuses = pet.Bonuses.Select(PetRegistry.Describe).ToArray(),
                    Owned = owned.Contains(pet.Id),
                };

                await WriteJsonAsync(context, new
                {
                    Event = new
                    {
                        current.Id,
                        current.Key,
                        current.Name,
                        current.CurrencyName,
                        StartUtc = current.Start.ToUnixTimeSeconds(),
                        EndUtc = current.End.ToUnixTimeSeconds(),
                        ShopCloseUtc = current.ShopClose.ToUnixTimeSeconds(),
                        Phase = (int)phase,
                        current.KillChance,
                        current.GatherChance,
                        current.OfflineFactor,
                        RarePet = DescribePet(rarePet),
                        RarePetChancePerCurrency = rarePet == null ? 0.0 : PetRegistry.RareDropPerCurrency,
                        BossPet = DescribePet(bossPet),
                        BossPetTier = bossPet == null ? 0 : current.Boss?.Tiers.FirstOrDefault(t => t.PetId == bossPet.Id)?.Tier ?? 0,
                        // Names and pictures the client used to hard-code for
                        // Samhain; read from the definition so a new event needs
                        // no client constant for them (Yule, 2026-12-08).
                        current.CurrencyArt,
                        BossName = current.Boss?.Name ?? string.Empty,
                        BossArt = current.Boss?.Art ?? string.Empty,
                        // The present, if this event has one. Open = can be
                        // opened now; Opened = this account already has.
                        Gift = current.Gift == null ? null : new
                        {
                            OpensUtc = current.Gift.Opens.ToUnixTimeSeconds(),
                            ClosesUtc = current.Gift.Closes.ToUnixTimeSeconds(),
                            Open = SeasonalGiftEngine.OpenGift(GameClock.UtcNowOffset) != null,
                            Opened = current.Gift.Avatars.Any(a => owned.Contains(a.Id)),
                            current.Gift.Diamonds,
                            LootChest = current.Gift.LootChest.ToString(),
                            WardrobeChest = CosmeticRegistry.RarityNames[current.Gift.WardrobeChestRarity],
                            Currency = current.Gift.Currency,
                            current.Gift.TicketsPerGate,
                            Avatars = current.Gift.Avatars.Select(a => new { a.Id, a.Name, a.Art }),
                        },
                        Shop = current.Shop.Select((item, index) => new
                        {
                            Index = index,
                            item.Id,
                            Kind = (int)item.Kind,
                            item.Name,
                            item.Price,
                            item.Art,
                            Bonuses = PetRegistry.Find(item.Id)?.Bonuses.Select(PetRegistry.Describe).ToArray() ?? Array.Empty<string>(),
                            Owned = owned.Contains(item.Id),
                        }),
                    },
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Seasonal event error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        // POST /api/v1/event/gift - opens the event's present.
        // Modul: A LIVE SESSION IS REQUIRED. The embers are credited by the tick
        // to the live payload (SeasonalGiftEngine); with no session they would
        // have nowhere to land, so the opening waits until the game is open.
        private async Task HandleSeasonalGift(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }
                if (_playerSessionRegistry == null || !_playerSessionRegistry.IsPlayerOnline(playerId))
                {
                    context.Response.StatusCode = 409;
                    await WriteJsonBodyAsync(context, new { Outcome = "NoSession" });
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var result = await SeasonalGiftEngine.OpenAsync(db, playerId, GameClock.UtcNowOffset, Random.Shared);

                if (result.Outcome == SeasonalGiftEngine.GiftOutcome.Ok && result.Diamonds > 0)
                {
                    _playerSessionRegistry.BillingSyncQueue.Enqueue(new BillingSyncNotification
                    {
                        PlayerId = playerId,
                        PremiumDiamondsBalance = result.DiamondBalance,
                        DiamondsGained = result.Diamonds
                    });
                }

                context.Response.StatusCode = result.Outcome switch
                {
                    SeasonalGiftEngine.GiftOutcome.Ok => 200,
                    SeasonalGiftEngine.GiftOutcome.AlreadyOpened => 409,
                    _ => 404,
                };
                await WriteJsonBodyAsync(context, new
                {
                    Outcome = result.Outcome.ToString(),
                    result.AvatarId,
                    result.AvatarName,
                    result.AvatarArt,
                    result.Diamonds,
                    result.LootChest,
                    result.WardrobeChest,
                    result.Currency,
                    result.TicketsGranted,
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Seasonal gift error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private static async Task WriteJsonBodyAsync(HttpListenerContext context, object body)
        {
            context.Response.ContentType = "application/json";
            await System.Text.Json.JsonSerializer.SerializeAsync(context.Response.OutputStream, body);
        }

        private async Task HandleBossAscension(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, new
                {
                    MaxStep = FolkIdle.Server.Domain.Combat.BossAscensionRegistry.MaxStep,
                    Bosses = await FolkIdle.Server.Domain.Combat.BossAscensionEngine.ViewAsync(db, playerId),
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Boss ascension error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>?kind=0|1|2&amp;rarity=1-4 - the cheapest listings, plus all of mine.</summary>
        private async Task HandleCosmeticListings(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                var query = System.Web.HttpUtility.ParseQueryString(context.Request.Url?.Query ?? string.Empty);
                int? kind = int.TryParse(query["kind"], out int k) ? k : null;
                int? rarity = int.TryParse(query["rarity"], out int r) ? r : null;

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await WriteJsonAsync(context, new
                {
                    Listings = await FolkIdle.Server.Domain.Economy.CosmeticMarketEngine.ListingsAsync(db, playerId, kind, rarity),
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetic listings error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>
        /// list { CosmeticItemId, Price } / buy { ListingId } / cancel { ListingId }.
        /// Answers 200 with the Result and the caller's refreshed cosmetics, so
        /// the screen can say why a refusal happened.
        /// </summary>
        private async Task HandleCosmeticMarketAction(HttpListenerContext context, string requestPath)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                long id, price = 0;
                try
                {
                    using var parsed = JsonDocument.Parse(await ReadBodyAsync(context));
                    var root = parsed.RootElement;
                    string idField = requestPath.EndsWith("/list", StringComparison.Ordinal) ? "CosmeticItemId" : "ListingId";
                    if (!root.TryGetProperty(idField, out var idEl) || !idEl.TryGetInt64(out id))
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                    if (idField == "CosmeticItemId"
                        && (!root.TryGetProperty("Price", out var priceEl) || !priceEl.TryGetInt64(out price)))
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                }
                catch (JsonException)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                FolkIdle.Server.Domain.Economy.CosmeticMarketResult result;

                if (requestPath.EndsWith("/list", StringComparison.Ordinal))
                {
                    result = await FolkIdle.Server.Domain.Economy.CosmeticMarketEngine.ListAsync(db, playerId, id, price, GameClock.UtcNow);
                }
                else if (requestPath.EndsWith("/cancel", StringComparison.Ordinal))
                {
                    result = await FolkIdle.Server.Domain.Economy.CosmeticMarketEngine.CancelAsync(db, playerId, id);
                }
                else
                {
                    (result, _) = await FolkIdle.Server.Domain.Economy.CosmeticMarketEngine.BuyAsync(
                        db, _playerSessionRegistry, playerId, id, GameClock.UtcNow);

                    // The buyer's gold moved in the database, out of band from
                    // the live payload - the Delve's reason for ReloadState.
                    if (result == FolkIdle.Server.Domain.Economy.CosmeticMarketResult.Ok)
                    {
                        CommandQueue.Enqueue(new PlayerCommand
                        {
                            PlayerId = playerId,
                            Packet = new ClientCommandPacket { Command = CommandType.ReloadState }
                        });
                    }
                }

                var view = await CosmeticEngine.ViewAsync(db, playerId);
                await WriteJsonAsync(context, new { Result = result.ToString(), Cosmetics = view });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Cosmetic market error: {ex}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>
        /// Dev tool: { "Rarity": 1-4 } puts one chest in the caller's hands
        /// through the real insert, so exercise.mjs can open one on every run
        /// instead of after thousands of kills.
        /// </summary>
        private async Task HandleDevCosmeticChest(HttpListenerContext context, long playerId)
        {
            int rarity = CosmeticRegistry.Common;
            try
            {
                string body = await ReadBodyAsync(context);
                using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                if (parsed.RootElement.TryGetProperty("Rarity", out var el) && el.TryGetInt32(out int r)) rarity = r;
            }
            catch (JsonException) { }

            if (rarity < CosmeticRegistry.Common || rarity > CosmeticRegistry.MaxRarity)
            {
                context.Response.StatusCode = 400;
                return;
            }

            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await CosmeticEngine.InsertChestsAsync(db, playerId, new[] { rarity }, CosmeticSource.Dev, GameClock.UtcNow);
            await WriteJsonAsync(context, await CosmeticEngine.ViewAsync(db, playerId));
        }
    }
}
