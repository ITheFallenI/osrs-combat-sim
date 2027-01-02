<img src="assets/icon.svg" width="64" height="64" alt="">

# OSRS Combat Sim (RuneLite Desktop Shell)

A standalone Windows desktop Old School RuneScape combat practice simulator in an authentic RuneLite dark shell (Electron + Chromium WebGL 2), built on [Scim.GG](https://github.com/scimgg/scimgg) (MIT) with chrome derived from [RuneLite](https://github.com/runelite/runelite) (BSD-2-Clause).

![RuneLite Combat Sim running a custom Fortis Colosseum 3-second countdown scenario](assets/screenshots/colosseum-countdown.png)

## Download (Windows)

Grab **`RuneLite-Combat-Sim-Portable.exe`** from **[GitHub Releases](https://github.com/ITheFallenI/osrs-combat-sim/releases/latest)**.

- **Cache-free first-launch setup:** The GitHub Release `.exe` ships zero Jagex assets; on first run it downloads and SHA-256-verifies OpenRS2 cache `2772` (~203 MB) + RuneLite healthbars and trims the 3D cache into `%APPDATA%\scimgg\runtime-assets\`.
- **Background auto-updates:** Checks GitHub Releases on launch (toggleable in **Info -> Updates**), downloads SHA-256-verified `.exe` updates, and swaps cleanly on restart or exit while preserving your cache, hotkeys, and markers.
- **SmartScreen:** Because the portable `.exe` is unsigned, click **More info -> Run anyway** if Windows prompts on first launch.

## Features

- **RuneLite Shell & Categorized Plugins:** Authentic dark `#1e1e1e` titlebar, screenshot/pin controls, `Ctrl+F11` / `Ctrl+F12` collapsible sidebar, gameplay-framed modals, and collapsible plugin sections (**Encounter**, **Combat & Timers**, **Prayer & HUD**, **Tiles, LoS & Entities**, **Controls & Camera**, **Developer**).
- **Fortis Colosseum Solver & Precomputed Cache:** Built-in wave auto-solver (**Best solve**, **Least effort**, **Lowest effort**, Minotaur pulls, and movement drills) with 3D solve playback and a compact precomputed + IndexedDB cache for instant opens across 15 presets and common stacks.
- **Custom Scenario Builder:** Interactive tile grid (`los.colosim.com` style) with OSRS Wiki portraits, live LoS, pillar toggles, Manticore pre-charged/uncharged orb modes, `T0` + delay steppers (`+0/+3/+6/+66`), 3s fight-start countdown, Undo/Redo, saveable presets, and shareable codes.
- **Live Colosseum Modifiers & Practice Debug Aids:** Toggle all 13 simulated Colosseum modifiers mid-fight without restarting; use **God Mode**, Infinite Prayer/Spec/Run, **100% NPC Hit Off-Prayer**, right-click **Instant kill / Despawn**, speed presets (`0.5x`-`2x`), and **Cache Explorer**.
- **RuneLite Profile & Inventory Setups Sync:** Read-only sync of local `~/.runelite/profiles2` window bounds, hotkeys, plugin settings, and v3 Inventory Setups (4x7 inventory, pouch, quiver, gear diamond, 1-click equip + JSON import).
- **Plugin Hub Additions & Input Fixes:** Includes Dynamic Line of Sight (`Maximuis94`), **Sol Survivor**, **Boss Health Indicators**, **Consumable Cooldowns**, **Monster HP %**, **Path Marker**, **Radius Markers**, **Spec Regen Timer**, **Spell Reminder**, **Quick Prayer Preview**, **Target True Tile**, `Esc` pause menu, `Alt+F4` exit fix, and authentic `3px` prayer slot gutters.

## Screenshots

<details>
<summary>Show interface screenshots (Scenario Builder, Live Modifiers, Inventory Setups, Plugins)</summary>

![Fortis Colosseum Scenario Builder with Hard-Spawn Presets and live LoS](assets/screenshots/scenario-builder.png)

![Real-Time Live Colosseum Modifier Editor](assets/screenshots/live-modifiers.png)

![RuneLite Inventory Setups Panel](assets/screenshots/inventory-setups.png)

![Docked RuneLite Configuration and Plugins](assets/screenshots/runelite-plugins.png)

</details>

## Building & Verification

Requires **Node.js >= 22.13**. Game assets are downloaded locally on setup (`npm run setup`).

```bash
npm ci
npm run setup          # Download & trim local OSRS assets (git-ignored)
npm run dev            # Browser dev server (+ RuneLite shell / /ui-harness.html)
npm run desktop:dev    # Electron desktop window with hot reload
npm run dist:win:public # Cache-free portable .exe -> release-public/ (with ASAR audit)
npm run dist:win       # Self-contained local portable .exe -> release/
```

Checks and cache regeneration:

```bash
npm run solver:cache   # Refresh precomputed Colosseum solver pack after solver/NPC edits
npm run typecheck
npm run lint
npm run check:licenses
npm test
```

## Attribution & Licensing

- **Scim.GG:** Built on [Scim.GG](https://github.com/scimgg/scimgg) (MIT; see [LICENSE](./LICENSE) and [UPSTREAM_SCIMGG_README.md](./UPSTREAM_SCIMGG_README.md)).
- **RuneLite:** Shell theme tokens, chrome icons, and layout constants from [RuneLite](https://github.com/runelite/runelite) (BSD-2-Clause).
- **OSRS Wiki:** Monster & boss portraits licensed under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/).
- **Game content:** Downloaded locally via `npm run setup`; Old School RuneScape is a trademark of Jagex Ltd. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
