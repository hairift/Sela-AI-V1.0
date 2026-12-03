"""Periksa pemilih versi model 3D di antarmuka SELA memakai Chrome sungguhan.

Membuktikan janji ke pengguna, bukan sekadar membaca kode:
  1. Saat pertama dibuka, model BAWAAN (versi terbaru) yang termuat.
  2. Model itu benar-benar sampai ke adegan 3D - dibaca dari
     `window.__sela3d.berkas` yang diisi Avatar3D.jsx, bukan ditebak dari
     lalu lintas jaringan.
  3. Kartu "Model 3D SELA" muncul di Pengaturan dan menandai model aktif.
  4. Memilih versi lama langsung mengganti model TANPA memuat ulang halaman.
  5. Pilihan tersimpan di peramban dan tetap berlaku setelah halaman dimuat
     ulang.
  6. Animasi tetap berjalan setelah pergantian (avatar tidak kaku).

Pengaturan dilindungi kata sandi admin, jadi skrip ini memasukkan sandi lebih
dulu - sama seperti scripts/cek_pengaturan.py.

Pemakaian:
    python scripts/cek_model_3d_ui.py [url]
"""

from __future__ import annotations

import asyncio
import json
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import websockets

CHROME_KANDIDAT = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "google-chrome",
    "chromium",
]

SANDI_ADMIN = "cirebon250904"

SKRIP_BUKA = f"""
(() => {{
  const input = document.querySelector('input[type=password]');
  if (!input) return 'tidak-ada-input';
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  ).set;
  setter.call(input, '{SANDI_ADMIN}');
  input.dispatchEvent(new Event('input', {{ bubbles: true }}));
  input.dispatchEvent(new Event('change', {{ bubbles: true }}));
  const tombol = Array.from(document.querySelectorAll('button'))
    .find((b) => /buka pengaturan|buka|masuk/i.test(b.textContent || ''));
  if (!tombol) return 'tidak-ada-tombol';
  tombol.click();
  return 'diklik';
}})()
"""

# Keadaan adegan 3D + kartu pengaturan dalam satu pembacaan.
#
# Dua jebakan yang sudah menggigit di sini:
#  - `data-model-3d` TIDAK bisa dibaca lewat `dataset.model3d`: tanda hubung
#    hanya diubah jadi camelCase bila diikuti huruf kecil. Karena diikuti angka
#    (`-3d`), kuncinya tetap `model-3d`. Pakai `getAttribute` supaya pasti.
#  - Judul kartu memakai kelas CSS `uppercase`, dan `innerText` mengembalikan
#    teks yang SUDAH ditransformasi ("MODEL 3D SELA"). Pakai `textContent` yang
#    mengembalikan teks asli.
SKRIP_BACA = """
(() => {
  const s = window.__sela3d;
  const kartu = [...document.querySelectorAll('[data-model-3d]')].map((e) => ({
    id: e.getAttribute('data-model-3d'),
    dipakai: e.getAttribute('data-dipakai'),
  }));
  const berjalan = s
    ? Object.entries(s.actions || {}).filter(([, a]) => a && a.isRunning()).map(([n]) => n)
    : [];
  const judul = [...document.querySelectorAll('h2')].map((h) => (h.textContent || '').trim());
  return JSON.stringify({
    siap: !!s,
    berkas: s ? s.berkas : null,
    klip: s ? Object.keys(s.actions || {}).length : 0,
    tulang: s ? (s.tulang || []).length : 0,
    berjalan,
    kartu,
    judul,
    judulAda: judul.includes('Model 3D SELA'),
    tersimpan: localStorage.getItem('sela_model_3d'),
  });
})()
"""


def cari_chrome() -> str | None:
    for k in CHROME_KANDIDAT:
        if k.startswith("C:"):
            if pathlib.Path(k).is_file():
                return k
        else:
            ada = shutil.which(k)
            if ada:
                return ada
    return None


def port_bebas() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


async def main(url: str) -> int:
    chrome = cari_chrome()
    if not chrome:
        print("[LEWAT] Chrome/Edge tidak ditemukan - uji dilewati.")
        return 0

    port = port_bebas()
    profil = tempfile.mkdtemp(prefix="sela-model3d-")
    proses = subprocess.Popen(
        [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--enable-unsafe-swiftshader",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--no-sandbox",
            "--hide-scrollbars",
            "--use-fake-device-for-media-stream",
            "--use-fake-ui-for-media-stream",
            "--window-size=1280,900",
            f"--remote-debugging-port={port}",
            f"--user-data-dir={profil}",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    galat: list[str] = []
    try:
        target = None
        for _ in range(60):
            try:
                with urllib.request.urlopen(
                    f"http://127.0.0.1:{port}/json/list", timeout=1
                ) as r:
                    daftar = json.load(r)
                target = next((t for t in daftar if t.get("type") == "page"), None)
                if target:
                    break
            except Exception:
                pass
            time.sleep(0.25)
        if not target:
            print("[HASIL] GAGAL - tidak bisa terhubung ke Chrome (CDP).")
            return 1

        async with websockets.connect(
            target["webSocketDebuggerUrl"], max_size=32 * 1024 * 1024
        ) as ws:
            nomor = {"n": 0}

            async def kirim(method, params=None):
                nomor["n"] += 1
                mid = nomor["n"]
                await ws.send(
                    json.dumps({"id": mid, "method": method, "params": params or {}})
                )
                while True:
                    balas = json.loads(await ws.recv())
                    if balas.get("id") == mid:
                        return balas.get("result", {})

            await kirim("Page.enable")
            await kirim("Runtime.enable")

            async def evalx(expr):
                r = await kirim(
                    "Runtime.evaluate",
                    {"expression": expr, "returnByValue": True, "awaitPromise": True},
                )
                return r.get("result", {}).get("value")

            async def tunggu(expr, batas=45.0, jeda=1.0):
                """Tunggu sampai ekspresi bernilai benar (maks `batas` detik)."""
                habis = time.time() + batas
                while time.time() < habis:
                    if await evalx(expr):
                        return True
                    await asyncio.sleep(jeda)
                return False

            async def baca():
                v = await evalx(SKRIP_BACA)
                try:
                    return json.loads(v)
                except Exception:
                    return {}

            print("[CDP] membuka halaman utama")
            await kirim("Page.navigate", {"url": url})
            if not await tunggu("!!window.__sela3d", batas=90):
                print("[HASIL] GAGAL - adegan 3D tidak siap dalam 90 detik.")
                return 1

            print("")
            print("1) Model bawaan saat pertama dibuka")
            d = await baca()
            print(f"   berkas aktif : {d.get('berkas')}")
            print(f"   klip animasi : {d.get('klip')}  | tulang: {d.get('tulang')}")
            print(f"   animasi jalan: {d.get('berjalan')}")
            print(f"   kunci simpan : {d.get('tersimpan')!r} (harus None)")
            if d.get("berkas") != "sela_v2.glb":
                galat.append(
                    f"model bawaan harus sela_v2.glb (v1.1), ternyata {d.get('berkas')}"
                )
            if d.get("tersimpan") is not None:
                galat.append("pengguna baru tidak seharusnya punya pilihan tersimpan")
            if not d.get("berjalan"):
                galat.append("tidak ada animasi berjalan pada model bawaan")

            print("")
            print("2) Buka Pengaturan (gerbang admin) dan periksa kartu Model 3D")
            await kirim("Page.navigate", {"url": f"{url.rstrip('/')}/?halaman=pengaturan"})
            # Tunggu gerbang admin muncul, lalu masukkan sandi.
            for _ in range(60):
                if await evalx("!!document.querySelector('input[type=password]')"):
                    break
                await asyncio.sleep(0.5)
            print(f"   gerbang admin: {await evalx(SKRIP_BUKA)}")
            await tunggu("[...document.querySelectorAll('h2')].some(h => (h.textContent||'').trim() === 'Model 3D SELA')", batas=45)
            d = await baca()
            print(f"   kartu ada    : {d.get('judulAda')}")
            print(f"   pilihan      : {d.get('kartu')}")
            if not d.get("judulAda"):
                galat.append("kartu 'Model 3D SELA' tidak muncul di Pengaturan")
            kartu = d.get("kartu") or []
            if len(kartu) != 2:
                galat.append(f"seharusnya ada 2 pilihan model, ternyata {len(kartu)}")
            aktif = [k["id"] for k in kartu if k["dipakai"] == "1"]
            if aktif and aktif != ["v11"]:
                galat.append(f"model aktif awal harus v11, ternyata {aktif}")

            print("")
            print("3) Pilih versi lama (v1.0), lalu kembali ke beranda")
            await evalx(
                "(() => { const b = document.querySelector('[data-model-3d=\"v10\"]');"
                "if (b) b.click(); return !!b })()"
            )
            await asyncio.sleep(1.5)
            simpan = await evalx("localStorage.getItem('sela_model_3d')")
            print(f"   kunci simpan : {simpan!r} (harus 'v10')")
            if simpan != "v10":
                galat.append("pilihan v1.0 tidak tersimpan di peramban")
            # Kembali ke beranda lewat tombol Kembali (bukan muat ulang).
            await evalx(
                "(() => { const b = document.querySelector('button[aria-label=\"Kembali\"]');"
                "if (b) b.click(); return !!b })()"
            )
            if not await tunggu(
                "window.__sela3d && window.__sela3d.berkas === 'sela.glb'", batas=90
            ):
                print("   [gagal] model tidak berganti ke sela.glb dalam 90 detik")
            d = await baca()
            print(f"   berkas aktif : {d.get('berkas')}")
            print(f"   animasi jalan: {d.get('berjalan')}")
            if d.get("berkas") != "sela.glb":
                galat.append(
                    f"setelah memilih v1.0, berkas harus sela.glb, ternyata {d.get('berkas')}"
                )
            if not d.get("berjalan"):
                galat.append("tidak ada animasi berjalan setelah ganti ke model lama")

            print("")
            print("4) Muat ulang halaman - pilihan harus bertahan")
            await kirim("Page.reload", {"ignoreCache": False})
            if not await tunggu(
                "window.__sela3d && window.__sela3d.berkas === 'sela.glb'", batas=90
            ):
                print("   [gagal] setelah muat ulang model tidak termuat")
            d = await baca()
            print(f"   berkas aktif : {d.get('berkas')}")
            print(f"   kunci simpan : {d.get('tersimpan')!r} (harus 'v10')")
            if d.get("tersimpan") != "v10":
                galat.append("pilihan hilang setelah halaman dimuat ulang")
            if d.get("berkas") != "sela.glb":
                galat.append(
                    f"setelah muat ulang harus tetap sela.glb, ternyata {d.get('berkas')}"
                )

            print("")
            print("5) Kembali ke versi terbaru (v1.1) - pilihan bisa dibalik")
            await kirim("Page.navigate", {"url": f"{url.rstrip('/')}/?halaman=pengaturan"})
            # Tunggu gerbang admin atau halaman pengaturan terbuka.
            for _ in range(60):
                if await evalx(
                    "!!document.querySelector('input[type=password]') || [...document.querySelectorAll('h2')].some(h => (h.textContent||'').trim() === 'Model 3D SELA')"
                ):
                    break
                await asyncio.sleep(0.5)
            if await evalx("!!document.querySelector('input[type=password]')"):
                await evalx(SKRIP_BUKA)
            await tunggu("[...document.querySelectorAll('h2')].some(h => (h.textContent||'').trim() === 'Model 3D SELA')", batas=45)
            d = await baca()
            aktif = [k["id"] for k in (d.get("kartu") or []) if k["dipakai"] == "1"]
            print(f"   kartu menandai aktif: {aktif} (harus ['v10'])")
            if aktif != ["v10"]:
                galat.append(f"kartu harus menandai v10 aktif, ternyata {aktif}")
            await evalx(
                "(() => { const b = document.querySelector('[data-model-3d=\"v11\"]');"
                "if (b) b.click(); return !!b })()"
            )
            await evalx(
                "(() => { const b = document.querySelector('button[aria-label=\"Kembali\"]');"
                "if (b) b.click(); return !!b })()"
            )
            if not await tunggu(
                "window.__sela3d && window.__sela3d.berkas === 'sela_v2.glb'", batas=90
            ):
                print("   [gagal] tidak kembali ke sela_v2.glb")
            d = await baca()
            print(f"   berkas aktif : {d.get('berkas')}")
            print(f"   animasi jalan: {d.get('berjalan')}")
            if d.get("berkas") != "sela_v2.glb":
                galat.append(f"harus kembali ke sela_v2.glb, ternyata {d.get('berkas')}")
            if not d.get("berjalan"):
                galat.append("tidak ada animasi berjalan setelah kembali ke model baru")
    finally:
        proses.terminate()
        try:
            proses.wait(timeout=5)
        except Exception:
            proses.kill()
        shutil.rmtree(profil, ignore_errors=True)

    print("")
    if galat:
        print("[HASIL] GAGAL:")
        for g in galat:
            print("  -", g)
        return 1
    print("[HASIL] LULUS - kedua versi model 3D bisa dipilih, tersimpan, dan beranimasi.")
    return 0


if __name__ == "__main__":
    alamat = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
    sys.exit(asyncio.run(main(alamat)))
