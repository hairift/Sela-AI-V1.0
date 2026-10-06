"""Periksa berkas model 3D avatar SELA.

Memastikan setiap model yang dipakai antarmuka web benar-benar punya apa yang
dibutuhkan lipsync dan animasi gerak. Cacat model mudah lolos ke rilis karena
avatar tetap tampil - hanya saja mulutnya tidak bergerak atau badannya kaku.

Yang diperiksa untuk TIAP model:
  1. Berkas ada dan merupakan GLB yang sah.
  2. Morph target yang dibutuhkan lipsync ada (dianggap cocok bila namanya
     sama setelah dinormalisasi seperti di Avatar3D.jsx: huruf kecil, tanpa
     karakter bukan alfanumerik - sehingga `blink.l` dan `blink_l` sama).
  3. Klip animasi yang dipakai Avatar3D.jsx ada: Idle, Talking, Thinking
     (latar) serta Greeting, Goodbye, Confused, Nodding, Shaking Head (sekali).

Pakai:
    python scripts/cek_model_3d.py
"""

from __future__ import annotations

import json
import pathlib
import re
import struct
import sys

AKAR = pathlib.Path(__file__).resolve().parent.parent
DIR_MODEL = AKAR / "webui" / "public" / "models"

# Model yang wajib ada. Kunci = nama berkas, isi = sebutan untuk pesan galat.
MODEL = {
    "sela.glb": "model lama (v1.0)",
    "sela_v2.glb": "model baru (v1.1)",
}

# Morph yang dipakai lipsync + kedip mata (lihat MORPH_ALIASES di Avatar3D.jsx).
MORPH_WAJIB = {
    "aa": ["viseme_aa", "visemeaa", "aa", "a"],
    "ih": ["viseme_ih", "visemeih", "ih", "i"],
    "u": ["viseme_u", "visemeu", "u", "ou"],
    "e": ["viseme_e", "visemee", "e", "eh"],
    "o": ["viseme_o", "visemeo", "o", "oh"],
    "kedip_kiri": ["eyeblinkleft", "blinkleft", "blinkl", "eyeclosedleft", "blinkall"],
    "kedip_kanan": ["eyeblinkright", "blinkright", "blinkr", "eyeclosedright", "blinkall"],
}

# Klip animasi yang dipakai Avatar3D.jsx.
ANIMASI_LATAR = {"Idle", "Talking", "Thinking"}
ANIMASI_SEKALI = {"Greeting", "Goodbye", "Confused", "Nodding", "Shaking Head"}

MAGIC_GLB = 0x46546C67
CHUNK_JSON = 0x4E4F534A


def normalisasi(nama: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (nama or "").lower())


def baca_json_glb(path: pathlib.Path) -> dict:
    d = path.read_bytes()
    if len(d) < 12:
        raise ValueError("berkas terlalu pendek")
    magic, _ver, total = struct.unpack("<III", d[:12])
    if magic != MAGIC_GLB:
        raise ValueError("bukan berkas GLB")
    off = 12
    while off < total:
        clen, ctype = struct.unpack("<II", d[off : off + 8])
        body = d[off + 8 : off + 8 + clen]
        if ctype == CHUNK_JSON:
            return json.loads(body.decode("utf-8"))
        off += 8 + clen + (clen % 4)
    raise ValueError("tidak ada chunk JSON")


def morph_model(g: dict) -> list[str]:
    """Kumpulkan seluruh nama morph target dari semua mesh."""
    nama: list[str] = []
    for m in g.get("meshes", []):
        tn = (m.get("extras") or {}).get("targetNames")
        if tn:
            nama.extend(tn)
        else:
            # Sebagian eksportir tidak menulis targetNames; hitung saja jumlahnya
            # lewat primitives supaya tetap terdeteksi sebagai tidak lengkap.
            for pr in m.get("primitives", []):
                if pr.get("targets"):
                    nama.extend([f"__tanpa_nama_{i}" for i in range(len(pr["targets"]))])
    return nama


def periksa(path: pathlib.Path, sebutan: str) -> list[str]:
    galat: list[str] = []
    if not path.is_file():
        return [f"{sebutan}: berkas tidak ada ({path.name})"]

    try:
        g = baca_json_glb(path)
    except Exception as e:  # noqa: BLE001
        return [f"{sebutan}: gagal dibaca - {e}"]

    nama_morph = morph_model(g)
    if not nama_morph:
        galat.append(f"{sebutan}: tidak punya morph target - lipsync tidak mungkin jalan")
    else:
        ternormal = {normalisasi(n) for n in nama_morph}
        for label, alias in MORPH_WAJIB.items():
            if not ternormal.intersection(normalisasi(a) for a in alias):
                galat.append(
                    f"{sebutan}: morph '{label}' tidak ada "
                    f"(punya: {', '.join(nama_morph)})"
                )

    nama_anim = {a.get("name") for a in g.get("animations", [])}
    hilang_latar = ANIMASI_LATAR - nama_anim
    hilang_sekali = ANIMASI_SEKALI - nama_anim
    if hilang_latar:
        galat.append(
            f"{sebutan}: animasi latar hilang: {', '.join(sorted(hilang_latar))}"
        )
    if hilang_sekali:
        galat.append(
            f"{sebutan}: animasi sekali-jalan hilang: {', '.join(sorted(hilang_sekali))}"
        )

    print(f"  {sebutan} ({path.name})")
    print(f"    morph  : {', '.join(nama_morph) or '(tidak ada)'}")
    print(f"    animasi: {', '.join(sorted(nama_anim)) or '(tidak ada)'}")
    return galat


def main() -> int:
    print(f"Memeriksa model di {DIR_MODEL}")
    galat: list[str] = []
    for nama, sebutan in MODEL.items():
        galat.extend(periksa(DIR_MODEL / nama, sebutan))
    print("")
    if galat:
        print("[HASIL] GAGAL:")
        for g in galat:
            print("  -", g)
        return 1
    print("[HASIL] LULUS - semua model punya morph lipsync dan animasi yang lengkap.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
