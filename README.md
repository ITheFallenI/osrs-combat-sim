<img src="assets/icon.svg" width="64" height="64" alt="">

# OSRS Combat Sim (RuneLite Desktop Shell)

A standalone desktop Old School RuneScape combat practice simulator wrapped in an authentic RuneLite dark window shell (Electron + Chromium WebGL 2), with a custom Fortis Colosseum / Inferno Scenario Builder and direct read-only RuneLite profile & Inventory Setups syncing.

Based on [Scim.GG](https://github.com/scimgg/scimgg), an open-source OSRS combat simulator (MIT), with UI layout, color palette, and chrome icons derived from [RuneLite](https://github.com/runelite/runelite) (BSD-2-Clause).

![RuneLite Combat Sim running a custom Fortis Colosseum 3-second countdown scenario](assets/screenshots/colosseum-countdown.png)

## Features

- **Authentic RuneLite window chrome & collapsible sidebar:**
  - Custom `#1e1e1e` dark titlebar with RuneLite icon, screenshot button, sidebar toggle, always-on-top pin, and Windows caption controls.
  - Exact `31px` icon tab strip (`#dc8a00` active orange stripe) + `242px` (`225px` panel + `17px` scrollbar) dark panel (`#282828`), toggled with `Ctrl+F11` (sidebar) and `Ctrl+F12` (panel).
  - Docked simulator tabs (Configuration/Plugins, Boss Encounters, Scenario Builder, Inventory Setups & Hotkeys, Practice & Actions, Replays, RuneLite & Simulator Settings, and Info) replacing Scim.GG's floating top bar, with all death/victory/pause modals framed cleanly inside the gameplay pane.
- **Fortis Colosseum & Inferno Scenario Builder:**
  - Interactive `los.colosim.com`-style placement grid with OSRS Wiki monster & player portraits, live Line-of-Sight preview, pillar toggles, and pre-charged 3-orb Manticore modes.
  - Drag-and-drop repositioning for mobs and player, Move/Select tool (`V`) with arrow-key nudging, in-place Manticore orb cycling (`R`), duplicate (`D`), erase/right-click delete, 50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), saveable scenario presets, shareable scenario codes, and **Play (3s Countdown)** so every mob spawns visible and frozen for a full 5-tick (`3.0s`) countdown before action starts.
- **Direct RuneLite Inventory Setups panel + JSON import:**
  - Reads your saved RuneLite Inventory Setups directly (read-only) from `~/.runelite/profiles2` (`inventorysetups.setupsV3_*`) and mirrors RuneLite's Inventory Setups plugin layout (4×7 inventory grid, 4-slot rune pouch, quiver, 3×5 equipment diamond, spellbook, stack quantities, and notes).
  - Supports pasting RuneLite Inventory Setups JSON exports and **1-click live equipping** of worn gear, 28-slot inventory, rune pouch, ammo/quiver, blowpipe darts, and spellbook.
- **Read-only RuneLite profile sync:**
  - Automatically detects local profiles in `~/.runelite/profiles2` (or any `.properties` file you choose) and imports window size/bounds, resize mode, sidebar side, lock window size, opacity, always-on-top, hotkeys (`sidebarToggleKey`, `panelToggleKey`, `dragHotkey`, WASD camera, Escape, F1–F12 remaps), Stretched Mode scaling, FPS cap/overlay, Animation Smoothing, Tile Indicators, Entity Hider, Anti-Drag, Camera, Status Bars, Prayer, Metronome, and Inventory Tags.
- **Desktop ergonomics & input fixes:**
  - `Esc` opens an in-game pause/lobby menu (Resume, Retry/Restart, Return to Lobby, Switch Encounter, Scenario Builder, Inventory Setups, Settings, Shortcuts, Exit) after closing any active modal or search.
  - `Alt+F4` reliably closes the desktop app instead of being intercepted by the `F4` Equipment tab keybind.
  - Seamless `37×37` prayer clickboxes eliminating the inter-slot dead gutters around Protect from Melee / Missiles / Magic, plus Prayer Reordering tab-switch and same-cell drag click fixes.

## Screenshots

### Fortis Colosseum & Inferno Scenario Builder
![Fortis Colosseum Scenario Builder with OSRS Wiki monster portraits and live Line of Sight](assets/screenshots/scenario-builder.png)

### RuneLite Inventory Setups Panel
![RuneLite Inventory Setups panel synced from local RuneLite profile and equipped live](assets/screenshots/inventory-setups.png)

### Docked RuneLite Configuration & Plugins
![RuneLite window with docked Configuration plugins sidebar in the 3D practice lobby](assets/screenshots/runelite-plugins.png)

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

```bash
npm run dist:win
```

Outputs self-contained Windows x64 builds into `release/` (git-ignored):
- `release/RuneLite-Combat-Sim-Portable.exe` — single-file portable executable
- `release/win-unpacked/RuneLite Combat Sim.exe` — unpacked executable folder

User settings, hotkeys, tile markers, and saved scenarios persist in `%APPDATA%\scimgg` across rebuilds and when moving the portable `.exe`.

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
