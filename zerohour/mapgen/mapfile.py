"""Reads and writes the Zero Hour .map container (see the engine's DataChunk.cpp and WHeightMapEdit.cpp)."""
import struct

BOOL, INT, REAL, ASCII, UNICODE = range(5)


class Writer:
    """Chunks refer to names by number; the name table is written first."""

    def __init__(self):
        self.names, self.out = {}, bytearray()

    def name_id(self, n):
        return self.names.setdefault(n, len(self.names) + 1)

    def raw(self, b): self.out += b
    def ints(self, *v): self.out += struct.pack(f'<{len(v)}i', *v)
    def reals(self, *v): self.out += struct.pack(f'<{len(v)}f', *v)
    def byte(self, v): self.out.append(int(v) & 255)

    def text(self, s):
        b = s.encode('latin1')
        self.out += struct.pack('<H', len(b)) + b

    def dict(self, items):
        self.out += struct.pack('<H', len(items))
        for key, value in items:
            kind = (BOOL if isinstance(value, bool) else INT if isinstance(value, int)
                    else REAL if isinstance(value, float) else UNICODE if isinstance(value, bytes) else ASCII)
            self.out += struct.pack('<I', self.name_id(key) << 8 | kind)
            if kind == BOOL: self.byte(value)
            elif kind == INT: self.ints(value)
            elif kind == REAL: self.reals(value)
            elif kind == ASCII: self.text(value)
            else: self.out += struct.pack('<H', len(value) // 2) + value

    def chunk(self, name, version):
        return _Chunk(self, name, version)

    def finish(self):
        head = bytearray(b'CkMp') + struct.pack('<I', len(self.names))
        for n, i in self.names.items():
            head += bytes([len(n)]) + n.encode() + struct.pack('<I', i)
        return bytes(head + self.out)


class _Chunk:
    def __init__(self, w, name, version): self.w, self.name, self.version = w, name, version

    def __enter__(self):
        self.w.out += struct.pack('<IHI', self.w.name_id(self.name), self.version, 0)
        self.start = len(self.w.out)

    def __exit__(self, *_):
        struct.pack_into('<I', self.w.out, self.start - 4, len(self.w.out) - self.start)


def compress(data):
    """RefPack, the game's own map compression."""
    n, out, i, lit, seen = len(data), bytearray(), 0, 0, {}
    out += b'\x90\xfb' + n.to_bytes(4, 'big') if n > 0xffffff else b'\x10\xfb' + n.to_bytes(3, 'big')
    while i < n - 4:
        key = data[i:i + 4]
        j = seen.get(key, -1)
        seen[key] = i
        off = i - j
        if j < 0 or off > 131072:
            i += 1
            continue
        m = 4
        top = min(1028, n - i)
        while m + 32 <= top and data[i + m:i + m + 32] == data[j + m:j + m + 32]: m += 32
        while m < top and data[i + m] == data[j + m]: m += 1
        if m < 5 and off > 16384:
            i += 1
            continue
        while i - lit > 3:
            k = min(112, (i - lit) & ~3)
            out.append(0xe0 | (k >> 2) - 1)
            out += data[lit:lit + k]
            lit += k
        k, o = i - lit, off - 1
        if m <= 10 and off <= 1024: out += bytes([(o >> 3 & 0x60) | (m - 3) << 2 | k, o & 255])
        elif m <= 67 and off <= 16384: out += bytes([0x80 | m - 4, k << 6 | o >> 8, o & 255])
        else: out += bytes([0xc0 | (o >> 12 & 0x10) | (m - 5 >> 6 & 0xc) | k, o >> 8 & 255, o & 255, m - 5 & 255])
        out += data[lit:i]
        for q in range(i + 1, min(i + m, n - 4), 1 if m < 64 else 7): seen[data[q:q + 4]] = q
        i += m
        lit = i
    while n - lit > 3:
        k = min(112, (n - lit) & ~3)
        out.append(0xe0 | (k >> 2) - 1)
        out += data[lit:lit + k]
        lit += k
    out.append(0xfc | n - lit)
    out += data[lit:]
    return b'EAR\0' + struct.pack('<I', n) + bytes(out)


def decompress(b):
    if b[:4] != b'EAR\0': return b
    s, o = b[8:], bytearray()
    i = 2 + (4 if s[0] & 0x80 else 3) * (2 if s[0] & 1 else 1)
    while True:
        c = s[i]
        if c < 0x80: d = s[i + 1]; l = c & 3; m = (c >> 2 & 7) + 3; f = (c & 0x60) * 8 + d + 1; i += 2
        elif c < 0xc0: d, e = s[i + 1:i + 3]; l = d >> 6; m = (c & 63) + 4; f = (d & 63) * 256 + e + 1; i += 3
        elif c < 0xe0: d, e, g = s[i + 1:i + 4]; l = c & 3; m = (c & 12) * 64 + g + 5; f = (c & 16) * 4096 + d * 256 + e + 1; i += 4
        elif c < 0xfc: l = ((c & 31) + 1) * 4; m = 0; i += 1
        else: l = c & 3; m = 0; i += 1
        o += s[i:i + l]; i += l
        for _ in range(m): o.append(o[-f])
        if c >= 0xfc: return bytes(o)
