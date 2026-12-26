"""Turns a map description (see maps.py) into a playable Zero Hour map.

World units: 10 per terrain cell. Heights are bytes, 0.625 units per step.
Every feature is repeated through the map's symmetry, so all players get the same ground.
"""
import heapq, math, os, random, struct
import numpy as np
from mapfile import Writer, compress, decompress

CELL, ZSTEP, BORDER, CLIFF = 10.0, 0.625, 50, 9.8

THEMES = {  # ground, high ground, tracks, patches, cliff, base; trees; rocks; (sun colour, ambient); preview colours
    'desert': dict(tex=[('SandLargeType3', 6), ('SandMediumType12Grassy', 4), ('SandMediumType5b', 4), ('DirtMediumType11', 4), ('SandLargeType3Rocky1', 6), ('CliffMediumType5b', 4)],
                   trees=['TreePalm1', 'TreePalm2', 'TreePalm1short', 'TreePalm03', 'DesertShrub11'], rocks=['Rocks1Brown', 'Rocks2Brown', 'Rocks3Brown', 'RockClusterMedium01', 'RockClusterSmall01'],
                   sun=(1.0, .93, .78), amb=(.42, .39, .36), rgb=[(204, 176, 124), (176, 160, 104), (188, 158, 108), (160, 126, 84), (170, 146, 108), (122, 92, 66)]),
    'grass': dict(tex=[('GrassMediumType10', 4), ('GrassMediumType22', 4), ('GrassMediumType11', 4), ('DirtMediumType5', 4), ('GrassMediumType9', 4), ('CliffMediumType6c', 4)],
                  trees=['TreeOak1', 'TreeMaple04', 'TreePine2', 'TreeSpruce2', 'TreeDogwood3', 'TreeDogwood7', 'Bush03', 'Bush11'], rocks=['Rocks1', 'Rocks2', 'Rocks3', 'Boulders'],
                  sun=(.95, .9, .8), amb=(.42, .42, .44), rgb=[(92, 118, 60), (78, 104, 52), (104, 126, 66), (128, 104, 72), (84, 110, 58), (112, 104, 90)]),
    'snow': dict(tex=[('SnowType6', 4), ('SnowType7', 4), ('SnowType7b', 4), ('DirtSnowType1', 4), ('SnowLargeType1', 6), ('CliffMediumType17bsnowy', 4)],
                 trees=['TreePineSnow', 'TreePine5snow', 'TreePine5snow2', 'TreeSpruceSnow', 'TreePine3snow'], rocks=['RockClusterMediumSnow01', 'RockClusterSmallSnow01'],
                 sun=(.86, .88, .95), amb=(.44, .46, .52), rgb=[(222, 228, 236), (206, 214, 226), (214, 220, 230), (158, 146, 134), (228, 232, 240), (120, 122, 130)]),
}
GROUND, HIGH, PATCH, TRACK, HIGHPATCH, ROCK = range(6)
SIDES = ['', 'PlyrCivilian'] + ['Skirmish' + s for s in (
    'America', 'China', 'GLA', 'AmericaAirForceGeneral', 'AmericaLaserGeneral', 'AmericaSuperWeaponGeneral', 'ChinaTankGeneral',
    'ChinaNukeGeneral', 'ChinaInfantryGeneral', 'GLADemolitionGeneral', 'GLAToxinGeneral', 'GLAStealthGeneral')]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def seg_dist(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = np.clip(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
    return np.hypot(x - a[0] - t * dx, y - a[1] - t * dy), t


class Map:
    def __init__(self, name, theme, size, symmetry, starts, seed=1, floor=40, rough=5):
        self.name, self.theme, self.w, self.h = name, THEMES[theme], size[0], size[1]
        self.snowy, self.floor, self.rng = theme == 'snow', floor, random.Random(seed)
        self.ops = {'rot2': [0, 2], 'rot4': [0, 1, 2, 3], 'mirror': [0, 'x'], 'quad': [0, 'x', 'y', 2]}[symmetry]
        self.objects, self.pads, self.water, self.tracks, self.wide = [], [], [], [], []
        nx, ny = self.w // 10 + 2 * BORDER, self.h // 10 + 2 * BORDER
        gx, gy = np.meshgrid((np.arange(nx) - BORDER) * CELL, (np.arange(ny) - BORDER) * CELL)
        self.x, self.y = gx, gy
        self.nz = sum(self._noise(*self.turn((gx, gy), o), seed) for o in self.ops) / len(self.ops) ** .5
        self.z = floor + rough * self.nz
        self.zone = np.zeros_like(self.z)   # 1 on high ground
        self.given = starts                 # starts before symmetry
        self.starts = [self.turn(s, o) for s in starts for o in self.ops]

    # ---- symmetry ----
    def turn(self, p, op):
        x, y = p[0] - self.w / 2, p[1] - self.h / 2
        for _ in range(op if isinstance(op, int) else 0): x, y = -y, x
        if op == 'x': x = -x
        if op == 'y': y = -y
        return x + self.w / 2, y + self.h / 2

    def turn_angle(self, a, op):
        if op == 'x': return math.pi - a
        if op == 'y': return -a
        return a + op * math.pi / 2

    def _noise(self, x, y, seed):
        total = 0
        for k, (scale, amp) in enumerate(((620, 1), (260, .5), (110, .22))):
            g = np.random.default_rng(seed * 10 + k).uniform(-1, 1, (64, 64))
            u, v = x / scale + 20.3, y / scale + 20.7
            i, j = np.floor(u).astype(int), np.floor(v).astype(int)
            a, b = smooth(u - i), smooth(v - j)
            i, j = i % 63, j % 63
            total = total + amp * ((g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b)
        return total

    # ---- ground ----
    def _apply(self, dist, height, edge, rough=2.0, high=None):
        k = smooth(1 - dist / edge)
        self.z = self.z * (1 - k) + (height + rough * self.nz) * k
        if high is not None: self.zone = np.where(dist < edge / 2, high, self.zone)

    def mesa(self, c, r, height, edge=36):
        """Flat-topped high ground (edge is steep: a cliff). r is a radius, or (half width, half height)."""
        for o in self.ops:
            p = self.turn(c, o)
            if isinstance(r, tuple):
                rx, ry = r if not (isinstance(o, int) and o % 2) else r[::-1]
                qx, qy = np.abs(self.x - p[0]) - rx + 120, np.abs(self.y - p[1]) - ry + 120
                d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - 120
            else:
                d = np.hypot(self.x - p[0], self.y - p[1]) - r * (1 + .05 * self.nz)
            self._apply(d, height, edge, high=1)

    def ridge(self, points, width, height=150, edge=45):
        """A wall of rock nobody can cross."""
        for o in self.ops:
            q = [self.turn(p, o) for p in points]
            d = np.min([seg_dist(self.x, self.y, a, b)[0] for a, b in zip(q, q[1:])], axis=0) - width / 2 * (1 + .25 * self.nz)
            self._apply(d, height, edge, rough=22)

    def ramp(self, a, b, width, za, zb):
        """A slope units can drive up, from a (height za) to b (height zb)."""
        for o in self.ops:
            p, q = self.turn(a, o), self.turn(b, o)
            d, t = seg_dist(self.x, self.y, p, q)
            k = smooth(1 - (d - width / 2) / 40)
            self.z = self.z * (1 - k) + (za + (zb - za) * smooth(t)) * k
            self.zone = np.where((d < width / 2), (t > .5) == (zb > za), self.zone)
            self.wide.append((p, q, width))

    def lake(self, c, r, depth=26, level=None):
        for o in dict.fromkeys(tuple(round(v) for v in self.turn(c, o)) for o in self.ops):
            d = np.hypot(self.x - o[0], self.y - o[1]) - r * (1 + .12 * self.nz)
            k = smooth(1 - (d + 40) / 130)
            self.z = self.z * (1 - k) + (self.floor - depth) * k
            self.water.append((o, r + 90, (level if level is not None else self.floor - 9) * ZSTEP))

    def track(self, *points, width=55):
        for o in self.ops: self.tracks.append(([self.turn(p, o) for p in points], width))

    # ---- objects ----
    def put(self, kind, p, angle=0.0, clear=70, flat=True):
        done = set()
        for o in self.ops:
            q = self.turn(p, o)
            key = (round(q[0]), round(q[1]))
            if key in done: continue    # something on the centre belongs to everyone, once
            done.add(key)
            self.objects.append((kind, q, self.turn_angle(angle, o)))
            self.pads.append((q, clear, flat))

    def base(self, start, dock, small=()):
        self.put('SupplyDock', dock, math.atan2(start[1] - dock[1], start[0] - dock[0]), 95)
        for s in small: self.put('SupplyPileSmall', s, 0.0, 35)

    # ---- finishing ----
    def finish(self, out, base_radius=330):
        trees, rocks = self.w * self.h // 19000, self.w * self.h // 70000
        far = np.maximum(np.maximum(-self.x, self.x - self.w), np.maximum(-self.y, self.y - self.h))
        k = smooth((far - 20) / 240)
        self.z = self.z * (1 - k) + (150 + 40 * self.nz) * k
        for (px, py), r, flat in self.pads + [(s, base_radius, True) for s in self.starts]:
            if not flat: continue
            d = np.hypot(self.x - px, self.y - py)
            level = self.z[self.cell((px, py))]
            k = smooth(1 - (d - r) / 60)
            self.z = self.z * (1 - k) + level * k
        z = np.clip(np.rint(self.z), 0, 255).astype(np.uint8)
        c = np.stack([z[:-1, :-1], z[1:, :-1], z[:-1, 1:], z[1:, 1:]]).astype(int)
        steep = np.zeros(z.shape)
        steep[:-1, :-1] = (c.max(0) - c.min(0)) * ZSTEP
        self.cliff = steep > CLIFF
        blocked = self.cliff.copy()
        for (px, py), r, level in self.water:
            blocked |= (np.hypot(self.x - px, self.y - py) < r) & (z * ZSTEP < level - 1)
        blocked |= (self.x < 20) | (self.y < 20) | (self.x > self.w - 20) | (self.y > self.h - 20)
        self._routes(blocked)
        self._scatter(self.theme['trees'], trees, blocked, steep, 26)
        self._scatter(self.theme['rocks'], rocks, blocked, steep, 40)
        tiles = self._paint(steep, z)
        folder = os.path.join(out, self.name)
        os.makedirs(folder, exist_ok=True)
        data = self._write(z, tiles)
        packed = compress(data)
        assert decompress(packed) == data
        open(os.path.join(folder, self.name + '.map'), 'wb').write(packed)
        self._preview(folder, z, tiles)
        ways = {n: [round(length) for length in v] for n, v in self.lengths.items()}
        print(f'{self.name}: {len(self.starts)} players, {len(self.objects)} objects, {len(packed) // 1024} KB, route lengths {ways[1]}'
              + (f' .. {ways[len(self.starts)]}' if len(self.given) > 1 else ''))

    def cell(self, p): return int(round(p[1] / CELL)) + BORDER, int(round(p[0] / CELL)) + BORDER

    def _search(self, cost, a, b):
        """Shortest route over 20-unit squares."""
        start, goal = (int(a[1] // 20), int(a[0] // 20)), (int(b[1] // 20), int(b[0] // 20))
        best, back, heap = {start: 0.0}, {}, [(0.0, start)]
        while heap:
            g, n = heapq.heappop(heap)
            if n == goal: break
            if g > best[n]: continue
            for dy, dx, l in ((0, 1, 1), (1, 0, 1), (0, -1, 1), (-1, 0, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
                m = n[0] + dy, n[1] + dx
                if not (0 <= m[0] < cost.shape[0] and 0 <= m[1] < cost.shape[1]) or cost[m] <= 0: continue
                v = g + l * cost[m]
                if v < best.get(m, 1e18):
                    best[m], back[m] = v, n
                    heapq.heappush(heap, (v, m))
        if goal not in back: return None
        path = [goal]
        while path[-1] != start: path.append(back[path[-1]])
        return [(p[1] * 20 + 10.0, p[0] * 20 + 10.0) for p in reversed(path)]

    def _routes(self, blocked):
        inner = blocked[BORDER:-BORDER, BORDER:-BORDER]
        near = inner.copy()                      # keep 40 units off cliffs so tanks fit
        for _ in range(3):
            near[1:] |= near[:-1]; near[:-1] |= near[1:]; near[:, 1:] |= near[:, :-1]; near[:, :-1] |= near[:, 1:]
        h, w = near.shape[0] // 2, near.shape[1] // 2
        cost = np.where(near[:h * 2:2, :w * 2:2], 0.0, 1.0)
        gy, gx = np.mgrid[0:h, 0:w] * 20 + 10.0
        base, step = self.starts[0], len(self.ops)
        for s in self.starts[1:]: assert self._search(cost, s, base), f'{self.name}: {s} cannot reach {base}'
        for kind, p, _ in self.objects:
            if not kind.startswith(('Supply', 'Tech')): continue
            c = cost.copy()
            c[(np.hypot(gx - p[0], gy - p[1]) < 60)] = 1
            assert self._search(c, base, p), f'{self.name}: {kind} at {p} is out of reach'
        self.routes, self.lengths = {}, {}
        for g, s in enumerate(self.given):
            foe = max(self.starts, key=lambda q: math.dist(q, s)) if len(self.starts) > 2 else self.starts[1]
            found, c = [], cost.copy()
            for _ in range(3):                   # each route avoids the ones before it
                path = self._search(c, foe, s)
                found.append(path)
                for q in path[::3]:
                    if math.dist(q, s) > base_gap and math.dist(q, foe) > base_gap: c[(np.hypot(gx - q[0], gy - q[1]) < 260) & (c > 0)] = 9
            for i, o in enumerate(self.ops):
                n = g * step + i + 1
                self.lengths[n] = [len(p) * 20 for p in found]
                self.routes[n] = [[self.turn(q, o) for q in p if 240 < math.dist(q, s) and math.dist(q, foe) > 500][::12] for p in found]

    def _scatter(self, kinds, count, blocked, steep, gap):
        rng, placed, tries = self.rng, [], 0
        lanes = [(p, q, w) for p, q, w in self.wide] + [(a, b, w * 1.6) for pts, w in self.tracks for a, b in zip(pts, pts[1:])]
        lanes += [(a, b, 170) for r in self.routes.values() for path in r for a, b in zip(path, path[1:])]
        while len(placed) * len(self.ops) < count and tries < count * 40:
            tries += 1
            p = (rng.uniform(30, self.w - 30), rng.uniform(30, self.h - 30))
            if placed and rng.random() < .75:    # grow in clumps
                q = rng.choice(placed)
                p = (q[0] + rng.gauss(0, 75), q[1] + rng.gauss(0, 75))
            if not (30 < p[0] < self.w - 30 and 30 < p[1] < self.h - 30): continue
            cy, cx = self.cell(p)
            if blocked[cy, cx] or steep[cy, cx] > 6 or any(math.dist(p, q) < gap for q in placed): continue
            if any(math.dist(p, s) < 470 for s in self.starts) or any(math.dist(p, q) < r + 25 for q, r, _ in self.pads): continue
            if any(seg_dist(p[0], p[1], a, b)[0] < w / 2 + 20 for a, b, w in lanes): continue
            placed.append(p)
            kind, a = rng.choice(kinds), rng.uniform(-3, 3)
            for o in self.ops: self.objects.append((kind, self.turn(p, o), self.turn_angle(a, o)))

    def _paint(self, steep, z):
        cls = np.where(self.zone > 0, HIGH, GROUND)
        patch = self.nz + .25 * np.sin(self.x / 90) * np.sin(self.y / 90)
        cls = np.where(patch > .85, np.where(self.zone > 0, HIGHPATCH, PATCH), cls)
        for pts, w in self.tracks:
            d = np.min([seg_dist(self.x, self.y, a, b)[0] for a, b in zip(pts, pts[1:])], axis=0)
            cls = np.where(d < w / 2 * (1 + .3 * self.nz), TRACK, cls)
        for (px, py), r, flat in self.pads:
            cls = np.where(np.hypot(self.x - px, self.y - py) < r * .8, TRACK, cls)
        for (px, py), r, level in self.water:
            cls = np.where((np.hypot(self.x - px, self.y - py) < r) & (z * ZSTEP < level + 5), TRACK, cls)
        wide = steep.copy()
        for ax in (0, 1):
            for s in (1, -1): wide = np.maximum(wide, np.roll(steep, s, ax) * .85)
        cls = np.where(wide > 7.5, ROCK, cls)
        for _ in range(4):      # fill notches that can't be blended cleanly
            for c in range(6):
                side, total = self._neighbours(cls, c)
                cls = np.where((cls != c) & ((side > 2) | (total > 5)), c, cls)
        return cls

    @staticmethod
    def _neighbours(cls, c):
        m = np.pad(cls == c, 1, mode='edge').astype(int)
        side = m[1:-1, 2:] + m[1:-1, :-2] + m[2:, 1:-1] + m[:-2, 1:-1]
        return side, side + m[2:, 2:] + m[2:, :-2] + m[:-2, 2:] + m[:-2, :-2]

    def _textures(self, w, cls):
        ny, nx = cls.shape
        first, at = [], 0
        for _, width in self.theme['tex']:
            first.append(at)
            at += width * width
        yy, xx = np.mgrid[0:ny, 0:nx]
        ndx = np.stack([(first[i] + (xx // 2) % n + n * ((yy // 2) % n)) * 4 + 2 * (yy & 1) + (xx & 1) for i, (_, n) in enumerate(self.theme['tex'])])
        tile = np.take_along_axis(ndx, cls[None], 0)[0]
        blend, extra, table = np.zeros((ny, nx), int), np.zeros((ny, nx), int), {}
        for c in range(1, 6):   # higher classes fade over lower ones
            side, total = self._neighbours(cls, c)
            same = np.pad(cls == c, 1, mode='edge')
            for j, i in zip(*np.nonzero((cls < c) & (total > 0))):
                l, r, d, u = same[j + 1, i], same[j + 1, i + 2], same[j, i + 1], same[j + 2, i + 1]
                horiz = vert = right = left = inv = long = 0
                if side[j, i] == 1:
                    if l or r: horiz, inv = 1, int(l)
                    else: vert, inv = 1, int(d)
                elif side[j, i] >= 2:
                    if (l and r) or (u and d): continue
                    # the game stores these as the opposite corner, "long"
                    right, left, inv, long = int(r), int(l), int(d), 1
                else:
                    ul, ur, dl, dr = same[j + 2, i], same[j + 2, i + 2], same[j, i], same[j, i + 2]
                    right = int(ur or dr); left = 1 - right
                    inv = int(dr if right and not ur else dl if left and not ul else 0)
                key = (int(ndx[c, j, i]), horiz, vert, right, left, inv, long)
                n = table.setdefault(key, len(table) + 1)
                if not blend[j, i]: blend[j, i] = n     # a cell fades to one other texture
        assert len(table) < 16000, 'too many texture blends'
        flags = np.packbits(self.cliff.astype(np.uint8), axis=1, bitorder='little')
        w.ints(nx * ny)
        for a in (tile, blend, extra, np.zeros_like(tile)): w.raw(a.astype('<i2').tobytes())
        w.raw(flags.tobytes())
        w.ints(at, len(table) + 1, 1, len(first))
        for f, (name, n) in zip(first, self.theme['tex']):
            w.ints(f, n * n, n, 0)
            w.text(name)
        w.ints(0, 0)
        for key in table:
            w.ints(key[0])
            for v in key[1:]: w.byte(v)
            w.ints(-1, 0x7ADA0000)

    def _write(self, z, cls):
        w = Writer()
        ny, nx = z.shape
        with w.chunk('HeightMapData', 4):
            w.ints(nx, ny, BORDER, 1, nx - 2 * BORDER, ny - 2 * BORDER, nx * ny)
            w.raw(z.tobytes())
        with w.chunk('BlendTileData', 8): self._textures(w, cls)
        with w.chunk('WorldInfo', 1): w.dict([('weather', 1 if self.snowy else 0), ('compression', 1)])
        with w.chunk('SidesList', 3):
            w.ints(len(SIDES))
            for s in SIDES:
                w.dict([('playerName', s), ('playerIsHuman', False), ('playerDisplayName', (s or 'Neutral').encode('utf-16le')),
                        ('playerFaction', '' if not s else 'FactionCivilian' if s == 'PlyrCivilian' else 'Faction' + s[8:]), ('playerAllies', ''), ('playerEnemies', '')])
                w.ints(0)
            w.ints(len(SIDES))
            for s in SIDES: w.dict([('teamName', 'team' + s), ('teamOwner', s), ('teamIsSingleton', True)])
            with w.chunk('PlayerScriptsList', 1):
                for _ in SIDES:
                    with w.chunk('ScriptList', 1): pass
        links = []
        with w.chunk('ObjectsList', 3):
            for n, (kind, p, a) in enumerate(self.objects): self._object(w, kind, p, a, n)
            wid = 0
            for n, s in enumerate(self.starts, 1):
                wid += 1
                self._waypoint(w, f'Player_{n}_Start', s, wid)
            for n, routes in self.routes.items():
                for label, path in zip(('Center', 'Flank', 'Backdoor'), routes):
                    for i, p in enumerate(path):
                        wid += 1
                        self._waypoint(w, f'{label}{n}_{i + 1}', p, wid, f'{label}{n}')
                        if i: links.append((wid - 1, wid))
        with w.chunk('PolygonTriggers', 4): self._zones(w)
        with w.chunk('GlobalLighting', 3): self._light(w)
        with w.chunk('WaypointsList', 1):
            w.ints(len(links))
            for a, b in links: w.ints(a, b)
        return w.finish()

    def _object(self, w, kind, p, a, n, extra=()):
        with w.chunk('Object', 3):
            w.reals(p[0], p[1], 0.0, math.remainder(a, 2 * math.pi))
            w.ints(0)
            w.text(kind)
            owner = 'team' if extra or kind.startswith(('Tech', 'Supply')) else 'teamPlyrCivilian'
            w.dict([('objectInitialHealth', 100), ('objectEnabled', True), ('objectIndestructible', False), ('objectUnsellable', False), ('objectPowered', True),
                    ('objectRecruitableAI', True), ('originalOwner', owner), ('uniqueID', f'{kind.split("/")[-1]} {n}'), ('objectLayer', '')] + list(extra))

    def _waypoint(self, w, name, p, wid, label=''):
        self._object(w, '*Waypoints/Waypoint', p, 0.0, name, [('waypointID', wid), ('waypointName', name), ('waypointPathLabel1', label), ('waypointPathLabel2', ''), ('waypointPathLabel3', '')])

    def _zones(self, w):
        def ring(p, r): return [(min(max(p[0] + r * math.cos(t * math.pi / 4), 5), self.w - 5), min(max(p[1] + r * math.sin(t * math.pi / 4), 5), self.h - 5), 0) for t in range(8)]
        zones = [('SkirmishWorld', 0, [(-300, -300, 0), (self.w + 300, -300, 0), (self.w + 300, self.h + 300, 0), (-300, self.h + 300, 0)])]
        zones.append(('CombatZone', 0, ring((self.w / 2, self.h / 2), min(self.w, self.h) * .25)))
        for n, s in enumerate(self.starts, 1): zones += [(f'InnerPerimeter{n}', 0, ring(s, 420)), (f'OuterPerimeter{n}', 0, ring(s, 620))]
        for i, (p, r, level) in enumerate(self.water): zones.append((f'Water {i + 1}', 1, [(p[0] + r * math.cos(t * math.pi / 8), p[1] + r * math.sin(t * math.pi / 8), level) for t in range(16)]))
        w.ints(len(zones))
        for i, (name, water, pts) in enumerate(zones, 1):
            w.text(name)
            w.text('')
            w.ints(i)
            w.byte(water)
            w.byte(0)
            w.ints(0, len(pts))
            for p in pts: w.ints(*(int(round(v)) for v in p))

    def _light(self, w):
        w.ints(2)   # afternoon
        dark = (0.0,) * 6 + (0.0, 0.0, -1.0)
        for f in (.9, 1.0, .85, .45):
            main = tuple(v * f for v in self.theme['amb']) + tuple(v * f for v in self.theme['sun']) + (-.55, .45, -.7)
            fill = (0.0,) * 3 + tuple(v * .22 for v in self.theme['sun']) + (.7, -.4, -.6)
            w.reals(*main, *main, *fill, *dark, *fill, *dark)
        w.ints(0x7FA0A0A0)

    def _preview(self, folder, z, cls):
        ys = (np.linspace(0, self.h - 10, 128) / CELL).astype(int) + BORDER
        xs = (np.linspace(0, self.w - 10, 128) / CELL).astype(int) + BORDER
        img = np.array(self.theme['rgb'])[cls].astype(float)
        zf = z.astype(float)
        img *= np.clip(.86 + zf / 700 + (np.roll(zf, 1, 1) - np.roll(zf, -1, 1)) / 90, .45, 1.3)[..., None]
        for (px, py), r, level in self.water: img[(np.hypot(self.x - px, self.y - py) < r) & (z * ZSTEP < level)] = (52, 92, 118)
        px = np.clip(img[ys][:, xs], 0, 255).astype(np.uint8)[..., ::-1]
        head = struct.pack('<BBBHHBHHHHBB', 0, 0, 2, 0, 0, 0, 0, 0, 128, 128, 32, 8)
        rgba = np.concatenate([px, np.full((128, 128, 1), 255, np.uint8)], 2)
        open(os.path.join(folder, self.name + '.tga'), 'wb').write(head + rgba.tobytes())


base_gap = 430
