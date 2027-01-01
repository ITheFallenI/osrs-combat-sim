<img src="assets/icon.svg" width="64" height="64" alt="">

# OSRS Combat Sim (RuneLite Desktop Shell)

A standalone desktop Old School RuneScape combat practice simulator wrapped in an authentic RuneLite dark window shell (Electron + Chromium WebGL 2), with a custom Fortis Colosseum / Inferno Scenario Builder and direct read-only RuneLite profile & Inventory Setups syncing.

Based on [Scim.GG](https://github.com/scimgg/scimgg), an open-source OSRS combat simulator (MIT), with UI layout, color palette, and chrome icons derived from [RuneLite](https://github.com/runelite/runelite) (BSD-2-Clause).

![RuneLite Combat Sim running a custom Fortis Colosseum 3-second countdown scenario](assets/screenshots/colosseum-countdown.png)

## Download (Windows)

Grab the latest standalone portable `.exe` from **[GitHub Releases](https://github.com/ITheFallenI/osrs-combat-sim/releases/latest)** (`RuneLite-Combat-Sim-Portable.exe`).

- **Cache-free public release:** The GitHub Release `.exe` ships **zero Jagex game assets** (`0` cache, sprite, font, or item-icon files in `app.asar`).
- **One-time automatic setup on first launch:** Opens a RuneLite setup screen that downloads the pinned OpenRS2 OSRS cache (`2772`, ~203 MB) and RuneLite HD healthbars directly to your machine, verifies SHA-256 checksums, extracts sprites & pixel fonts, trims the 3D combat cache to ~17 MB inside `%APPDATA%\scimgg\runtime-assets\`, and deletes the temporary zip. Item icons cache automatically on demand from RuneLite's icon CDN. Future launches open straight into the simulator.
- **Automatic updates for portable `.exe`:** On startup (enabled by default; configurable in **Info → Updates**), the app checks GitHub Releases, downloads and SHA-256-verifies any newer portable `.exe` in the background, and either restarts immediately via the titlebar **Update** button or silently swaps in the new `.exe` when you close the app — keeping your `%APPDATA%\scimgg` cache, hotkeys, and tile markers intact.
- **SmartScreen notice:** Because the portable `.exe` is unsigned, Windows SmartScreen may prompt on first run — click **More info → Run anyway**.

## Features

- **Authentic RuneLite window chrome & collapsible sidebar:**
  - Custom `#1e1e1e` dark titlebar with RuneLite icon, screenshot button, sidebar toggle, always-on-top pin, and Windows caption controls.
  - Exact `31px` icon tab strip (`#dc8a00` active orange stripe) + `242px` (`225px` panel + `17px` scrollbar) dark panel (`#282828`), toggled with `Ctrl+F11` (sidebar) and `Ctrl+F12` (panel).
  - Docked simulator tabs (Configuration/Plugins, Boss Encounters, Scenario Builder, Practice & Actions, Debug, Inventory Setups & Hotkeys, Replays, RuneLite & Simulator Settings, and Info) replacing Scim.GG's floating top bar, with all death/victory/pause modals framed cleanly inside the gameplay pane.
- **Dedicated Debug tab (God Mode & Practice Aids):**
  - One-click **God Mode (Infinite HP)** toggle with green header badge, plus **Infinite Prayer**, **Infinite Special Attack**, **Infinite Run Energy**, **100% NPC Hit Off-Prayer** (forces off-prayer NPC melee/ranged/magic attacks to bypass accuracy and deal ≥1 red damage so missed flicks never hide behind `0` block splats), right-click **Instant kill** / **Despawn** on any live combat mob, and **All On / All Off** shortcuts (applies live mid-fight or per-boss from the Lobby).
  - Live `Tick`, `Tile`, `HP`, and `Prayer` stats, **Pause / Resume**, **Restart (`Ctrl+R`)**, game speed presets (`0.5×`–`2×`), encounter trigger buttons, debug overlays (`Tile Coordinates`, `NPC Clickboxes`, `Tick Timing`, `FPS`, `Sound Debug`, `Camera Debug`, `Modifier Keys`, and active encounter debug flags), and **Cache Explorer**.
- **Fortis Colosseum & Inferno Scenario Builder + 15 Hard-Spawn Presets:**
  - Interactive `los.colosim.com`-style placement grid with OSRS Wiki monster & player portraits, live Line-of-Sight preview, pillar toggles, per-mob spawn delays (`±1` steppers + `T+0 / +3 / +6 / +66` presets), optional `T+66` gate reinforcements, Uncharged plus pre-charged Range-first / Mage-first Manticore palette cards (with all 3 orbs preloaded from tick 0), and an Inspector toggle to switch any Manticore between pre-charged and uncharged fixed-order starts.
  - **15 curated Fortis Colosseum Hard-Spawn Presets** (`Double South`, `Triple South W6`, `Wave 10–11 Max Pressure`, `Dynamic Duo Double South`, `NW Pillar Stacks`, `Dual Manticore Pair-Delay`, and `Red Flag Minotaur + South Stack`) include the **Pull the Minotaur** drill. Open **Esc → Colosseum Solver** or **Scenario Builder → Solver** to compare the current layout. This is built into the simulator.
  - **Full room** starts with the Waves Max (Shadow) preset, level 99 stats, prepot, finite HP and unlimited prayer and run energy. The solver tests pillar approaches, short and long straight Ctrl-click walks behind pillar cover while fighting the Fremenniks, gear switches, target orders, destacks, peeks, and sidesteps. Attacks, projectiles, deaths, healing and reinforcements use the same combat engine as practice. A clear requires reaching the end of the custom wave alive.
  - **Best solve** prioritizes clears, safety and speed. **Least effort** looks for easier fights at the same risk. It tries rotating pillars and fighting one side of a stack to cut back-to-back prayer switches. **Lowest effort** appears when taking a hit in the sample makes the fight substantially simpler. **Compare routes** includes deaths and attempts that reached the 600-tick limit. The solver excludes routes that roll a random NPC step, even if the step was blocked.
  - Use **Kill order** to jump to a lethal hit. **Watch in 3D** replaces the current run with a paused replay of the selected plan. Step through movement, attack clicks, equipment and prayers, then return with **Back to solver**. **Play Scenario** starts manual practice with your own setup and fresh rolls. Read the Manticore orbs and adjust to actual kills and reinforcements.
  - Select a fixed tick count for a movement-only drill with custom range, optional warband, **Try move** and **Undo move**. **Next stack after a kill** removes a chosen target and resets timers in these drills only. The builder falls back to the opener drill until item stats are loaded.
  - **Authentic wave-start spawn timing (`T0` fidelity):** Both presets and custom layouts anchor `T0` on tick 1 (opening a full 600 ms tick window on `GO` so reacting on `GO` lands cleanly on `T0`), sort NPCs in authentic `COLOSSEUM_INITIAL_TURN_ORDER` (Warband → Manticore → Shaman → Javelin → Shockwave → Jaguar → Minotaur), use real `WARBAND_SLOT_OFFSETS`, respect `add+1` walk-in / `add+2` Warband movement / `add+3` spawn lockout / Manticore spotting-charging-throwing + 5-tick pair delay, and spawn `T0+66` gate reinforcements on schedule.
  - Drag-and-drop repositioning for mobs and player, Move/Select tool (`V`) with arrow-key nudging, in-place Manticore orb cycling (`R`), duplicate (`D`), erase/right-click delete, 50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), saveable scenario presets, shareable scenario codes, and **Play (3s Countdown)** so every mob spawns visible and frozen for a full 5-tick (`3.0s`) countdown before action starts.
- **Real-Time Live Colosseum Modifier Editor:**
  - Toggle or change any of the 13 simulated Colosseum modifiers (`Bees!`, `Blasphemy`, `Doom`, `Dynamic Duo`, `Frailty`, `Myopia`, `Quartet`, `Red Flag`, `Reentry`, `Relentless`, `Solarflare`, `Totemic`, `Volatility`) **live mid-fight without restarting** — available in both the **Practice** and **Scenario Builder** sidebar tabs across Waves 1–11, Custom Scenarios/Presets, and Sol Heredit (Wave 12).
  - Live updates apply immediately: Frailty max HP (`99 → 90/80/60`), Myopia attack range, Doom stack cap + **Reset Doom** button, Blasphemy drain, live Solarflare orb spawning/tier switching/despawning, live Bee swarm count changes, live Relentless updates on living NPCs & Sol, live Red Flag Minotaur switching (`12812 ↔ 12813`), and live Quartet warbander spawning on Sol. Also attaches saved modifiers directly to custom scenarios.
- **Direct RuneLite Inventory Setups panel + JSON import:**
  - Reads your saved RuneLite Inventory Setups directly (read-only) from `~/.runelite/profiles2` (`inventorysetups.setupsV3_*`) and mirrors RuneLite's Inventory Setups plugin layout (4×7 inventory grid, 4-slot rune pouch, quiver, 3×5 equipment diamond, spellbook, stack quantities, and notes).
  - Supports pasting RuneLite Inventory Setups JSON exports and **1-click live equipping** of worn gear, 28-slot inventory, rune pouch, ammo/quiver, blowpipe darts, and spellbook.
- **Read-only RuneLite profile sync:**
  - Automatically detects local profiles in `~/.runelite/profiles2` (or any `.properties` file you choose) and imports window size/bounds, resize mode, sidebar side, lock window size, opacity, always-on-top, hotkeys (`sidebarToggleKey`, `panelToggleKey`, `dragHotkey`, WASD camera, Escape, F1–F12 remaps), Stretched Mode scaling, FPS cap/overlay, Animation Smoothing, Tile Indicators, Entity Hider, Anti-Drag, Camera, Status Bars, Prayer, Metronome, and Inventory Tags.
- **Dynamic Line of Sight & 10 RuneLite Plugin Hub plugins:**
  - **Dynamic Line of Sight** (`Maximuis94`): Weapon-, attack-style-, spell-, and Colosseum **Myopia**-aware player line of sight with crisp terrain-following perimeter boundaries, hovered NPC/tile LoS inspection, and optional combined NPC LoS.
  - **10 Plugin Hub additions** in **Configuration (Plugins)** (opt-in, default off): **Boss Health Indicators**, **Consumable Cooldowns**, **Sol Survivor** *(Colosseum: wave tick counter, `T+66` reinforcement countdown, Doom stacks, and off-prayer mistake counter)*, **Monster Health Percentage** (+ Monster Menu HP), **Path Marker**, **Quick Prayer Preview**, **Radius Markers**, **Spec Regen Timer**, **Spell Reminder** (Thrall, Death Charge, Mark of Darkness), and **Target True Tile**.
- **Desktop ergonomics & input fixes:**
  - `Esc` opens an in-game pause/lobby menu (Resume, Retry/Restart, Return to Lobby, Switch Encounter, Scenario Builder, Inventory Setups, Settings, Shortcuts, Exit) after closing any active modal or search.
  - `Alt+F4` reliably closes the desktop app instead of being intercepted by the `F4` Equipment tab keybind.
  - Authentic OSRS `34×34` prayer clickboxes (preserving the live client's `3px` inter-slot gutters), plus Prayer Reordering tab-switch, same-cell drag click, and focus-theft fixes.

## Screenshots

### Fortis Colosseum Hard-Spawn Presets & Scenario Builder
![Fortis Colosseum Scenario Builder with curated Hard-Spawn Presets, OSRS Wiki monster portraits, and live Line of Sight](assets/screenshots/scenario-builder.png)

### Real-Time Live Colosseum Modifier Editor
![Live Colosseum Modifier Editor updating Frailty III, Solarflare III, Bees! II, and Doom II in real time during Fortis Colosseum](assets/screenshots/live-modifiers.png)

### RuneLite Inventory Setups Panel
![RuneLite Inventory Setups panel synced from local RuneLite profile and equipped live](assets/screenshots/inventory-setups.png)

### Docked RuneLite Configuration & Plugins
![RuneLite window with docked Configuration plugins sidebar in the 3D practice lobby](assets/screenshots/runelite-plugins.png)

## Changes from Upstream Scim.GG

This repository builds on upstream [Scim.GG](https://github.com/scimgg/scimgg) (`UPSTREAM_SCIMGG_README.md`) with the following additions and fixes:

### 1. Electron Desktop App & Authentic RuneLite Window Shell
- **Electron host (`electron/main.cjs`, `electron/preload.cjs`, `scripts/electron-start.mjs`, `scripts/electron-dev.mjs`):** Serves the built app via a custom `runelite-sim://app` protocol with persistent storage under `%APPDATA%\scimgg`, multi-size Windows icon (`electron/icon.ico`), and `electron-builder` packaging for both local self-contained builds (`npm run dist:win`) and **cache-free public GitHub Release builds** (`npm run dist:win:public`, `electron-builder.public.json`, `scripts/build-cachefree-release.mts`).
- **First-launch cache-free runtime setup (`electron/setup.html`, `scripts/runtime/runtimeSetup.ts`, `scripts/runtime/runtimeSetupWorker.ts`, `scripts/runtime/pngCodec.ts`):** Isolated Electron `utilityProcess` worker with pure-JS PNG/APNG encoding (zero `sharp`/LGPL runtime dependencies) that downloads and SHA-256-verifies OpenRS2 Cache `2772` and RuneLite HD healthbars, extracts 1,740 sprites & click crosses, generates the 5 pixel TTF fonts, bakes the Inferno arena map, packs the trimmed `cache.pack`, deletes the temporary zip, and mirrors item icons on demand into `%APPDATA%\scimgg\runtime-assets\`. Includes an automated ASAR audit verifying zero Jagex assets are packaged.
- **RuneLite chrome & docked sidebar (`src/components/RuneLiteShell/`):** Custom `#1e1e1e` titlebar (RuneLite icon, screenshot capture, sidebar toggle, always-on-top pin, minimize/maximize/close) and collapsible `#282828` sidebar (`31px` icon strip with `#dc8a00` active indicator + `242px` panel, toggled with `Ctrl+F11` / `Ctrl+F12`). Replaces Scim.GG's floating top launcher bar with docked sidebar tabs (Configuration/Plugins, Encounters, Scenario Builder, Practice & Actions, Debug, Inventory Setups & Hotkeys, Replays, RuneLite & Settings, and Info).
- **Gameplay-framed modals:** Constrained portaled overlays (`DeathModal`, `VictoryModal`, `EscapeMenuModal`, `ScenarioBuilderModal`, etc.) to the gameplay viewport inset (`html.rl-shell-active`) so the RuneLite titlebar and sidebar stay visible and interactive on death/pause screens.

### 2. Read-Only RuneLite Profile Sync & Inventory Setups Panel
- **Local RuneLite profile reader (`electron/runeliteProfile.cjs`, `src/runelite/applyRuneliteProfile.ts`, `src/runelite/useRuneliteShellSettings.ts`):** Automatically discovers `~/.runelite/profiles2` (or any chosen `.properties` file) read-only and imports window bounds, game size & resize mode, sidebar side, lock window size, contain-in-screen, opacity, always-on-top, hotkeys (`sidebarToggleKey`, `panelToggleKey`, `dragHotkey`, WASD camera, Escape, F1–F12 remaps), Stretched Mode scaling, FPS overlay/cap, Animation Smoothing, Tile Indicators, Entity Hider, Anti-Drag, Camera, Status Bars, Prayer, Metronome, and Inventory Tags. First-launch sync runs once and preserves manual overrides across restarts.
- **RuneLite Inventory Setups panel (`src/components/RuneLiteShell/InventorySetupsPanel.tsx`, `src/runelite/inventorySetups.ts`):** Reads saved RuneLite v3 setups (`inventorysetups.setupsV3_*` in `setupsOrderV3_` order) directly from your active profile and supports pasting RuneLite Inventory Setups JSON exports. Mirrors the RuneLite plugin UI (4×7 inventory, 4-slot rune pouch, quiver, 3×5 equipment diamond, spellbook, yellow stack counts, notes) with 1-click live equipping of worn gear, inventory, rune pouch, ammo/quiver, blowpipe darts, and spellbook (with automatic `static.runelite.net` icon fallback for non-combat items).

### 3. Fortis Colosseum & Inferno Scenario Builder, Hard-Spawn Presets & Live Modifiers
- **Custom scenario engine (`src/scenario/customScenario.ts`, `src/scenario/colosseumPresets.ts`, `src/encounters/colosseum/waves/ColosseumWaveRun.ts`, `src/encounters/solHeredit/SolHereditEncounter.ts`, `src/encounters/inferno/InfernoEncounter.ts`, `src/encounters/modules.ts`):** Supports arbitrary player + mob tile placement, destroyed/standing pillar states, uncharged Manticore modes (`Random`, `Range → Mage → Melee`, `Mage → Range → Melee`) plus opt-in pre-charged modes, per-placement `spawnDelayTicks` (`±1` steppers + presets), optional `T0+66` gate reinforcements, saved scenario modifiers, live-fight snapshotting, shareable scenario codes, and full 5-tick (`3.0s`) fight-start countdowns (`5 · 4 · 3 · 2 · 1 · GO`, with a full 600 ms input interval on `GO` so reacting on `GO` lands on `T0`) with authentic `T0 = 1` spawn timing, `COLOSSEUM_INITIAL_TURN_ORDER`, real `WARBAND_SLOT_OFFSETS`, and Manticore `add+3` spawn lockout + 5-tick pair delay.
- **15 Curated Fortis Colosseum Hard-Spawn Presets (`src/scenario/colosseumPresets.ts`):** Verified against pillar collision and authentic wave timing across Double South combinations (`Jav+Mant`, `Mant+Jav`, `Mant+Shock`, `2× Mant`, `Jav+Shock`, `Sham+Mant`), Triple South W6, Wave 10–11 Max Pressure & Dynamic Duo Double South, NW Pillar Stacks including Pull the Minotaur, Dual Manticore pair-delay drill, and Red Flag Minotaur + South Stack.
- **Real-Time Live Modifier Editor (`src/components/RuneLiteShell/LiveColosseumModifiersCard.tsx`, `src/encounters/colosseum/modifiers/rules.ts`, `waveModifiers.ts`, `src/encounters/solHeredit/modifierEffects.ts`, `SolWaveDirector.ts`):** Adds replay-safe `set-live-modifiers` and `reset-doom` commands so all 13 simulated Colosseum modifiers can be toggled or changed live mid-fight (Waves 1–11, Custom Scenarios/Presets, and Sol Heredit) without restarting, synchronizing Frailty/Myopia/Doom/Blasphemy rules, Solarflare orbs, Bee swarms, Totemic, Relentless on living mobs/Sol, Red Flag Minotaur routing (`12812 ↔ 12813`), and Sol's Quartet warbander in real time.
- **Interactive placement UI (`src/components/ScenarioBuilder/ScenarioBuilderModal.tsx`, `ScenarioSidebarPanel.tsx`, `public/assets/scenario-npcs/`):** `los.colosim.com`-style arena grid featuring OSRS Wiki monster & player portraits, live Line-of-Sight preview, drag-and-drop repositioning (with origin ghost and valid/invalid preview), Move/Select tool (`V`), selection inspector with arrow-key nudging and per-mob spawn delay controls (`+0/+3/+6/+66` + grid badges), `T+66` reinforcements selector, tabbed Hard Presets browser with difficulty tags and tactical tips, in-place Manticore orb cycling (`R`), duplicate (`D`), erase/right-click delete, 50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), and saved presets.
- **Tick-0 custom-scenario stability fix:** Fixed tick-0 actor despawn and occupancy cleanup in `InfernoEncounter` and `SolHereditEncounter` (preventing duplicate-pillar crashes when launching custom scenarios from the Lobby) and ensured normal Lobby/Encounter entry clears leftover custom-scenario state.

### 4. Desktop Ergonomics, Escape Menu & Prayer Input Fixes
- **Escape pause/game menu (`src/components/RuneLiteShell/EscapeMenuModal.tsx`):** Pressing `Esc` closes any open modal/search/replay/armed spell first; when none is open, toggles a gameplay-framed pause menu (auto-pausing mid-fight) with Resume, Retry/Restart (`Ctrl+R`), Return to Lobby, Switch Encounter (`Ctrl+K`), Scenario Builder, Inventory Setups, RuneLite & Settings, Shortcuts, and Exit (`Alt+F4`).
- **`Alt+F4` desktop exit (`electron/main.cjs`, `src/hooks/useGamePanelShortcuts.ts`):** Guarded F-key tab shortcuts against `Alt`/`Ctrl`/`Meta` modifiers so `F4` (Equipment) no longer swallows `Alt+F4`, and added a main-process `before-input-event` handler (plus `will-prevent-unload`) so `Alt+F4` cleanly closes the app even mid-fight.
- **Prayer input & Prayer Reordering fixes (`src/components/GamePanel/PrayerContent.tsx`):** Preserves the live OSRS client's authentic `34×34` prayer buttons on a `37px` pitch (matching the real game's `3px` inter-slot gutters), prevents focus theft on prayer `mousedown`, normalizes left-click via `pressedMouseButton(e)`, and fixes dropped clicks in Prayer Reordering mode on F-key tab-switch unmount and same-cell drag release (see [scimgg/scimgg#208](https://github.com/scimgg/scimgg/issues/208)).

### 5. Automated Test Coverage Added
- Added and expanded integration & unit test suites covering full `<App runeliteShell />` lifecycles (`RuneLiteAppIntegration.test.tsx`), RuneLite shell & Escape menu (`RuneLiteShell.test.tsx`), profile & v3 Inventory Setups parsing/equipping (`runeliteProfile.test.ts`, `inventorySetups.test.tsx`), Colosseum & Inferno custom scenario engine + builder interactions (`customScenario.test.tsx`), `Alt+F4` modifier guard (`useGamePanelShortcuts.test.ts`), and Protect from Melee clickbox / reorder-mode commit behavior (`GamePanel.test.tsx`).

## Running & Building

Requires **Node.js >= 22.13**. Game cache data, interface sprites, fonts, healthbars, and item icons are not committed to this repository; `npm run setup` downloads and generates them locally into git-ignored directories.

```bash
npm ci
npm run setup
npm run build
npm run desktop
```

### Development

- **Electron desktop window with live hot-reload:**
  ```bash
  npm run desktop:dev
  ```
- **Web dev mode (with RuneLite shell in the browser):**
  ```bash
  npm run dev
  ```

### Building Standalone Windows Executables

- **Cache-free public release build (for GitHub Releases — bundles zero Jagex assets):**
  ```bash
  npm run dist:win:public
  ```
  Outputs to `release-public/` (git-ignored) and runs an automatic `app.asar` audit confirming zero Jagex cache, sprite, font, or item-icon files are packaged:
  - `release-public/RuneLite-Combat-Sim-Portable.exe` — single-file cache-free portable executable (runs first-launch setup automatically)
  - `release-public/win-unpacked/RuneLite Combat Sim.exe` — unpacked cache-free folder

- **Self-contained local build (bundles local `npm run setup` assets for private offline use):**
  ```bash
  npm run dist:win
  ```
  Outputs to `release/` (git-ignored):
  - `release/RuneLite-Combat-Sim-Portable.exe` — single-file portable executable
  - `release/win-unpacked/RuneLite Combat Sim.exe` — unpacked executable folder

User settings, hotkeys, tile markers, runtime assets, and saved scenarios persist in `%APPDATA%\scimgg` across rebuilds and when moving the portable `.exe`.

## Verification

```bash
npm run typecheck
npm run lint
npm run check:licenses
npm test
```

## Attribution & Licensing

- **Scim.GG:** Based on [Scim.GG](https://github.com/scimgg/scimgg) (MIT License; see [LICENSE](./LICENSE) and [UPSTREAM_SCIMGG_README.md](./UPSTREAM_SCIMGG_README.md)).
- **RuneLite:** UI color scheme, layout constants, and chrome/sidebar icons from [RuneLite](https://github.com/runelite/runelite) (BSD-2-Clause).
- **OSRS Wiki data & portraits:** Derived data and Scenario Builder portrait thumbnails licensed under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/).
- **Game content:** Downloaded locally via `npm run setup`; RuneScape and Old School RuneScape are trademarks of Jagex Ltd. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for complete third-party notices and license terms.
