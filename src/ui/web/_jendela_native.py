"""Jendela native pywebview untuk SELA, dijalankan sebagai proses terpisah.

Dijalankan oleh ``launcher._open_pywebview``. Tugasnya sederhana:

1. Buka jendela pywebview.
2. Begitu jendela benar-benar tampil, tulis berkas penanda "siap" yang
   ditunggu proses induk.
3. Bila pembuatan jendela gagal (mis. runtime WebView2 rusak), tulis berkas
   penanda "gagal" lalu keluar dengan kode galat.

Dipisah ke proses tersendiri supaya kegagalan WebView2 — yang membuat
``webview.start()`` menggantung dengan jendela kosong — tidak ikut
menggantung aplikasi utama. Proses induk cukup menunggu penanda.
"""

from __future__ import annotations

import os
import sys


def main(argv: list[str] | None = None) -> int:
    params = list(sys.argv[1:] if argv is None else argv)
    if len(params) < 3:
        print(
            "pemakaian: _jendela_native.py <url> <judul> <berkas-penanda> "
            "[lebar] [tinggi] [fullscreen]"
        )
        return 2

    url = params[0]
    judul = params[1]
    penanda = params[2]
    lebar = int(params[3]) if len(params) > 3 else 1280
    tinggi = int(params[4]) if len(params) > 4 else 800
    fullscreen = len(params) > 5 and str(params[5]).strip() in ("1", "true", "True")

    def tulis(isi: str) -> None:
        try:
            with open(penanda, "w", encoding="utf-8") as f:
                f.write(isi)
        except Exception:
            pass

    try:
        import webview  # type: ignore
    except Exception as e:  # pragma: no cover - bergantung lingkungan
        tulis(f"gagal:impor:{e}")
        return 3

    # Potret (kios) memakai batas minimum vertikal agar tidak dipaksa melebar.
    min_sz = (360, 640) if lebar < tinggi else (880, 560)

    try:
        jendela = webview.create_window(
            judul,
            url,
            width=lebar,
            height=tinggi,
            min_size=min_sz,
            fullscreen=fullscreen,
            background_color="#0f172a",
        )
    except Exception as e:  # pragma: no cover
        tulis(f"gagal:buat:{e}")
        return 4

    # Penanda "siap" hanya ditulis setelah HALAMAN SELESAI DIMUAT, bukan sekadar
    # setelah loop GUI hidup. Bila runtime WebView2 rusak, jendela tetap terbuka
    # tetapi kosong dan peristiwa ini tidak pernah terjadi.
    def saat_selesai_muat() -> None:
        tulis("siap")

    try:
        jendela.events.loaded += saat_selesai_muat
    except Exception:
        pass

    start_kwargs: dict = {}
    try:
        from src.utils.resource_finder import get_assets_dir

        ikon = get_assets_dir() / "icon.png"
        if ikon.is_file():
            start_kwargs["icon"] = str(ikon)
    except Exception:
        pass

    try:
        webview.start(**start_kwargs)
    except TypeError:
        webview.start()
    except Exception as e:  # pragma: no cover
        tulis(f"gagal:mulai:{e}")
        return 5
    finally:
        # Jendela ditutup pengguna; pastikan penanda tidak tertinggal.
        try:
            os.remove(penanda)
        except Exception:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
