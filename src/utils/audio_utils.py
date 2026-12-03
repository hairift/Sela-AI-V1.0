import asyncio
import ctypes
import ctypes.util
import os
import re
import subprocess
import sys
from typing import Any

import numpy as np
import sounddevice as sd

from src.logging import get_logger

logger = get_logger()


class ALSAErrorSuppressor:
    """
    ALSA 错误输出抑制器。

    在 Linux 系统上，ALSA 库会输出大量警告和错误信息到 stderr，
    这些信息会干扰终端输出。此上下文管理器可临时抑制这些输出。

    用法:
        with ALSAErrorSuppressor():
            # 执行 PyAudio 初始化等操作
            audio = pyaudio.PyAudio()

    注意:
        - 仅在 Linux 系统上生效
        - 在 Windows/macOS 上无操作
        - 退出上下文时会恢复 stderr
    """

    def __init__(self):
        self._old_stderr = None
        self._devnull = None
        self._is_linux = sys.platform.startswith("linux")

    def __enter__(self):
        if not self._is_linux:
            return self

        try:
            self._old_stderr = os.dup(2)
            self._devnull = os.open("/dev/null", os.O_WRONLY)
            os.dup2(self._devnull, 2)
        except OSError:
            # 如果无法操作文件描述符，静默失败
            self._old_stderr = None
            self._devnull = None

        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if not self._is_linux:
            return False

        if self._old_stderr is not None:
            try:
                os.dup2(self._old_stderr, 2)
                os.close(self._old_stderr)
            except OSError:
                pass

        if self._devnull is not None:
            try:
                os.close(self._devnull)
            except OSError:
                pass

        return False  # 不抑制异常


def suppress_alsa_errors():
    """返回 ALSA 错误抑制器上下文管理器."""
    return ALSAErrorSuppressor()


# 可选：屏蔽常见虚拟/聚合设备（默认不选它们）
_VIRTUAL_PATTERNS = [
    r"blackhole",
    r"aggregate",
    r"multi[-\s]?output",  # macOS
    r"monitor",
    r"echo[-\s]?cancel",  # Linux Pulse/PipeWire
    r"vb[-\s]?cable",
    r"voicemeeter",
    r"cable (input|output)",  # Windows
    r"loopback",
]


def _is_virtual(name: str) -> bool:
    n = name.casefold()
    return any(re.search(pat, n) for pat in _VIRTUAL_PATTERNS)


def downmix_to_mono(
    pcm: np.ndarray | bytes,
    *,
    keepdims: bool = True,
    dtype: np.dtype | str = np.int16,
    in_channels: int | None = None,
) -> np.ndarray | bytes:
    """将任意格式的音频下混为单声道.

    支持两种输入:
    1. np.ndarray: 形状 (N,) 或 (N, C) 的 PCM 数组
    2. bytes: PCM 字节流 (需指定 dtype 和 in_channels)

    Args:
        pcm: 输入音频数据 (ndarray 或 bytes)
        keepdims: True 返回 (N,1)，False 返回 (N,) (仅 ndarray 输入)
        dtype: PCM 数据类型 (仅 bytes 输入时使用)
        in_channels: 输入声道数 (仅 bytes 输入时必需)

    Returns:
        单声道音频数据 (与输入类型相同)

    Examples:
        >>> # ndarray 输入
        >>> stereo = np.random.randint(-32768, 32767, (1000, 2), dtype=np.int16)
        >>> mono = downmix_to_mono(stereo, keepdims=False)  # shape: (1000,)

        >>> # bytes 输入
        >>> stereo_bytes = b'...'  # 立体声 PCM 数据
        >>> mono_bytes = downmix_to_mono(stereo_bytes, dtype=np.int16, in_channels=2)
    """
    # bytes 输入: 转换 -> 处理 -> 转回 bytes
    if isinstance(pcm, bytes):
        if in_channels is None:
            raise ValueError("bytes 输入必须指定 in_channels 参数")
        arr = np.frombuffer(pcm, dtype=dtype).reshape(-1, in_channels)
        mono_arr = downmix_to_mono(arr, keepdims=False)  # bytes 输出不需要 keepdims
        return mono_arr.tobytes()

    # ndarray 输入: 直接处理
    x = np.asarray(pcm)
    if x.ndim == 1:
        return x[:, None] if keepdims else x

    # 已经是单声道
    if x.shape[1] == 1:
        return x if keepdims else x[:, 0]

    # 多声道下混
    if np.issubdtype(x.dtype, np.integer):
        # 先转浮点求平均，再四舍五入回原整数类型，避免溢出
        y = np.rint(x.astype(np.float32).mean(axis=1))
        info = np.iinfo(x.dtype)
        y = np.clip(y, info.min, info.max).astype(x.dtype)
    else:
        # 浮点：保持原 dtype（比如 float32），避免默认为 float64
        y = x.mean(axis=1, dtype=x.dtype)

    return y[:, None] if keepdims else y


def safe_queue_put(
    queue: asyncio.Queue, item: Any, replace_oldest: bool = True
) -> bool:
    """安全地将项目放入队列，队列满时可选择丢弃最旧数据.

    Args:
        queue: asyncio.Queue 对象
        item: 要入队的数据
        replace_oldest: True=队列满时丢弃最旧数据并放入新数据, False=直接丢弃新数据

    Returns:
        True=成功入队, False=队列满且未入队
    """
    try:
        queue.put_nowait(item)
        return True
    except asyncio.QueueFull:
        if replace_oldest:
            try:
                queue.get_nowait()  # 丢弃最旧的
                queue.put_nowait(item)  # 放入新数据
                return True
            except asyncio.QueueEmpty:
                # 理论上不会发生,但保险起见
                queue.put_nowait(item)
                return True
        return False


def upmix_mono_to_channels(mono_data: np.ndarray, num_channels: int) -> np.ndarray:
    """将单声道音频上混到多声道（复制到所有声道）

    Args:
        mono_data: 单声道音频数据，形状 (N,)
        num_channels: 目标声道数

    Returns:
        多声道音频数据，形状 (N, num_channels)
    """
    if num_channels == 1:
        return mono_data.reshape(-1, 1)

    # 复制单声道到所有声道
    return np.tile(mono_data.reshape(-1, 1), (1, num_channels))


def _valid(devs: list[dict], idx: int, kind: str, include_virtual: bool) -> bool:
    if not isinstance(idx, int) or idx < 0 or idx >= len(devs):
        return False
    d = devs[idx]
    key = "max_input_channels" if kind == "input" else "max_output_channels"
    if int(d.get(key, 0)) <= 0:
        return False
    if not include_virtual and _is_virtual(d.get("name", "")):
        return False
    return True


def refresh_portaudio_devices(*, reinitialize: bool = True) -> list[dict]:
    """重新枚举 PortAudio 设备列表（热插拔友好）.

    调用方须先停掉本进程内所有 sounddevice 流，再调本函数；
    有活跃流时 ``sd._terminate`` 不安全。

    Args:
        reinitialize: True 时尝试 ``_terminate`` + ``_initialize`` 强制
            重建 PortAudio 上下文（有利于 macOS 后连蓝牙出现在列表中）。
            失败则降级为普通 ``query_devices``。

    Returns:
        设备信息 dict 列表（与 ``list(sd.query_devices())`` 同形）
    """
    if reinitialize:
        terminate = getattr(sd, "_terminate", None)
        initialize = getattr(sd, "_initialize", None)
        if callable(terminate) and callable(initialize):
            try:
                terminate()
                initialize()
                logger.info("PortAudio 已重新初始化，准备重新枚举设备")
            except Exception as e:
                logger.warning(
                    f"PortAudio 重初始化失败，降级为普通枚举: {e}",
                    exc_info=True,
                )
        else:
            logger.debug("当前 sounddevice 无 _terminate/_initialize，跳过重初始化")

    try:
        devices = list(sd.query_devices())
    except Exception as e:
        logger.error(f"query_devices 失败: {e}", exc_info=True)
        return []

    logger.info(f"音频设备枚举完成: {len(devices)} 个")
    return devices


def _hostapi_names() -> dict[int, str]:
    """Peta indeks hostapi -> nama hostapi PortAudio."""
    try:
        return {
            i: str(h.get("name", ""))
            for i, h in enumerate(sd.query_hostapis())
        }
    except Exception:
        return {}


def _hostapi_priority(hostapi_name: str) -> int:
    """Urutan prioritas hostapi (angka lebih kecil lebih diutamakan)."""
    low = (hostapi_name or "").lower()
    if sys.platform == "win32":
        if "wasapi" in low:
            return 0
        if "directsound" in low:
            return 1
        if "mme" in low:
            return 2
        return 3
    if sys.platform.startswith("linux"):
        if "pipewire" in low:
            return 0
        if "pulse" in low:
            return 1
        if "alsa" in low:
            return 2
        return 3
    return 0


def _short_hostapi(hostapi_name: str) -> str:
    low = (hostapi_name or "").lower()
    if "wasapi" in low:
        return "WASAPI"
    if "directsound" in low:
        return "DirectSound"
    if "wdm-ks" in low:
        return "WDM-KS"
    if "mme" in low:
        return "MME"
    if "pipewire" in low:
        return "PipeWire"
    if "pulse" in low:
        return "Pulse"
    if "alsa" in low:
        return "ALSA"
    if "core audio" in low:
        return "CoreAudio"
    return hostapi_name or "Audio"


def _clean_device_label(name: str) -> str:
    txt = str(name or "").strip()
    for suffix in (" (默认)", " (Bawaan Sistem)", " (Bawaan)", " (Default)"):
        if txt.endswith(suffix):
            txt = txt[: -len(suffix)].strip()
    return txt


def _preferred_default_indices(kind: str) -> list[int]:
    """Kandidat indeks perangkat default OS, mengutamakan WASAPI di Windows."""
    candidates: list[int] = []
    key = "default_input_device" if kind == "input" else "default_output_device"
    try:
        hostapis = list(sd.query_hostapis())
        ranked = sorted(
            enumerate(hostapis),
            key=lambda item: _hostapi_priority(str(item[1].get("name", ""))),
        )
        for _, h in ranked:
            idx = h.get(key)
            if isinstance(idx, int) and idx >= 0 and idx not in candidates:
                candidates.append(idx)
    except Exception:
        pass
    try:
        sd_def = sd.default.device
        if sd_def is not None:
            idx = int(sd_def[0] if kind == "input" else sd_def[1])
            if idx >= 0 and idx not in candidates:
                candidates.append(idx)
    except Exception:
        pass
    return candidates


def get_system_default_audio_signature() -> tuple[str, str]:
    """Ambil tanda pengenal ringan perangkat output/input default OS tanpa mereset PortAudio."""
    if sys.platform == "win32":
        return _win32_default_audio_signature()
    if sys.platform.startswith("linux"):
        return _linux_default_audio_signature()
    if sys.platform == "darwin":
        return _macos_default_audio_signature()
    return ("", "")


def _win32_default_audio_signature() -> tuple[str, str]:
    """Baca endpoint ID Core Audio Windows (eRender, eCapture) via ctypes tanpa pycaw."""
    try:
        import ctypes.wintypes as w

        class _GUID(ctypes.Structure):
            _fields_ = [
                ("Data1", w.DWORD),
                ("Data2", w.WORD),
                ("Data3", w.WORD),
                ("Data4", ctypes.c_ubyte * 8),
            ]

        clsid_enum = _GUID(
            0xBCDE0395,
            0xE52F,
            0x467C,
            (ctypes.c_ubyte * 8)(0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E),
        )
        iid_enum = _GUID(
            0xA95664D2,
            0x9614,
            0x4F35,
            (ctypes.c_ubyte * 8)(0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6),
        )
        ole32 = ctypes.OleDLL("ole32")
        hr_init = ole32.CoInitializeEx(None, 2)  # COINIT_APARTMENTTHREADED
        should_uninit = hr_init in (0, 1)
        try:
            enum_ptr = ctypes.c_void_p()
            hr = ole32.CoCreateInstance(
                ctypes.byref(clsid_enum),
                None,
                1,
                ctypes.byref(iid_enum),
                ctypes.byref(enum_ptr),
            )
            if hr != 0 or not enum_ptr.value:
                return ("", "")
            vt = ctypes.cast(
                ctypes.cast(enum_ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0],
                ctypes.POINTER(ctypes.c_void_p),
            )
            get_def = ctypes.WINFUNCTYPE(
                ctypes.c_long,
                ctypes.c_void_p,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.POINTER(ctypes.c_void_p),
            )(vt[4])
            rel_enum = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(vt[2])
            ids = []
            try:
                for flow in (0, 1):
                    dev_ptr = ctypes.c_void_p()
                    if get_def(enum_ptr, flow, 0, ctypes.byref(dev_ptr)) == 0 and dev_ptr.value:
                        dvt = ctypes.cast(
                            ctypes.cast(
                                dev_ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))
                            )[0],
                            ctypes.POINTER(ctypes.c_void_p),
                        )
                        get_id = ctypes.WINFUNCTYPE(
                            ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(ctypes.c_wchar_p)
                        )(dvt[5])
                        rel_dev = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(dvt[2])
                        pwstr = ctypes.c_wchar_p()
                        try:
                            if get_id(dev_ptr, ctypes.byref(pwstr)) == 0 and pwstr.value:
                                ids.append(pwstr.value)
                            else:
                                ids.append("")
                        finally:
                            if pwstr.value:
                                ole32.CoTaskMemFree(pwstr)
                            rel_dev(dev_ptr)
                    else:
                        ids.append("")
                return (ids[0], ids[1])
            finally:
                rel_enum(enum_ptr)
        finally:
            if should_uninit:
                ole32.CoUninitialize()
    except Exception:
        return ("", "")


def _linux_default_audio_signature() -> tuple[str, str]:
    try:
        out_sink = subprocess.run(
            ["pactl", "get-default-sink"], capture_output=True, text=True, timeout=0.8
        )
        in_src = subprocess.run(
            ["pactl", "get-default-source"], capture_output=True, text=True, timeout=0.8
        )
        if out_sink.returncode == 0 or in_src.returncode == 0:
            return (out_sink.stdout.strip(), in_src.stdout.strip())
    except Exception:
        pass
    return ("", "")


def _macos_default_audio_signature() -> tuple[str, str]:
    try:
        lib_path = ctypes.util.find_library("CoreAudio")
        if not lib_path:
            return ("", "")
        ca = ctypes.CDLL(lib_path)

        class _PropAddr(ctypes.Structure):
            _fields_ = [
                ("mSelector", ctypes.c_uint32),
                ("mScope", ctypes.c_uint32),
                ("mElement", ctypes.c_uint32),
            ]

        res = []
        for selector in (0x644F7574, 0x64496E20):  # 'dOut', 'dIn '
            addr = _PropAddr(selector, 0x676C6F62, 0)  # kAudioObjectPropertyScopeGlobal
            dev_id = ctypes.c_uint32(0)
            sz = ctypes.c_uint32(ctypes.sizeof(dev_id))
            err = ca.AudioObjectGetPropertyData(
                1, ctypes.byref(addr), 0, None, ctypes.byref(sz), ctypes.byref(dev_id)
            )
            res.append(str(dev_id.value) if err == 0 else "")
        return (res[0], res[1])
    except Exception:
        return ("", "")


def list_audio_devices(
    *, include_virtual: bool = True
) -> dict[str, list[dict[str, Any]]]:
    """列出输入/输出设备（设置页与调试用）.

    不主动重初始化 PortAudio；需要热插拔刷新时先
    ``refresh_portaudio_devices()``，再调本函数。

    Returns:
        ``{"input": [...], "output": [...]}``，每项含 index/name/raw_name/label/is_default/hostapi/sample_rate/channels
    """
    try:
        devices = list(sd.query_devices())
    except Exception as e:
        logger.error(f"列出音频设备失败: {e}", exc_info=True)
        return {"input": [], "output": []}

    hostapis = _hostapi_names()
    default_inputs = _preferred_default_indices("input")
    default_outputs = _preferred_default_indices("output")
    primary_def_in = default_inputs[0] if default_inputs else None
    primary_def_out = default_outputs[0] if default_outputs else None

    raw_inputs: list[dict[str, Any]] = []
    raw_outputs: list[dict[str, Any]] = []

    for i, d in enumerate(devices):
        name = _clean_device_label(d.get("name", "Unknown"))
        if not include_virtual and _is_virtual(name):
            continue
        sr = d.get("default_samplerate", 48000)
        sample_rate = int(sr) if isinstance(sr, (int, float)) else 48000
        idx = int(d.get("index", i))
        hname = hostapis.get(int(d.get("hostapi", 0)), "")
        prio = _hostapi_priority(hname)
        short_api = _short_hostapi(hname)

        in_ch = int(d.get("max_input_channels", 0) or 0)
        out_ch = int(d.get("max_output_channels", 0) or 0)

        if in_ch > 0:
            is_def = idx == primary_def_in
            raw_inputs.append(
                {
                    "index": idx,
                    "name": name,
                    "raw_name": name,
                    "label": f"{name} [{short_api}]" + (" (Bawaan Sistem)" if is_def else ""),
                    "is_default": is_def,
                    "hostapi": hname,
                    "sample_rate": sample_rate,
                    "channels": in_ch,
                    "_prio": prio,
                }
            )
        if out_ch > 0:
            is_def = idx == primary_def_out
            raw_outputs.append(
                {
                    "index": idx,
                    "name": name,
                    "raw_name": name,
                    "label": f"{name} [{short_api}]" + (" (Bawaan Sistem)" if is_def else ""),
                    "is_default": is_def,
                    "hostapi": hname,
                    "sample_rate": sample_rate,
                    "channels": out_ch,
                    "_prio": prio,
                }
            )

    def _dedup(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        # Urutkan berdasarkan prioritas hostapi (WASAPI duluan di Windows) lalu dedup nama identik
        rows_sorted = sorted(rows, key=lambda r: (0 if r["is_default"] else 1, r["_prio"], r["index"]))
        seen_names: set[str] = set()
        kept: list[dict[str, Any]] = []
        for item in rows_sorted:
            key = item["raw_name"].casefold()
            if key in seen_names:
                continue
            seen_names.add(key)
            clean_item = {k: v for k, v in item.items() if k != "_prio"}
            kept.append(clean_item)
        return kept

    return {"input": _dedup(raw_inputs), "output": _dedup(raw_outputs)}


def find_device_by_name(
    kind: str, device_name: str, *, include_virtual: bool = False
) -> dict[str, Any] | None:
    """按名称查找设备（优先选择高质量主机 API 如 WASAPI）."""
    assert kind in ("input", "output")

    try:
        devices = list(sd.query_devices())
    except Exception:
        return None

    hostapis = _hostapi_names()
    key_channels = "max_input_channels" if kind == "input" else "max_output_channels"
    search_name = _clean_device_label(device_name).casefold()
    if not search_name:
        return None

    def _pack_match(i: int, d: dict) -> dict[str, Any]:
        sr = d.get("default_samplerate", None)
        return {
            "index": int(d.get("index", i)),
            "name": _clean_device_label(d.get("name", "Unknown")),
            "sample_rate": int(sr) if isinstance(sr, (int, float)) else None,
            "channels": int(d.get(key_channels, 0)),
        }

    def _ranked_valid():
        valid_items = []
        for i, d in enumerate(devices):
            if not _valid(devices, i, kind, include_virtual):
                continue
            prio = _hostapi_priority(hostapis.get(int(d.get("hostapi", 0)), ""))
            valid_items.append((prio, i, d))
        valid_items.sort(key=lambda t: (t[0], t[1]))
        return valid_items

    ranked = _ranked_valid()

    # 1. Kecocokan persis (prioritas WASAPI)
    for _, i, d in ranked:
        if _clean_device_label(d.get("name", "")).casefold() == search_name:
            return _pack_match(i, d)

    # 2. Kecocokan prefiks / sub-string (menangani pemotongan 31 karakter MME vs WASAPI)
    for _, i, d in ranked:
        device_full_name = _clean_device_label(d.get("name", "")).casefold()
        if (
            device_full_name.startswith(search_name)
            or search_name.startswith(device_full_name)
            or search_name in device_full_name
            or device_full_name in search_name
        ):
            return _pack_match(i, d)

    return None


def select_audio_device(
    kind: str, *, include_virtual: bool = False
) -> dict[str, Any] | None:
    """Pilih perangkat audio default sistem secara dinamis (utamakan WASAPI di Windows)."""
    assert kind in ("input", "output")

    try:
        devices = list(sd.query_devices())
    except Exception:
        return None

    key_channels = "max_input_channels" if kind == "input" else "max_output_channels"
    hostapis = _hostapi_names()

    def pack(idx: int, base: dict | None = None) -> dict[str, Any] | None:
        if base is None:
            if not _valid(devices, idx, kind, include_virtual):
                return None
            d = devices[idx]
        else:
            d = base
            if not include_virtual and _is_virtual(d.get("name", "")):
                return None
            if int(d.get(key_channels, 0) or 0) <= 0:
                return None
        sr = d.get("default_samplerate", None)
        return {
            "index": int(d.get("index", idx)),
            "name": _clean_device_label(d.get("name", "Unknown")),
            "sample_rate": int(sr) if isinstance(sr, (int, float)) else None,
            "channels": int(d.get(key_channels, 0)),
        }

    # 1. Endpoint default per prioritas HostAPI (Windows WASAPI duluan agar mengikuti TV/BT!)
    for idx in _preferred_default_indices(kind):
        packed = pack(idx)
        if packed:
            return packed

    # 2. Cadangan: rekomendasi sounddevice default
    try:
        info = sd.query_devices(kind=kind)
        packed = pack(int(info.get("index")), base=info)
        if packed:
            return packed
    except Exception:
        logger.debug(f"查询系统默认{kind}设备失败，尝试兜底策略")

    # 3. Fallback: perangkat non-virtual pertama dengan prioritas HostAPI terbaik
    ranked = sorted(
        enumerate(devices),
        key=lambda item: (_hostapi_priority(hostapis.get(int(item[1].get("hostapi", 0)), "")), item[0]),
    )
    for i, _d in ranked:
        if _valid(devices, i, kind, include_virtual):
            return pack(i)

    return None
