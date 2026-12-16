"""Pure-Python EXIF GPS extraction and metadata stripping for JPEG, PNG, and WebP."""

from __future__ import annotations

import struct
import zlib

_SOI = b"\xff\xd8"
_EOI = b"\xff\xd9"
_PNG_SIG = b"\x89PNG\r\n\x1a\n"


def _read_u16(buf: bytes, offset: int, endian: str) -> int:
    return struct.unpack_from(f"{endian}H", buf, offset)[0]


def _read_u32(buf: bytes, offset: int, endian: str) -> int:
    return struct.unpack_from(f"{endian}I", buf, offset)[0]


def _read_rationals(
    tiff: bytes, value_offset: int, count: int, endian: str
) -> list[float] | None:
    if value_offset + count * 8 > len(tiff):
        return None
    vals: list[float] = []
    for idx in range(count):
        num, den = struct.unpack_from(f"{endian}II", tiff, value_offset + idx * 8)
        if den == 0:
            return None
        vals.append(num / den)
    return vals


def _dms_to_decimal(dms: list[float], ref: str) -> float | None:
    if len(dms) != 3:
        return None
    deg = dms[0] + dms[1] / 60.0 + dms[2] / 3600.0
    if ref.upper() in ("S", "W"):
        deg = -deg
    return round(deg, 7)


def _parse_tiff_gps(tiff: bytes) -> tuple[float, float] | None:
    if len(tiff) < 8:
        return None
    byte_order = tiff[:2]
    if byte_order == b"II":
        endian = "<"
    elif byte_order == b"MM":
        endian = ">"
    else:
        return None
    if _read_u16(tiff, 2, endian) != 42:
        return None
    ifd0_offset = _read_u32(tiff, 4, endian)
    if ifd0_offset + 2 > len(tiff):
        return None

    gps_ifd_offset: int | None = None
    num_entries = _read_u16(tiff, ifd0_offset, endian)
    for i in range(num_entries):
        entry_off = ifd0_offset + 2 + i * 12
        if entry_off + 12 > len(tiff):
            break
        tag = _read_u16(tiff, entry_off, endian)
        if tag == 0x8825:  # GPSInfo IFD pointer
            gps_ifd_offset = _read_u32(tiff, entry_off + 8, endian)
            break

    if gps_ifd_offset is None or gps_ifd_offset + 2 > len(tiff):
        return None

    gps_entries = _read_u16(tiff, gps_ifd_offset, endian)
    gps_tags: dict[int, tuple[int, int, bytes]] = {}
    for i in range(gps_entries):
        e_off = gps_ifd_offset + 2 + i * 12
        if e_off + 12 > len(tiff):
            break
        tag = _read_u16(tiff, e_off, endian)
        typ = _read_u16(tiff, e_off + 2, endian)
        cnt = _read_u32(tiff, e_off + 4, endian)
        val_raw = tiff[e_off + 8 : e_off + 12]
        gps_tags[tag] = (typ, cnt, val_raw)

    lat_ref_entry = gps_tags.get(1)
    lat_entry = gps_tags.get(2)
    lng_ref_entry = gps_tags.get(3)
    lng_entry = gps_tags.get(4)
    if not (lat_ref_entry and lat_entry and lng_ref_entry and lng_entry):
        return None

    lat_ref = lat_ref_entry[2][:1].decode("ascii", errors="ignore") or "N"
    lng_ref = lng_ref_entry[2][:1].decode("ascii", errors="ignore") or "E"
    lat_off = struct.unpack_from(f"{endian}I", lat_entry[2], 0)[0]
    lng_off = struct.unpack_from(f"{endian}I", lng_entry[2], 0)[0]

    lat_dms = _read_rationals(tiff, lat_off, lat_entry[1], endian)
    lng_dms = _read_rationals(tiff, lng_off, lng_entry[1], endian)
    if not lat_dms or not lng_dms:
        return None

    lat = _dms_to_decimal(lat_dms, lat_ref)
    lng = _dms_to_decimal(lng_dms, lng_ref)
    if lat is None or lng is None:
        return None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        return None
    return lat, lng


def extract_exif_gps(data: bytes) -> tuple[float, float] | None:
    """Extract `(lat, lng)` from a JPEG APP1 EXIF header if present."""
    if not data.startswith(_SOI):
        return None
    pos = 2
    length = len(data)
    while pos + 4 <= length:
        if data[pos] != 0xFF:
            break
        marker = data[pos + 1]
        pos += 2
        if marker in (0xD9, 0xDA):  # EOI or SOS
            break
        if 0xD0 <= marker <= 0xD8 or marker == 0x01:
            continue
        if pos + 2 > length:
            break
        seg_len = struct.unpack_from(">H", data, pos)[0]
        if seg_len < 2 or pos + seg_len > length:
            break
        payload = data[pos + 2 : pos + seg_len]
        if marker == 0xE1 and payload.startswith(b"Exif\x00\x00"):
            coords = _parse_tiff_gps(payload[6:])
            if coords is not None:
                return coords
        pos += seg_len
    return None


def _strip_jpeg(data: bytes) -> tuple[bytes, bool]:
    if not data.startswith(_SOI):
        return data, False
    out = bytearray(_SOI)
    pos = 2
    length = len(data)
    stripped = False
    while pos < length:
        if data[pos] != 0xFF:
            out.extend(data[pos:])
            break
        marker_pos = pos
        while pos < length and data[pos] == 0xFF:
            pos += 1
        if pos >= length:
            out.extend(data[marker_pos:])
            break
        marker = data[pos]
        pos += 1
        if marker == 0xDA:  # SOS -> copy rest of image scan stream verbatim
            out.extend(data[marker_pos:])
            break
        if marker == 0xD9:  # EOI
            out.extend(_EOI)
            break
        if 0xD0 <= marker <= 0xD8 or marker in (0x00, 0x01):
            out.extend(data[marker_pos:pos])
            continue
        if pos + 2 > length:
            out.extend(data[marker_pos:])
            break
        seg_len = struct.unpack_from(">H", data, pos)[0]
        if seg_len < 2 or pos + seg_len > length:
            out.extend(data[marker_pos:])
            break
        # Strip APP1..APP15 (except APP0 JFIF) and COM (0xFE) comments.
        if 0xE1 <= marker <= 0xEF or marker == 0xFE:
            stripped = True
        else:
            out.extend(data[marker_pos : pos + seg_len])
        pos += seg_len
    return bytes(out), True if stripped else True


def _strip_png(data: bytes) -> tuple[bytes, bool]:
    if not data.startswith(_PNG_SIG):
        return data, False
    out = bytearray(_PNG_SIG)
    pos = len(_PNG_SIG)
    length = len(data)
    drop_chunks = {b"eXIf", b"tEXt", b"zTXt", b"iTXt", b"tIME"}
    while pos + 12 <= length:
        chunk_len = struct.unpack_from(">I", data, pos)[0]
        chunk_type = data[pos + 4 : pos + 8]
        total = 12 + chunk_len
        if pos + total > length:
            out.extend(data[pos:])
            break
        if chunk_type not in drop_chunks:
            out.extend(data[pos : pos + total])
        pos += total
        if chunk_type == b"IEND":
            break
    return bytes(out), True


def _strip_webp(data: bytes) -> tuple[bytes, bool]:
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return data, False
    chunks = bytearray()
    pos = 12
    length = len(data)
    while pos + 8 <= length:
        fourcc = data[pos : pos + 4]
        chunk_size = struct.unpack_from("<I", data, pos + 4)[0]
        padded = chunk_size + (chunk_size & 1)
        end = pos + 8 + padded
        if end > length:
            chunks.extend(data[pos:])
            break
        if fourcc not in (b"EXIF", b"XMP "):
            chunks.extend(data[pos:end])
        pos = end
    riff_size = 4 + len(chunks)
    header = b"RIFF" + struct.pack("<I", riff_size) + b"WEBP"
    return header + bytes(chunks), True


def strip_image_metadata(data: bytes, mime_type: str) -> tuple[bytes, bool]:
    """Strip EXIF/XMP/comment metadata chunks from JPEG, PNG, or WebP bytes."""
    normalized = mime_type.lower().split(";", 1)[0].strip()
    if normalized in ("image/jpeg", "image/jpg"):
        return _strip_jpeg(data)
    if normalized == "image/png":
        return _strip_png(data)
    if normalized == "image/webp":
        return _strip_webp(data)
    return data, False


def build_minimal_jpeg_with_exif_gps(lat: float, lng: float) -> bytes:
    """Helper to synthesize a valid minimal JPEG carrying APP1 EXIF GPS tags (for testing)."""

    def _to_dms(val: float) -> tuple[tuple[int, int], tuple[int, int], tuple[int, int]]:
        av = abs(val)
        d = int(av)
        m_float = (av - d) * 60.0
        m = int(m_float)
        s = int(round((m_float - m) * 60.0 * 100))
        return (d, 1), (m, 1), (s, 100)

    lat_ref = b"N\x00\x00\x00" if lat >= 0 else b"S\x00\x00\x00"
    lng_ref = b"E\x00\x00\x00" if lng >= 0 else b"W\x00\x00\x00"
    lat_dms = _to_dms(lat)
    lng_dms = _to_dms(lng)

    # TIFF Header (8) + IFD0 (2 + 12 + 4 = 18) -> GPS IFD starts at offset 26
    gps_ifd_off = 26
    # GPS IFD: 4 entries -> 2 + 4*12 + 4 = 54 bytes -> data starts at 26 + 54 = 80
    data_off = gps_ifd_off + 54
    lat_data_off = data_off
    lng_data_off = data_off + 24

    tiff = bytearray()
    tiff.extend(b"II")
    tiff.extend(struct.pack("<HI", 42, 8))
    # IFD0: 1 entry (GPSInfo 0x8825)
    tiff.extend(struct.pack("<H", 1))
    tiff.extend(struct.pack("<HHII", 0x8825, 4, 1, gps_ifd_off))
    tiff.extend(struct.pack("<I", 0))
    # GPS IFD: 4 entries (tags 1, 2, 3, 4)
    tiff.extend(struct.pack("<H", 4))
    tiff.extend(struct.pack("<HHII", 1, 2, 2, struct.unpack("<I", lat_ref)[0]))
    tiff.extend(struct.pack("<HHII", 2, 5, 3, lat_data_off))
    tiff.extend(struct.pack("<HHII", 3, 2, 2, struct.unpack("<I", lng_ref)[0]))
    tiff.extend(struct.pack("<HHII", 4, 5, 3, lng_data_off))
    tiff.extend(struct.pack("<I", 0))
    for num, den in lat_dms:
        tiff.extend(struct.pack("<II", num, den))
    for num, den in lng_dms:
        tiff.extend(struct.pack("<II", num, den))

    app1_payload = b"Exif\x00\x00" + bytes(tiff)
    app1_seg = b"\xff\xe1" + struct.pack(">H", len(app1_payload) + 2) + app1_payload
    app0_seg = b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sos_stub = b"\xff\xda\x00\x08\x01\x01\x00\x00?\x00MOCKSCAN"
    return _SOI + app0_seg + app1_seg + sos_stub + _EOI


def build_minimal_png_with_text() -> bytes:
    """Create a 1x1 valid PNG carrying an extra tEXt chunk (for EXIF/metadata strip testing)."""

    def _chunk(ctype: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(ctype + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)

    ihdr = _chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    text_chunk = _chunk(b"tEXt", b"Software\x00NagarSeva-Camera-GPS-Secret")
    raw_scanline = b"\x00\xff\x00\x00"
    idat = _chunk(b"IDAT", zlib.compress(raw_scanline))
    iend = _chunk(b"IEND", b"")
    return _PNG_SIG + ihdr + text_chunk + idat + iend
