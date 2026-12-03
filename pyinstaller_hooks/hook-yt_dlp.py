# -*- mode: python ; coding: utf-8 -*-
"""Hook PyInstaller untuk paket ``yt_dlp``.

``yt_dlp`` memuat ekstraktor (termasuk YouTube) dan penangan jaringan secara
dinamis saat runtime, sehingga analisis impor statis PyInstaller bisa
melewatkannya pada bundel rilis (`.exe` / `.deb` / `.dmg`).
"""

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

hiddenimports = collect_submodules("yt_dlp")
datas = collect_data_files("yt_dlp")
