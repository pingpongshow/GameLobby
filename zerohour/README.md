# Zero Hour on Game Night

**Command & Conquer Generals: Zero Hour**, running in the browser from your own server, using your own copy of the game.
**No game files are included.** This isn't affiliated with or endorsed by Electronic Arts; "Command & Conquer" is
a trademark of Electronic Arts Inc.

* It works over plain http on a home network. No certificate, proxy, browser flag or install is needed.
* It needs a desktop browser with WebGL 2: Chrome, Edge or Firefox, or a recent Safari.

## How to play

1. Open the page, type your name (up to 12 characters) and press **Play**. The main menu appears after a few seconds.
2. **Against the computer:** SOLO PLAY → SKIRMISH.
3. **Against each other:** everyone opens the page and presses Play, using the same *Network room*
   (`lan` by default). Then MULTIPLAYER → **NETWORK**. One person presses CREATE GAME. The others
   select that game in the list and press JOIN GAME, then ACCEPT. The host presses PLAY GAME.
   These are the game's own LAN screens; chat works there too.
4. Settings and saved games are kept in the browser (IndexedDB), per browser and per computer.

## Set it up

You need your own installed copy of Generals and Zero Hour. Put the two folders side by side on the server:

```
gamedata/ZeroHour/     the Zero Hour folder: its *.big files, Data/ and Maps/
gamedata/Generals/     the base Generals folder: the same (Zero Hour needs it for textures, models and terrain)
maps/                  custom maps, one folder each (can be empty)
```

Then build and start it from the repository root:

```sh
docker build -t zerohour zerohour      # compiles the engine: 10-20 minutes the first time
docker run -d --name zerohour --restart unless-stopped -p 8687:8687 \
  -v "$PWD/gamedata:/gamedata:ro" -v "$PWD/maps:/maps:ro" zerohour
```

Open `http://<server>:8687/`. `/api/status` lists any game files that are missing. The game files are mounted
read-only, stay on your server, and are never copied into the image. Keep the server on your home network, because
it serves those files to anyone who can reach it.

The Windows fonts aren't in the game's archives, so the free Liberation fonts stand in for them.

## The engine

The engine is the community WebAssembly port
[blezzedtop-ui/Generals-WebAssembly](https://github.com/blezzedtop-ui/Generals-WebAssembly) of the source code EA
released, pinned at commit `c19f156f02d6416dfd98070d044eb8203de04e5f` and built with emsdk 4.0.15 plus
`engine/game-night.patch`. The port keeps the game's LAN lobby and lockstep network code, and has working sound, video and fonts.

### Why the build is single-threaded

Plain http on a LAN address is not a *secure context*, so browsers turn off
`SharedArrayBuffer`. That rules out pthreads, OPFS, the Cache API and service workers. Upstream
needs all of these. `game-night.patch` changes the build to work without them:

* `GX_WEB_THREADS` CMake option, **off** by default. It drops `-pthread`, `PROXY_TO_PTHREAD` and
  OffscreenCanvas. The game loop runs on the page's main thread from `requestAnimationFrame`, and
  frame pacing skips early ticks instead of sleeping.
* **Game files are read lazily over HTTP.** WASMFS file objects fetch 1 MiB chunks of the `.big` archives
  with synchronous XHR (`/gd/<path>?c=<chunk>&v=<version>`). The browser caches the chunks for good
  (`immutable`, versioned by size and mtime), and the page keeps a 384 MB in-memory cache.
  About 300 MB is read to reach the menu and about 100 MB more per map. Nothing is unpacked or
  copied in the browser.
* Saves and settings go to IndexedDB instead of OPFS. Only changed files are written back.
* The launcher's name goes into `Network.ini`, so the LAN lobby shows it.
* Fixes found along the way: a WASMFS `getcwd` bug that dropped the mount name (`/opfs/GameData`
  came back as `//GameData`), fixed with `--wrap=getcwd`. An upside-down picture when the canvas
  matched the game resolution, fixed by always using the pillarbox pass. The loading screen no longer
  waits on a GL readback that has no thread to run on.
* Display fixes (December 2026):
  * The engine no longer switches the browser to fullscreen or sizes the canvas to the monitor. Its window is
    always the canvas's on-screen size, and the game resolution is fitted into it with the right aspect ratio
    (side or top bars if the shapes differ). The old behaviour stretched the picture unevenly, so clicks landed
    away from the cursor. It also put the browser in fullscreen, where Escape only leaves fullscreen and never
    reaches the game.
  * The WebGL layer placed partial viewports from the bottom (OpenGL convention) instead of the top, so the
    3D view (the top 80% of the screen) was drawn too low, leaving a black band at the top. Its own comment
    described the fix; the code now matches it (viewport and scissor).
  * FreeType letters could run past the bottom of their cell in the font texture onto the top of the next
    letter, leaving stray marks (e.g. on MULTIPLAYER, CREDITS). Letters are now clipped to their cell and the
    descent is rounded up.

## How multiplayer works

The engine keeps its own LAN lobby and deterministic lockstep. Only the transport changes.

* The engine's UDP sockets go through `gxNet` (`web/shell/netbridge.js` upstream). Each packet is
  framed as `srcIP u32 | srcPort u16 | dstIP u32 | dstPort u16 | payload`, little-endian.
* The launcher opens a WebSocket to `/lan?room=<room>&name=<name>` on the same server (port 8687).
  The server gives each browser a virtual address, starting at `10.77.0.2`, and acts as `10.77.0.1`.
* Each **room** is its own broadcast domain. Broadcasts (lobby announcements, game listings) go to
  everyone else in the room. Unicast goes only to the matching address. The server rewrites the
  source address, so no one can spoof another player.
* Packets are relayed as they are; the server never looks inside the game protocol. Sync, CRC checks and
  disconnect handling are the engine's own.
* Rooms keep groups apart: two groups on different room names don't see each other's games.

## Server

`server/server.mjs` (Express + ws, plain http, port 8687):

| Path | What |
|---|---|
| `/` | launcher page (`web/`) |
| `/engine/*` | `GeneralsXZH.js/.wasm` and `build.json`, built in the image |
| `/source/*` | GPL corresponding source: upstream tree + patch (`engine-source.tar.gz`), `LICENSE.md` |
| `/gd/manifest.json`, `/gd/<file>?c=&v=` | game file list and 1 MiB chunks from the read-only mount |
| `/gd/CustomMaps/<map>/<file>?c=&v=` | custom map files, from the read-only `/maps` mount |
| `/lan` | WebSocket virtual LAN |
| `/api/status` | `{dataReady, missing, customMaps, skippedMaps, online, inGame, rooms:[{name, players}]}` (CORS open, for the Game Night tile) |
| `/healthz` | health check |

Tests: `cd zerohour/server && npm test` (manifest filtering, chunk serving, LAN addressing, broadcast,
unicast, rooms, spoofing, status).

## Custom maps

Put each map in its own folder in the maps folder you mounted at `/maps`, then reload the page.
Nothing needs a restart. The maps are listed in the game under SELECT MAP → **Unofficial Maps**.

```
maps/Desert Duel/Desert Duel.map     required; same name as its folder (upper/lower case doesn't matter)
maps/Desert Duel/Desert Duel.tga     preview (optional)
maps/Desert Duel/map.ini, map.str, solo.ini, assetusage.txt   (optional)
```

* Other files are ignored. A folder without a matching `.map` is skipped and named in `/api/status` (`skippedMaps`).
* The engine only scans the player's own Maps folder for new maps, so when Play is pressed the launcher copies
  the server's maps there (`userdata/GeneralsX/GeneralsZH/Maps`). They are not saved in the browser, so removing
  or replacing a map on the server takes effect for everyone at their next Play. Everyone gets the same files,
  which LAN games need.
* All maps are downloaded at each start (from the browser cache after the first time) and kept in memory, so
  a few dozen are fine; don't add a thousand-map pack.
* The game lists maps by title. A map that still carries a stock map's title is hidden behind the stock one.
* Maps made for a mod (ShockWave, Rise of the Reds, ...) won't work properly: the mods aren't loaded.

### The maps in this project

Eight original maps live in `zerohour/maps`. Copy the ones you want into your maps folder. They use only textures and
objects that come with the game.

| Map | Players | Idea |
|---|---|---|
| Twin Ridges | 2 | Desert. Two high bases, a central valley and a side door |
| Frozen Pass | 2 | Snow. A mountain wall with a wide middle pass and a narrow one at each end |
| Four Corners | 4 | Grass. Raised corner bases, oil in the middle; 2v2 or free-for-all |
| Lakeside | 4 | Grass. Bases round a big lake, supplies on the hilltops between them |
| Oil Rush | 4 | Desert, 2v2. Oil in the valley between two plateaus. Allies: positions 1+3 (left) and 2+4 (right) |
| Crossroads | 6 | Grass, 3v3. Allies: positions 1+3+5 (bottom) and 2+4+6 (top) |
| Last Stand | 8 | Desert. Positions 1-4 (bottom) hold a plateau with three ramps; 5-8 (top) are for the computer |
| White Ring | 8 | Snow. Eight bases in a ring round a mountain; free-for-all or 4v4 |

They are generated by `zerohour/mapgen` (Python with numpy). `maps.py` describes each map in a few lines (high ground,
ramps, ridges, lakes, supplies); `terrain.py` turns that into a map, repeats it through the map's symmetry so every
player gets the same ground, and stops if a base, supply dock or tech building can't be reached on the ground.

```sh
python3 zerohour/mapgen/maps.py              # all maps
python3 zerohour/mapgen/maps.py oil_rush     # one map
```

The computer needs the `Center`/`Flank`/`Backdoor` paths and `InnerPerimeter`/`OuterPerimeter` areas to attack and
defend; the generator adds them for every start. Titles show as `Twin Ridges.map (2)` because the engine looks titles
up in the game's own text file, and an unknown one would show as MISSING.

## Known limits

* Loading a map freezes the page for a few seconds, and sound can stutter while it loads.
* For full screen, use the browser's own (F11 on Windows/Linux, Ctrl+Cmd+F or the green button on a Mac).
  Then Escape still reaches the game and opens its menu.
* Phones and tablets are not supported (mouse and keyboard game; memory use is about 550 MB).
* Tested in headless Chromium: the menu, a skirmish against the computer, and a short two-player LAN game. Not tested: Firefox and
  Safari, more than two players, long matches, saving and loading, replays and the campaign videos.
* Online (GameSpy) play isn't available; only NETWORK (LAN) works.

## Licence

The engine, and so `engine/game-night.patch`, is under the GNU GPL v3 with EA's additional terms; see `LICENSE.md` in the
[upstream repository](https://github.com/blezzedtop-ui/Generals-WebAssembly). The running server's `/source.html` page offers
the complete source of the engine as built. The game's data belongs to EA and is not part of this repository.
