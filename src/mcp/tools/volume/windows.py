"""Windows 音量后端（pycaw/comtypes dengan fallback ctypes langsung untuk speaker aktif terkini）."""

from __future__ import annotations

import ctypes
import ctypes.wintypes as w
from typing import Any

from src.logging import get_logger

logger = get_logger()


class _GUID(ctypes.Structure):
    _fields_ = [
        ("Data1", w.DWORD),
        ("Data2", w.WORD),
        ("Data3", w.WORD),
        ("Data4", ctypes.c_ubyte * 8),
    ]


_CLSID_MMDEVICE_ENUMERATOR = _GUID(
    0xBCDE0395, 0xE52F, 0x467C, (ctypes.c_ubyte * 8)(0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E)
)
_IID_IMMDEVICE_ENUMERATOR = _GUID(
    0xA95664D2, 0x9614, 0x4F35, (ctypes.c_ubyte * 8)(0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6)
)
_IID_IAUDIO_ENDPOINT_VOLUME = _GUID(
    0x5CDF2C82, 0x841E, 0x4546, (ctypes.c_ubyte * 8)(0x97, 0x22, 0x0C, 0xF7, 0x40, 0x78, 0x22, 0x9A)
)


def _ctypes_endpoint_volume(action: str, level: int | None = None) -> int | None:
    """Baca/atur volume endpoint render default aktif lewat Core Audio COM murni."""
    ole32 = ctypes.OleDLL("ole32")
    hr_init = ole32.CoInitializeEx(None, 2)
    should_uninit = hr_init in (0, 1)
    try:
        enum_ptr = ctypes.c_void_p()
        if (
            ole32.CoCreateInstance(
                ctypes.byref(_CLSID_MMDEVICE_ENUMERATOR),
                None,
                1,
                ctypes.byref(_IID_IMMDEVICE_ENUMERATOR),
                ctypes.byref(enum_ptr),
            )
            != 0
            or not enum_ptr.value
        ):
            return None
        evt = ctypes.cast(
            ctypes.cast(enum_ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0],
            ctypes.POINTER(ctypes.c_void_p),
        )
        get_def = ctypes.WINFUNCTYPE(
            ctypes.c_long,
            ctypes.c_void_p,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.POINTER(ctypes.c_void_p),
        )(evt[4])
        rel_enum = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(evt[2])
        dev_ptr = ctypes.c_void_p()
        try:
            if get_def(enum_ptr, 0, 0, ctypes.byref(dev_ptr)) != 0 or not dev_ptr.value:
                return None
            dvt = ctypes.cast(
                ctypes.cast(dev_ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0],
                ctypes.POINTER(ctypes.c_void_p),
            )
            activate = ctypes.WINFUNCTYPE(
                ctypes.c_long,
                ctypes.c_void_p,
                ctypes.POINTER(_GUID),
                w.DWORD,
                ctypes.c_void_p,
                ctypes.POINTER(ctypes.c_void_p),
            )(dvt[3])
            rel_dev = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(dvt[2])
            vol_ptr = ctypes.c_void_p()
            try:
                if (
                    activate(
                        dev_ptr,
                        ctypes.byref(_IID_IAUDIO_ENDPOINT_VOLUME),
                        23,  # CLSCTX_ALL
                        None,
                        ctypes.byref(vol_ptr),
                    )
                    != 0
                    or not vol_ptr.value
                ):
                    return None
                vvt = ctypes.cast(
                    ctypes.cast(vol_ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0],
                    ctypes.POINTER(ctypes.c_void_p),
                )
                rel_vol = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(vvt[2])
                try:
                    if action == "get":
                        get_scalar = ctypes.WINFUNCTYPE(
                            ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(ctypes.c_float)
                        )(vvt[9])
                        val = ctypes.c_float()
                        if get_scalar(vol_ptr, ctypes.byref(val)) == 0:
                            return int(round(max(0.0, min(1.0, val.value)) * 100))
                        return None
                    set_scalar = ctypes.WINFUNCTYPE(
                        ctypes.c_long, ctypes.c_void_p, ctypes.c_float, ctypes.c_void_p
                    )(vvt[7])
                    scalar = max(0.0, min(1.0, float(level or 0) / 100.0))
                    set_scalar(vol_ptr, scalar, None)
                    return int(round(scalar * 100))
                finally:
                    rel_vol(vol_ptr)
            finally:
                rel_dev(dev_ptr)
        finally:
            rel_enum(enum_ptr)
    finally:
        if should_uninit:
            ole32.CoUninitialize()


class WindowsVolumeBackend:
    def __init__(self) -> None:
        self._module_cache: dict[str, Any] = {}
        self.volume_control = None
        self._init()

    def _lazy_import(self, module_name: str, attr: str | None = None) -> Any:
        if module_name in self._module_cache:
            module = self._module_cache[module_name]
        else:
            module = __import__(
                module_name, fromlist=["*"] if "." in module_name else []
            )
            self._module_cache[module_name] = module
        if attr:
            return getattr(module, attr)
        return module

    def _resolve_pycaw_control(self):
        POINTER = self._lazy_import("ctypes", "POINTER")
        cast = self._lazy_import("ctypes", "cast")
        CLSCTX_ALL = self._lazy_import("comtypes", "CLSCTX_ALL")
        AudioUtilities = self._lazy_import("pycaw.pycaw", "AudioUtilities")
        IAudioEndpointVolume = self._lazy_import(
            "pycaw.pycaw", "IAudioEndpointVolume"
        )
        devices = AudioUtilities.GetSpeakers()
        interface = devices.Activate(
            IAudioEndpointVolume._iid_, CLSCTX_ALL, None
        )
        return cast(interface, POINTER(IAudioEndpointVolume))

    def _init(self) -> None:
        try:
            self.volume_control = self._resolve_pycaw_control()
            logger.debug("Windows音量控制初始化成功 (pycaw)")
        except Exception as e:
            # Fallback ctypes langsung tanpa pycaw/comtypes
            if _ctypes_endpoint_volume("get") is not None:
                self.volume_control = None
                logger.debug(f"Windows音量控制改用 CoreAudio ctypes ({e})")
                return
            logger.error(f"Windows音量控制初始化失败: {e}", exc_info=True)
            raise

    def get_volume(self) -> int:
        try:
            res = _ctypes_endpoint_volume("get")
            if res is not None:
                return res
            ctrl = self._resolve_pycaw_control()
            return int(round(ctrl.GetMasterVolumeLevelScalar() * 100))
        except Exception as e:
            logger.warning(f"获取Windows音量失败: {e}", exc_info=True)
            return 70

    def set_volume(self, volume: int) -> None:
        try:
            if _ctypes_endpoint_volume("set", volume) is not None:
                return
            ctrl = self._resolve_pycaw_control()
            ctrl.SetMasterVolumeLevelScalar(volume / 100.0, None)
        except Exception as e:
            logger.warning(f"设置Windows音量失败: {e}", exc_info=True)
