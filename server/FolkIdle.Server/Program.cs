using System;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

// Modul: web client port, Phase 1. Dumps the wire contract as JSON on stdout
// so client_web can GENERATE its TypeScript types instead of mirroring 151
// StateUpdatePacket fields by hand - see PacketJsonCodec.ExportSchemaJson and
// client_web/scripts/generate-protocol.mjs.
//
// FIRST statement in the program, above even the startup banner, because the
// generator consumes raw stdout - one stray Console.WriteLine ahead of it and
// the JSON no longer parses. It must also run with no database, no Redis and
// no content registry: type generation happens in CI and on a fresh checkout,
// where none of those exist.
if (args.Length > 0 && args[0] == "--dump-protocol")
{
    NetworkPacketLayoutGuard.Validate();
    Console.Out.Write(PacketJsonCodec.ExportSchemaJson());
    return;
}

Console.WriteLine("Initializing FolkIdle Server Engine...");

NetworkPacketLayoutGuard.Validate();
if (args.Length > 0 && args[0] == "--layout-check")
{
    Console.WriteLine("Network packet layout guard passed.");
    return;
}

// Modul: one-shot migration entrypoint for ops/jobs/apply-migrations.yaml -
// applies every pending EF Core migration and exits. Runs as its own
// short-lived container BEFORE the server Deployment rollout proceeds, so
// multiple server replicas never race to migrate the same database at
// startup (the normal server boot path below deliberately never
// auto-migrates for exactly that reason). An uncaught exception here exits
// non-zero, failing the K8s Job and halting the rollout.
if (args.Length > 0 && args[0] == "--migrate")
{
    // Modul: the erasure journal is checked BEFORE the migrations - see
    // MigrationEntrypoint. A production start without it changes nothing.
    await MigrationEntrypoint.RunAsync(
        Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN"),
        Environment.GetEnvironmentVariable(ErasureJournal.PathVariable),
        Environment.GetEnvironmentVariable(ErasureJournal.RetentionVariable),
        Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production");
    Console.WriteLine("Database migrations applied successfully.");
    return;
}

// Modul: dev fixture. Provisions a known, fully-kitted account for driving the
// client by hand or through the MCP Play Mode harness - three characters, all
// seven equip slots filled, Town Hall 5, materials and gold.
//
// Double-guarded on purpose, because unlike --migrate and --lift-quarantine
// this one WRITES A KNOWN PASSWORD: it needs the explicit flag AND
// FOLKIDLE_ALLOW_DEV_SEED in the environment. A production host that somehow
// received the flag still refuses. See DevFixtureSeeder.
if (args.Length > 0 && args[0] == "--seed-dev")
{
    if (Environment.GetEnvironmentVariable("FOLKIDLE_ALLOW_DEV_SEED") != "1")
    {
        Console.WriteLine("--seed-dev refused: set FOLKIDLE_ALLOW_DEV_SEED=1 to confirm this is not a production database.");
        return;
    }

    // The fixture references real BaseItemIds and material ids, so the content
    // registry has to be live before it runs.
    ContentRegistry.Initialize();

    var seedConnectionString = Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN") ?? ConnectionStringDefaults.LocalDevelopmentFallback;
    var seedOptions = new DbContextOptionsBuilder<FolkIdleDbContext>()
        .UseNpgsql(seedConnectionString)
        .Options;

    await using (var seedContext = new FolkIdleDbContext(seedOptions))
    {
        await seedContext.Database.MigrateAsync();
        long seededPlayerId = await DevFixtureSeeder.SeedAsync(seedContext);

        // F9: the fixture's guild, founded through the guild engine (which
        // opens its own Serializable transactions, so it gets the retrying
        // options the server uses).
        var seedRetrying = new RetryingDbContextOptions(new DbContextOptionsBuilder<FolkIdleDbContext>()
            .UseNpgsql(seedConnectionString, npgsqlOptions => npgsqlOptions.EnableRetryOnFailure(
                maxRetryCount: 6,
                maxRetryDelay: TimeSpan.FromSeconds(8),
                errorCodesToAdd: new[] { Npgsql.PostgresErrorCodes.SerializationFailure, Npgsql.PostgresErrorCodes.DeadlockDetected }))
            .Options);
        long fixtureGuildId = await DevFixtureSeeder.EnsureGuildAsync(seedRetrying, seededPlayerId);

        Console.WriteLine($"Dev fixture ready. PlayerId {seededPlayerId}, guild {fixtureGuildId}, login {DevFixtureSeeder.Email} / {DevFixtureSeeder.Password}");
    }
    return;
}

// Modul: anti-cheat false positive. An operator path to lift a quarantine.
//
// AntiCheatTelemetryEngine sets Quarantine_Active on a heuristic verdict, and
// that verdict was permanent: SimulationEngine.ProcessSingleTick returns early
// while the flag is set so the account stops progressing entirely, the socket
// is force-closed on every login, and NO code path anywhere in this codebase
// ever set the flag back to false. A wrongly flagged player - and the detector
// did wrongly flag them, see that engine's own comments - had no route back,
// no appeal, and no support tool. A ban system that cannot be reversed is a
// bug in the ban system regardless of how accurate the detector becomes.
// Modul: reconciles the diamonds the regional-boss bug handed out.
//
// `monsterId % 6 == 0` decided who was a boss, and a boss kill granted ten
// premium diamonds. No real boss matched it; monsters 96, 102, 108 and 114 did,
// as did every sixth legacy monster. Anyone who ground one of those was paid
// premium currency for it - at the measured kill rate, roughly twenty thousand
// an hour.
//
// The debt is computable EXACTLY rather than estimated: monster_codex_entries
// stores a per-player, per-monster kill count, which is the same event that
// paid out. Sum the kills on the affected ids, multiply by ten.
//
// DRY RUN BY DEFAULT. It prints what it would take and changes nothing unless
// --apply is passed, because this removes currency from real accounts and the
// operator should see the list first. Balances are clamped at zero: a player
// who already spent the diamonds ends at nothing rather than in debt, which is
// the kinder side of an error that was ours.
if (args.Length > 0 && args[0] == "--reconcile-boss-diamonds")
{
    bool apply = args.Contains("--apply");

    var reconcileConnectionString = Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN") ?? ConnectionStringDefaults.LocalDevelopmentFallback;
    var reconcileOptions = new DbContextOptionsBuilder<FolkIdleDbContext>()
        .UseNpgsql(reconcileConnectionString)
        .Options;

    await using var reconcileDb = new FolkIdleDbContext(reconcileOptions);

    // The exact set the old heuristic rewarded: divisible by six AND not a
    // real boss. Asking ContentRegistry keeps this honest if the canonical
    // boss set ever changes.
    ContentRegistry.Initialize();
    var wronglyPaid = Enumerable.Range(1, ContentRegistry.LastCanonicalMonsterId)
        .Where(id => id % 6 == 0 && !ContentRegistry.IsRegionalBoss(id))
        .ToArray();

    Console.WriteLine($"Monsters that wrongly paid a boss bounty: {string.Join(", ", wronglyPaid)}");

    var debts = await reconcileDb.Set<MonsterCodexEntry>()
        .AsNoTracking()
        .Where(e => wronglyPaid.Contains(e.MonsterId))
        .GroupBy(e => e.PlayerId)
        .Select(g => new { PlayerId = g.Key, Kills = g.Sum(e => e.KillCount) })
        .ToListAsync();

    if (debts.Count == 0)
    {
        Console.WriteLine("No account earned diamonds from the bug.");
        return;
    }

    const int DiamondsPerBossKill = 10;
    long total = 0;

    foreach (var debt in debts.OrderByDescending(d => d.Kills))
    {
        long owed = (long)debt.Kills * DiamondsPerBossKill;
        total += owed;

        var player = await reconcileDb.PlayerRecords.FirstOrDefaultAsync(p => p.Id == debt.PlayerId);
        int balance = player?.PremiumDiamonds ?? 0;
        long taken = Math.Min(owed, balance);

        Console.WriteLine(
            $"  player {debt.PlayerId}: {debt.Kills} kills = {owed} diamonds granted, " +
            $"balance {balance}, would take {taken}");

        if (apply && player != null)
        {
            player.PremiumDiamonds = (int)Math.Max(0, balance - owed);
        }
    }

    Console.WriteLine($"{debts.Count} account(s), {total} diamonds granted in total.");

    if (apply)
    {
        await reconcileDb.SaveChangesAsync();
        Console.WriteLine("Applied.");
    }
    else
    {
        Console.WriteLine("Dry run - nothing changed. Re-run with --apply to take them.");
    }

    return;
}

if (args.Length > 1 && args[0] == "--lift-quarantine")
{
    if (!long.TryParse(args[1], out long quarantinedPlayerId))
    {
        Console.WriteLine("Usage: --lift-quarantine <playerId>");
        return;
    }

    var liftConnectionString = Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN") ?? ConnectionStringDefaults.LocalDevelopmentFallback;
    var liftOptions = new DbContextOptionsBuilder<FolkIdleDbContext>()
        .UseNpgsql(liftConnectionString)
        .Options;

    await using (var liftContext = new FolkIdleDbContext(liftOptions))
    {
        // The Redis frame keeps its own flag and wins over the row, so a lift
        // that cannot reach Redis says so instead of reading as done.
        var liftRedisOptions = ConfigurationOptions.Parse(Environment.GetEnvironmentVariable("REDIS_CONNECTION") ?? "localhost:6379");
        liftRedisOptions.AbortOnConnectFail = false;
        await using var liftRedis = await ConnectionMultiplexer.ConnectAsync(liftRedisOptions);
        if (!await QuarantineLift.LiftAsync(liftContext, liftRedis, quarantinedPlayerId, "--lift-quarantine"))
        {
            Console.WriteLine($"No player {quarantinedPlayerId}.");
            return;
        }

        Console.WriteLine($"Quarantine lifted for player {quarantinedPlayerId}.");
        if (!liftRedis.IsConnected) Console.WriteLine("Redis did not answer: the session frame still says restricted and will undo this. Run it again.");
        Console.WriteLine("A player who is signed in right now keeps the restriction until they sign in again; the admin unban reaches them at once.");
    }
    return;
}

// Modul: THE OPERATOR'S TEST-ACCOUNT MARK (masterplan P0-4). One of the three
// trusted paths that set PlayerRecord.IsTest - run on the server, with
// database access, for an account the owner names explicitly by id or by
// email. `--clear` takes the mark off. Nothing a client sends can reach this.
// Usage: --mark-test <playerId|email> [--clear]
if (args.Length > 1 && args[0] == "--mark-test")
{
    bool clear = args.Contains("--clear");
    string target = args[1].Trim();
    var markConnectionString = Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN") ?? ConnectionStringDefaults.LocalDevelopmentFallback;
    var markOptions = new DbContextOptionsBuilder<FolkIdleDbContext>().UseNpgsql(markConnectionString).Options;
    await using (var markContext = new FolkIdleDbContext(markOptions))
    {
        string lowered = target.ToLowerInvariant();
        var marked = long.TryParse(target, out long markId)
            ? await markContext.PlayerRecords.FirstOrDefaultAsync(p => p.Id == markId)
            : await markContext.PlayerRecords.FirstOrDefaultAsync(p => p.Email == lowered);
        if (marked == null)
        {
            Console.WriteLine($"No player '{target}'. Nothing changed.");
            return;
        }
        marked.IsTest = !clear;
        await markContext.SaveChangesAsync();
        Console.WriteLine($"Player {marked.Id} ({marked.Username ?? marked.Email ?? "guest"}): IsTest = {marked.IsTest}.");
    }
    return;
}

// Modul: content-validation entrypoint for the CI pipeline - exercises the
// exact same ContentRegistry/ActiveSkillEngine parse-and-validate path the
// real server boot runs, then exits. A malformed GameData JSON exits
// non-zero here, failing the build before a broken image is ever pushed,
// instead of only surfacing as a crash-looping pod at rollout time.
// ops/validate_content.py is the fast Python pre-check mirroring the same
// structural rules; this flag is the authoritative parity check.
if (args.Length > 0 && args[0] == "--validate-content")
{
    ContentRegistry.Initialize();
    ActiveSkillEngine.Initialize();
    Console.WriteLine("Content validation passed.");
    return;
}

// Content Pipeline: parses server/GameData/*.json into ContentRegistry's/
// ActiveSkillEngine's flat struct arrays before anything else starts - an
// uncaught InvalidOperationException here is the intended fast-fail/
// crash-on-boot behavior for malformed or missing content data.
ContentRegistry.Initialize();
// Modul: the game clock and the tick multiplier share one gate and one number
// (TickPacer.ResolveTickSpeed): dev tools on and not Production, else 1x. Set
// before any engine starts so nothing reads the clock at the old speed.
var simStartUtc = FolkIdle.Server.GameClock.ResolveStartUtc(
    Environment.GetEnvironmentVariable("FOLKIDLE_SIM_START_UTC"),
    FolkIdle.Server.Network.NetworkBroadcastSystem.DevToolsEnabled());
FolkIdle.Server.GameClock.Configure(FolkIdle.Server.Domain.Shared.TickPacer.ResolveTickSpeed(
    Environment.GetEnvironmentVariable("FOLKIDLE_TICK_SPEED"),
    FolkIdle.Server.Network.NetworkBroadcastSystem.DevToolsEnabled()), simStartUtc);
if (simStartUtc is { } simStart) Console.WriteLine($"[sim] game time starts at {simStart:yyyy-MM-dd HH:mm:ss} UTC (FOLKIDLE_SIM_START_UTC; ignored at speed 1 outside lockstep)");
// Modul: LOCKSTEP OVERRIDES THE MULTIPLIER (docs/design/LOCKSTEP_SIM.md). Same
// gate as FOLKIDLE_TICK_SPEED; with it the engine waits for the bot process on
// /api/v1/dev/sim and the game clock is a tick count.
if (FolkIdle.Server.Domain.Shared.SimLockstep.ResolveEnabled(
        Environment.GetEnvironmentVariable("FOLKIDLE_SIM_LOCKSTEP"),
        FolkIdle.Server.Network.NetworkBroadcastSystem.DevToolsEnabled()))
{
    FolkIdle.Server.GameClock.ConfigureLockstep(simStartUtc ?? DateTime.UtcNow);
    FolkIdle.Server.Domain.Shared.SimLockstep.Conductor = new FolkIdle.Server.Domain.Shared.SimConductor(
        FolkIdle.Server.Domain.Shared.SimLockstep.ResolveQuantum(Environment.GetEnvironmentVariable("FOLKIDLE_SIM_QUANTUM")));
}
ActiveSkillEngine.Initialize();

var serviceCollection = new ServiceCollection();
var connectionString = Environment.GetEnvironmentVariable("FOLKIDLE_DB_CONN");
if (connectionString == null)
{
    bool isProduction = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production";
    if (isProduction)
    {
        throw new InvalidOperationException("FOLKIDLE_DB_CONN must be set when DOTNET_ENVIRONMENT is Production.");
    }
    connectionString = ConnectionStringDefaults.LocalDevelopmentFallback;
}
// Modul: NPGSQL WILL OPEN A HUNDRED CONNECTIONS TO A SERVER THAT ALLOWS 15.
//
// Production talks to Supabase's SESSION pooler, which refuses the sixteenth
// client outright: `XX000 (EMAXCONNSESSION) max clients reached in session mode
// - max clients are limited to pool_size: 15`. Npgsql's own default Maximum
// Pool Size is 100, so nothing on this side ever waits - it opens what it likes
// and the SERVER throws, which surfaces as a random operation failing rather
// than as back-pressure.
//
// That error is in the boot log against cold recovery, and it is what killed
// the combat loot worker: one throw on a connection acquire ended its task for
// the life of the process (see CombatLootEngine.ExecuteAsync, now guarded).
// Guarding the workers stops one failure being fatal; this stops the failure.
//
// Below the server's own ceiling, so the wait happens HERE, in Npgsql's pool,
// where it is a queue rather than an exception. Override with
// FOLKIDLE_DB_MAX_POOL if the database's limit ever changes.
connectionString = ConnectionStringDefaults.WithBoundedPool(
    connectionString,
    Environment.GetEnvironmentVariable("FOLKIDLE_DB_MAX_POOL"));

serviceCollection.AddDbContextFactory<FolkIdleDbContext>(options =>
    options.UseNpgsql(connectionString));
serviceCollection.AddScoped(sp => sp.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>().CreateDbContext());

// Modul: dedicated retry-configured options for every engine that opens its
// own explicit Serializable transaction - see RetryingDbContextOptions for
// why this is not applied to the shared factory above. Covers both
// transient network failures (Npgsql's default detection) and Postgres
// Serializable-isolation conflicts, which are expected and recoverable
// under concurrent write load rather than genuine faults.
var retryConfiguredOptions = new DbContextOptionsBuilder<FolkIdleDbContext>()
    .UseNpgsql(connectionString, npgsqlOptions =>
        npgsqlOptions.EnableRetryOnFailure(
            maxRetryCount: 6,
            maxRetryDelay: TimeSpan.FromSeconds(8),
            errorCodesToAdd: new[]
            {
                Npgsql.PostgresErrorCodes.SerializationFailure,
                Npgsql.PostgresErrorCodes.DeadlockDetected
            }))
    .Options;
serviceCollection.AddSingleton(new RetryingDbContextOptions(retryConfiguredOptions));

// Modul: THE MOCK OAUTH VALIDATOR WAS REGISTERED IN PRODUCTION.
//
// MockOAuthTokenValidator performs no cryptographic verification and its own
// comment says never to register it outside local development - and this line
// registered it unconditionally. /api/v1/auth/login is unauthenticated by
// design and accepts an oauthProviderToken, so the live server would have taken
// "mock:Google:{id}" from anybody as proof of identity.
//
// Not yet exploitable, and only by luck: nothing in the client can link an
// OAuth identity, so the lookup finds no row. That luck ends the day OAuth
// ships, and a Google `sub` is not a secret.
//
// Production therefore gets a validator that refuses everything - the same
// fail-closed shape as the admin endpoint's missing key. Swap in a real
// Google tokeninfo / Apple JWKS implementation when OAuth is actually wanted;
// until then it does not work, which is where it already was.
// Modul: the password reset needs somebody to hand the mail to.
//
// FAILS CLOSED IN PRODUCTION, like the OAuth validator below and the admin
// endpoint's missing key. Falling back to the console sender on a live server
// would mean printing password reset links into the server's own log while
// telling every player "check your email" - worse than the feature not
// existing, because it looks like it works.
//
// Development gets the console sender, which is what makes the whole flow
// drivable with no provider account at all: the link is printed, and whoever
// is testing pastes it.
string resendApiKey = Environment.GetEnvironmentVariable("FOLKIDLE_RESEND_API_KEY") ?? string.Empty;
string mailFromAddress = Environment.GetEnvironmentVariable("FOLKIDLE_MAIL_FROM") ?? string.Empty;
bool isProductionForMail = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production";

if (resendApiKey.Length > 0 && mailFromAddress.Length > 0)
{
    serviceCollection.AddSingleton<IEmailSender>(provider =>
        new ResendEmailSender(
            provider.GetRequiredService<IHttpClientFactory>(), resendApiKey, mailFromAddress));
}
else if (isProductionForMail)
{
    serviceCollection.AddSingleton<IEmailSender, DisabledEmailSender>();
}
else
{
    serviceCollection.AddSingleton<IEmailSender, ConsoleEmailSender>();
}

bool isProductionForOAuth = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production";
if (isProductionForOAuth)
{
    serviceCollection.AddSingleton<IOAuthTokenValidator, DisabledOAuthTokenValidator>();
}
else
{
    serviceCollection.AddSingleton<IOAuthTokenValidator, MockOAuthTokenValidator>();
}

var jwtSecretKey = Environment.GetEnvironmentVariable("JWT_SECRET_KEY");
if (jwtSecretKey == null)
{
    bool isProductionForJwt = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production";
    if (isProductionForJwt)
    {
        throw new InvalidOperationException("JWT_SECRET_KEY must be set when DOTNET_ENVIRONMENT is Production.");
    }
    jwtSecretKey = AuthenticationDefaults.LocalDevelopmentFallback;
}

var redisConfiguration = ConfigurationOptions.Parse(Environment.GetEnvironmentVariable("REDIS_CONNECTION") ?? "localhost:6379");
redisConfiguration.AbortOnConnectFail = false;
redisConfiguration.ConnectRetry = 1;
redisConfiguration.SyncTimeout = 1000;
serviceCollection.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisConfiguration));
serviceCollection.AddSingleton<RedisSessionCache>();
serviceCollection.AddSingleton<RedisPlayerSessionLock>();

// The Delve: a gold sink shaped like a game. Stateless apart from the run row
// it reads and writes, so a singleton over the context factory is all it needs
// - see FolkIdle.Server.Domain.Economy.DelveEngine.
//
// Modul: THE DEEP (task 37) ships behind FOLKIDLE_DELVE_DEEP = off | on, off by
// default. With it off the Delve is exactly what it was: the view never offers
// a descent and the Deep's routes answer DeepDisabled, visibly.
var delveDeepSettings = FolkIdle.Server.Domain.Economy.DelveDeepSettings.FromEnvironment(
    Environment.GetEnvironmentVariable("FOLKIDLE_DELVE_DEEP"));
Console.WriteLine($"The Deep: {(delveDeepSettings.Enabled ? "on" : "off")} (FOLKIDLE_DELVE_DEEP)");
serviceCollection.AddSingleton(delveDeepSettings);

// Modul: THE SHIELD WHEEL (task 36) ships behind FOLKIDLE_BOSS_MINIGAME =
// off | practice | wheel, off by default. practice serves the free drill only;
// wheel adds real challenges, auto-strike over REST and damage, and turns
// opcode 32 into "update the app".
var bossMinigameSettings = FolkIdle.Server.Domain.Combat.WorldBossStrike.BossMinigameSettings.FromEnvironment(
    Environment.GetEnvironmentVariable("FOLKIDLE_BOSS_MINIGAME"));
Console.WriteLine($"The shield wheel: {bossMinigameSettings.ModeName} (FOLKIDLE_BOSS_MINIGAME)");
serviceCollection.AddSingleton(bossMinigameSettings);
serviceCollection.AddSingleton<FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossChallengeRegistry>(_ =>
    new FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossChallengeRegistry());
serviceCollection.AddSingleton(sp => new FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossStrikeService(
    sp.GetRequiredService<FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossChallengeRegistry>(),
    sp.GetRequiredService<FolkIdle.Server.Domain.Combat.WorldBossStrike.BossMinigameSettings>()));
serviceCollection.AddSingleton(sp => new FolkIdle.Server.Domain.Combat.WorldBossStrike.BossDuelService(
    sp.GetRequiredService<FolkIdle.Server.Domain.Combat.WorldBossStrike.BossMinigameSettings>()));
serviceCollection.AddSingleton<FolkIdle.Server.Domain.Economy.DelveEngine>();

// Modul: registers IHttpClientFactory - required by
// ProductionIapReceiptValidator's live store-verification calls
// (Google Play Developer API / Apple App Store Server API) so those
// calls pool and reuse handlers instead of a fresh HttpClient/socket
// per purchase, per IHttpClientFactory's own documented socket-exhaustion
// guidance. Registered unconditionally (cheap, no local-dev/Production
// split needed) so it is available to resolve below regardless of
// which IIapReceiptValidator implementation ends up constructed.
serviceCollection.AddHttpClient();

// Hosted Services removed

var serviceProvider = serviceCollection.BuildServiceProvider();

if (Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") != "Production")
{
    using var seedScope = serviceProvider.CreateScope();
    using var seedDb = seedScope.ServiceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>().CreateDbContext();
    await DbSeeder.SeedAllAsync(seedDb);
}

// Modul: guild buffs survive a restart. The tick reads GuildBonusesCache and
// never the table, so without this load every buff bought before a deploy did
// nothing until it expired. A failure here costs buffs rather than the boot.
try
{
    await using var buffDb = await serviceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>().CreateDbContextAsync();
    await GuildBonusesCache.LoadAllAsync(buffDb);
    // Nav's outward research (combat gold, XP, loot luck) - read by the tick the same way.
    await NavBlessingsCache.LoadAllAsync(buffDb);
}
catch (Exception buffLoadEx)
{
    Console.WriteLine($"[Startup] Guild buff cache load failed: {buffLoadEx.Message}");
}

var redisMultiplexer = serviceProvider.GetRequiredService<IConnectionMultiplexer>();
TelemetryStreamer.ConfigureRedis(redisMultiplexer);

// Modul: kept alive for the process lifetime via this top-level variable -
// EventListener subscriptions are not rooted by the EventSource they
// listen to, so an unreferenced instance is eligible for GC (silently
// ending the subscription) the moment nothing else holds it.
var broadcastLatencyProfiler = new BroadcastLatencyProfiler();

// Modul: "+" is HttpListener's wildcard-bind prefix - listens on every
// network interface, not just loopback. A prefix of "http://localhost:8080/"
// only accepts connections arriving on the loopback interface; inside a
// container, Kubernetes' liveness/readiness probes and all other pod
// traffic arrive on the pod's real network interface (its assigned pod IP),
// never through loopback, so a loopback-only bind makes the listener
// completely unreachable from outside the container while the process
// itself reports as running - every probe fails with connection refused
// and the pod is killed and restarted in an infinite loop. The wildcard
// bind still accepts loopback connections too, so this is not a regression
// for local, non-containerized development.
// FOLKIDLE_HTTP_PORT (default 8080) exists so several bot measurements can
// run side by side on one machine (measure.ps1 -Port). Production and the
// container keep 8080; Caddy proxies to it.
// Another port binds localhost only: Windows lets a non-admin process listen
// on "http://+:" only where a URL reservation exists, which is 8080 here.
string httpPrefix = int.TryParse(Environment.GetEnvironmentVariable("FOLKIDLE_HTTP_PORT"), out int portFlag) && portFlag > 0 && portFlag < 65536 && portFlag != 8080
    ? $"http://localhost:{portFlag}/"
    : "http://+:8080/";
var networkSystem = new NetworkBroadcastSystem(serviceProvider, jwtSecretKey, httpPrefix);
var lootEngine = new LootTableEngine();
var checkpointManager = new StateCheckpointManager(serviceProvider);
var playerRegistry = new PlayerSessionRegistry();
networkSystem.RegisterPlayerSessionRegistry(playerRegistry);
var forgeEngine = new ForgeSplicingEngine(serviceProvider, playerRegistry);
var antiCheatTelemetryEngine = new AntiCheatTelemetryEngine(serviceProvider, redisMultiplexer, playerRegistry, networkSystem);
var marketEngine = new MarketOrderBookEngine(serviceProvider, playerRegistry);
var guildEngine = new GuildContributionEngine(serviceProvider, playerRegistry);
var escrowEngine = new MarketEscrowEngine(serviceProvider, playerRegistry);
var mailboxEngine = new MailboxAndBankEngine(serviceProvider, playerRegistry);
var rerollEngine = new AffixRerollEngine(serviceProvider, playerRegistry);
var breedingEngine = new BreedingEngine(serviceProvider, playerRegistry);
var guildLogisticsEngine = new GuildLogisticsEngine(serviceProvider, playerRegistry);
var guildWarEngine = new GuildWarEngine(serviceProvider);
var guildWarSnapshotEngine = new GuildWarSnapshotEngine(serviceProvider);
var larderEngine = new LarderEngine(serviceProvider, playerRegistry);
// Modul: inheritance stats - the permanent, season-crossing bonuses diamonds buy.
var inheritanceEngine = new InheritanceEngine(serviceProvider, playerRegistry);
var skillTreeEngine = new SkillTreeEngine(serviceProvider, playerRegistry);
// Modul: the Hall of Ancestors - the roster that outlives a season, and the
// only thing in this server that can move a character between playable slots.
var hallOfAncestorsEngine = new HallOfAncestorsEngine(serviceProvider, playerRegistry);
var craftingEngine = new CraftingEngine(serviceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>(), playerRegistry, serviceProvider.GetRequiredService<RetryingDbContextOptions>(), guildWarEngine);
var worldBossEngine = new WorldBossEngine(serviceProvider, playerRegistry);
worldBossEngine.EnsureSnapshotAsync().GetAwaiter().GetResult();
// Modul: the shield wheel's REST service reads the board through the engine,
// which only exists from here on. Until this line every real path is Disabled.
serviceProvider.GetRequiredService<FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossStrikeService>()
    .AttachBoard(worldBossEngine);
// Modul: the duel (2026-11-14) needs the board and a way to ask the tick for a
// quote: the striker's base hit and stance, read from the live payload.
serviceProvider.GetRequiredService<FolkIdle.Server.Domain.Combat.WorldBossStrike.BossDuelService>()
    .Attach(worldBossEngine, async playerId =>
    {
        var request = new FolkIdle.Server.Domain.Combat.WorldBossStrike.DuelQuoteRequest { PlayerId = playerId };
        playerRegistry.WorldBossQuoteQueue.Enqueue(request);
        var done = await Task.WhenAny(request.Completion.Task,
            Task.Delay(FolkIdle.Server.Domain.Combat.WorldBossStrike.BossDuelService.QuoteWait));
        return done == request.Completion.Task ? request.Completion.Task.Result : null;
    });
// Modul: the Guild War unlock cache starts Locked and the matchmaking pass is
// its only refresher, so a restart of an ALREADY-unlocked server refused war
// commands with "locked" until that first pass ran - minutes, if the database
// refused it. Warm it here; a failure only leaves the old behaviour.
try
{
    guildWarEngine.Unlock.RefreshAsync(serviceProvider).GetAwaiter().GetResult();
}
catch (Exception ex)
{
    Console.WriteLine($"Guild War unlock warm-up failed (the matchmaking pass will retry): {ex.Message}");
}
var villageManagementEngine = new VillageManagementEngine(serviceProvider, playerRegistry);
// Builders and the build queue (2026-12-07): one builder and no queue unless
// the flags say otherwise - the game as it was. See VillageBuilders.
FolkIdle.Server.Domain.Progression.VillageBuilders.Configure(
    Environment.GetEnvironmentVariable("FOLKIDLE_VILLAGE_BUILDERS"),
    Environment.GetEnvironmentVariable("FOLKIDLE_VILLAGE_QUEUE"));
Console.WriteLine($"Village: {FolkIdle.Server.Domain.Progression.VillageBuilders.Describe()}.");
var guildMatchmakingEngine = new GuildMatchmakingEngine(serviceProvider);
var legacyStoreEngine = new LegacyStoreEngine(serviceProvider, playerRegistry);
var guildLogisticsDepotEngine = new GuildLogisticsDepotEngine(serviceProvider, playerRegistry);
var guildCombatSimulationEngine = new GuildCombatSimulationEngine(serviceProvider, playerRegistry);
var guildRaidEngine = new GuildRaidEngine(serviceProvider, playerRegistry);
var equipmentSlotEngine = new EquipmentSlotEngine(serviceProvider, playerRegistry);
var relationshipEngine = new RelationshipEngine(serviceProvider, playerRegistry);
var combatLootEngine = new CombatLootEngine(serviceProvider, playerRegistry);
var pendingGrantDrainEngine = new PendingGrantDrainEngine(serviceProvider, playerRegistry);
var redisWriteBehindEngine = new RedisWriteBehindEngine(serviceProvider, redisMultiplexer);
var pushNotificationTriggerEngine = new PushNotificationTriggerEngine(serviceProvider, redisMultiplexer);
var liveOpsTickEngine = new LiveOpsTickEngine(serviceProvider, playerRegistry, worldBossEngine, pushNotificationTriggerEngine);
// Modul: R8. The erasure journal lives outside the database (and its
// backups): FOLKIDLE_ERASURE_JOURNAL, a mounted volume in production.
var erasureJournal = ErasureJournal.FromEnvironment(Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production");
var compliancePurgeEngine = new CompliancePurgeEngine(serviceProvider, redisMultiplexer, checkpointManager, playerRegistry, erasureJournal);
compliancePurgeEngine.AccountErased += (_, accountId) => networkSystem.ForgetErasedAccount(accountId);
var erasureJournalSweeper = new ErasureJournalSweeper(serviceProvider, redisMultiplexer, compliancePurgeEngine, erasureJournal);
var leaderboardCronEngine = new LeaderboardCronEngine(serviceProvider, redisMultiplexer) { PlayerRegistry = playerRegistry };
// Modul: reads the ZSET leaderboardCronEngine publishes, so the payout and the
// board a player looked at cannot disagree. Idempotent per ISO week off the
// player row - see LeaderboardPayoutEngine.
var leaderboardPayoutEngine = new LeaderboardPayoutEngine(serviceProvider, redisMultiplexer, playerRegistry);
var guildManagementEngine = new GuildManagementEngine(serviceProvider.GetRequiredService<RetryingDbContextOptions>(), playerRegistry);
// Modul: MockIapReceiptValidator performs no cryptographic verification -
// see its own doc comment. Production instead uses
// ProductionIapReceiptValidator, which verifies each receipt's signature
// against a store public key resolved through SecretRotationManager (a
// file path injected via FOLKIDLE_IAP_GOOGLE_PUBLIC_KEY_PATH /
// FOLKIDLE_IAP_APPLE_PUBLIC_KEY_PATH, never the key itself in an
// environment variable - see SecretRotationManager's own doc comment).
// Matches every other local-dev-fallback-vs-Production split already in
// this file (connectionString/jwtSecretKey above).
bool isProductionForIap = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT") == "Production";
IIapReceiptValidator iapReceiptValidator = isProductionForIap
    ? new ProductionIapReceiptValidator(
        new SecretRotationManager("FOLKIDLE_IAP_GOOGLE_PUBLIC_KEY_PATH"),
        new SecretRotationManager("FOLKIDLE_IAP_APPLE_PUBLIC_KEY_PATH"),
        serviceProvider.GetRequiredService<IHttpClientFactory>())
    : new MockIapReceiptValidator();

// Modul: ASKING THE STORE, which is the only check a real receipt can pass.
//
// The validator above verifies a bespoke signed envelope that neither Google
// nor Apple produces - see StoreApiReceiptVerifier for the full account. This
// is the path a receipt from an actual purchase takes, and it is null unless
// the deployment has store credentials, because a server that cannot ask the
// store must not pretend it did.
//
// Credentials by PATH, never inline, exactly as the public keys above are -
// SecretRotationManager reads the file and fails closed when the variable is
// unset. The package name and bundle id are plain identifiers rather than
// secrets, so they are ordinary environment variables.
IStoreApiReceiptVerifier? storeApiVerifier = null;
if (isProductionForIap)
{
    storeApiVerifier = new StoreApiReceiptVerifier(
        new ProductionIapReceiptValidator(
            new SecretRotationManager("FOLKIDLE_IAP_GOOGLE_PUBLIC_KEY_PATH"),
            new SecretRotationManager("FOLKIDLE_IAP_APPLE_PUBLIC_KEY_PATH"),
            serviceProvider.GetRequiredService<IHttpClientFactory>()),
        new SecretRotationManager("FOLKIDLE_IAP_GOOGLE_SERVICE_ACCOUNT_PATH"),
        new SecretRotationManager("FOLKIDLE_IAP_APPLE_PRIVATE_KEY_PATH"),
        Environment.GetEnvironmentVariable("FOLKIDLE_ANDROID_PACKAGE") ?? "com.folkidle.game",
        Environment.GetEnvironmentVariable("FOLKIDLE_IOS_BUNDLE_ID") ?? "com.folkidle.game",
        Environment.GetEnvironmentVariable("FOLKIDLE_IAP_APPLE_KEY_ID") ?? string.Empty,
        Environment.GetEnvironmentVariable("FOLKIDLE_IAP_APPLE_ISSUER_ID") ?? string.Empty);
}
var billingVerificationEngine = new BillingVerificationEngine(serviceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>(), serviceProvider.GetRequiredService<RedisSessionCache>(), playerRegistry, serviceProvider.GetRequiredService<RetryingDbContextOptions>(), iapReceiptValidator, networkSystem, storeApiVerifier);
networkSystem.RegisterBillingVerificationEngine(billingVerificationEngine);

// Modul: without this, POST /api/v1/player/push-token answers 503 and the
// Settings toggle reports that this build has no notification support - which
// would be a start-up fault dressed up as a platform limitation.
networkSystem.RegisterPushNotificationTriggerEngine(pushNotificationTriggerEngine);

networkSystem.RegisterAntiCheatTelemetryEngine(antiCheatTelemetryEngine);

var engine = new SimulationEngine(lootEngine, checkpointManager, networkSystem, forgeEngine, marketEngine, playerRegistry, guildEngine, escrowEngine, mailboxEngine, rerollEngine, breedingEngine, guildLogisticsEngine, craftingEngine, worldBossEngine, villageManagementEngine, guildWarEngine, legacyStoreEngine, guildLogisticsDepotEngine, guildCombatSimulationEngine, antiCheatTelemetryEngine, pushNotificationTriggerEngine, compliancePurgeEngine, billingVerificationEngine, redisMultiplexer, serviceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>(), guildRaidEngine, equipmentSlotEngine, relationshipEngine, larderEngine, inheritanceEngine, skillTreeEngine, hallOfAncestorsEngine);
networkSystem.RegisterSimulationEngine(engine);
// Modul: for the dev-only world boss window override (FOLKIDLE_DEV_TOOLS=1).
networkSystem.RegisterWorldBossEngine(worldBossEngine);
var timeBankService = new TimeBankService(engine, checkpointManager);

mailboxEngine.StartCleanupCron();
// Modul: UNDER LOCKSTEP THE GAMEPLAY CRONS RUN ON THE TICK (phase 1b,
// docs/design/LOCKSTEP_SIM.md). Their wall-delay loops never start; each one's
// single cycle is registered with its production period and the engine runs
// it on the tick thread, waiting for it. Workers that touch no gameplay
// (telemetry, funnel, push, stat sampler, guild wars) keep their wall loops.
var simCrons = FolkIdle.Server.Domain.Shared.SimLockstep.Conductor != null ? new FolkIdle.Server.Domain.Shared.SimCronPump() : null;
FolkIdle.Server.Domain.Shared.SimLockstep.Crons = simCrons;
int simCronScale = FolkIdle.Server.Domain.Shared.SimLockstep.ResolveCronScale(Environment.GetEnvironmentVariable("FOLKIDLE_SIM_CRON_SCALE"));
if (simCrons == null) liveOpsTickEngine.StartCron();
else simCrons.Register("liveops", LiveOpsTickEngine.CyclePeriodMs, liveOpsTickEngine.RunCycleAsync, runAtStart: true);
pushNotificationTriggerEngine.StartCron();
// Modul: Guild War scoreboard sync. PlayerSessionRegistry is constructed after
// GuildWarEngine, the same ordering problem RegisterSimulationEngine and
// RegisterPlayerSessionRegistry already solve - handed over explicitly here,
// before the cron starts, so the scoreboard loop has somewhere to publish to.
guildWarEngine.RegisterPlayerSessionRegistry(playerRegistry);
guildWarEngine.StartCron();
guildWarSnapshotEngine.StartCron();
guildMatchmakingEngine.StartCron();
guildRaidEngine.StartCron();

var codexSvc = new CodexEngine(serviceProvider, playerRegistry);
var achSvc = new AchievementEngine(serviceProvider, playerRegistry);
var ecoTelemetrySvc = new EcoTelemetryEngine(serviceProvider);
var seasonEraSvc = new SeasonalRotationEngine(serviceProvider);
// Modul: mails a player, once per absence, when their offline earning window
// has run out - and only if they opted in from Settings. Safe to start
// unconditionally: with no mail provider configured the registered IEmailSender
// is the disabled one, which refuses every send, and a refused send is not
// recorded as delivered.
var offlineCapNotifier = new OfflineCapNotifier(serviceProvider);
if (simCrons == null)
{
    codexSvc.StartCron();
    combatLootEngine.StartCron();
    pendingGrantDrainEngine.StartCron();
    achSvc.StartCron();
    seasonEraSvc.StartCron();
}
else
{
    simCrons.Register("codex", 5000 * simCronScale, () => codexSvc.ProcessKillBatchAsync(CancellationToken.None));
    simCrons.Register("loot", CombatLootEngine.CyclePeriodMs * simCronScale, combatLootEngine.RunCycleAsync);
    simCrons.Register("pending-grants", 5000 * simCronScale, pendingGrantDrainEngine.DrainOneCycleAsync);
    simCrons.Register("achievements", 15000 * simCronScale, () => achSvc.SweepOnceAsync(CancellationToken.None));
    simCrons.Register("season-era", 300_000, () => seasonEraSvc.ExecuteEraCheckAsync(CancellationToken.None), runAtStart: true);
}
offlineCapNotifier.StartCron();
ecoTelemetrySvc.StartCron();
redisWriteBehindEngine.StartCron();
// Modul: the new-player funnel (task 39). Producers only enqueue; this drains
// FunnelRecorder.Queue into player_funnel_events. See docs/ops/funnel.sql.
var funnelRecorder = new FunnelRecorder(serviceProvider);
funnelRecorder.StartCron();
// Daily missions: producers call MissionEvents.Record; this drains the queue
// into PlayerMissionCounters (docs/design/CHRONICLE_PASS.md, step 2).
var missionProgressWorker = new MissionProgressWorker(serviceProvider);
missionProgressWorker.StartCron();
// Task 56: ten-minute samples of every online account's lifetime counters.
var statSampler = new StatSampler(serviceProvider, playerRegistry);
statSampler.StartCron();
// Task 54: the level chest, one per five levels. Producers only enqueue.
var villageBuildQueueWorker = new FolkIdle.Server.Domain.Progression.VillageBuildQueueWorker(serviceProvider, villageManagementEngine);
if (simCrons == null) villageBuildQueueWorker.StartCron();
else simCrons.Register("village-builds", FolkIdle.Server.Domain.Progression.VillageBuildQueueWorker.CyclePeriodMs, villageBuildQueueWorker.RunCycleAsync);
var cosmeticGrantEngine = new CosmeticGrantEngine(serviceProvider, playerRegistry);
if (simCrons == null) cosmeticGrantEngine.StartCron();
else simCrons.Register("cosmetic-chests", 1000 * simCronScale, cosmeticGrantEngine.DrainOneCycleAsync);
// The world-first claim is settled in Redis, off the simulation tick - see
// BossFirstClearAnnouncer for why the tick cannot ask the question itself.
FolkIdle.Server.Domain.Combat.BossFirstClearAnnouncer.Redis = redisMultiplexer;

// Announcements name the player rather than their database id - see
// PlayerNameResolver for why the tick-side callers read a cache instead.
FolkIdle.Server.Engine.PlayerNameResolver.ContextFactory =
    serviceProvider.GetRequiredService<IDbContextFactory<FolkIdleDbContext>>();

if (simCrons == null)
{
    leaderboardCronEngine.StartCron();
    leaderboardPayoutEngine.StartCron();
}
else
{
    simCrons.Register("leaderboards", LeaderboardCronEngine.CyclePeriodMs, leaderboardCronEngine.RunCycleAsync, runAtStart: true);
    simCrons.Register("leaderboard-payout", LeaderboardPayoutEngine.CyclePeriodMs, () => leaderboardPayoutEngine.PayCurrentWeekAsync(FolkIdle.Server.GameClock.UtcNow), runAtStart: true);
    Console.WriteLine($"[SimCronPump] LOCKSTEP: {simCrons.Count} gameplay crons run on the tick; codex/loot/grants/achievements/chests at {simCronScale}x their production period (FOLKIDLE_SIM_CRON_SCALE).");
}

AppDomain.CurrentDomain.ProcessExit += (s, e) => 
{
    Console.WriteLine("Shutting down engine securely...");
    GlobalEngineState.IsShuttingDown = true;
    engine.ShutdownGracefully();
    // The tick has stopped, so nothing new joins the loot queues: write them.
    combatLootEngine.DrainForShutdownAsync(TimeSpan.FromSeconds(10)).GetAwaiter().GetResult();
    redisWriteBehindEngine.StopAndFlushAsync().GetAwaiter().GetResult();
    networkSystem.Stop();
};

System.Runtime.InteropServices.PosixSignalRegistration.Create(System.Runtime.InteropServices.PosixSignal.SIGTERM, (ctx) =>
{
    Console.WriteLine("SIGTERM trapped...");
    ctx.Cancel = true; // Prevent default termination
    GlobalEngineState.IsShuttingDown = true;
    engine.ShutdownGracefully();
    // The tick has stopped, so nothing new joins the loot queues: write them.
    combatLootEngine.DrainForShutdownAsync(TimeSpan.FromSeconds(10)).GetAwaiter().GetResult();
    redisWriteBehindEngine.StopAndFlushAsync().GetAwaiter().GetResult();
    networkSystem.Stop();
    Environment.Exit(0);
});

Console.CancelKeyPress += (s, e) =>
{
    Console.WriteLine("Termination requested...");
    e.Cancel = true;
    GlobalEngineState.IsShuttingDown = true;
    engine.ShutdownGracefully();
    // The tick has stopped, so nothing new joins the loot queues: write them.
    combatLootEngine.DrainForShutdownAsync(TimeSpan.FromSeconds(10)).GetAwaiter().GetResult();
    redisWriteBehindEngine.StopAndFlushAsync().GetAwaiter().GetResult();
    networkSystem.Stop();
    Environment.Exit(0);
};

var cts = new CancellationTokenSource();
TelemetryStreamer.StartConsumerAsync(cts.Token);

bool isBenchmarking = Environment.GetEnvironmentVariable("RUN_BENCHMARK") == "true";

if (isBenchmarking)
{
    Console.WriteLine("Initializing Benchmark Mode...");
    GlobalEngineState.IsColdBootRecoveryComplete = true; // Skip recovery in benchmark.
    FolkIdle.Server.Benchmark.EngineStressTester.SetupVirtualSessions(engine);
    engine.Start();
}
else
{
    // Modul: R8. Before cold recovery and before the gateway: an account a
    // restored backup brought back is erased again before anyone can reach
    // it, and before its Redis session could be rebuilt.
    await erasureJournalSweeper.RunAtStartupAsync();
    erasureJournalSweeper.StartHourly(cts.Token);

    // Modul: NO SESSION IS REBUILT AT BOOT (2026-12-22). This used to load
    // every account ever registered and queue its id where nothing read it, so
    // each deploy stayed down longer as accounts were added. A login loads its
    // own state.
    GlobalEngineState.IsColdBootRecoveryComplete = true;

    networkSystem.Start();
    engine.Start();
}

Console.WriteLine("Engine started. Press Ctrl+C to exit.");

while (engine.IsRunning)
{
    Thread.Sleep(1000);
}

// checkpointManager.FlushAllGracefully(); // Handled by ShutdownGracefully
Console.WriteLine("FolkIdle Server shutdown complete.");
