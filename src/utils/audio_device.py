"""音频设备管理器.

职责：
- 设备发现和选择
- 配置持久化（按设备名称，而非 ID）
- 设备信息查询
"""

from dataclasses import dataclass

from src.constants.constants import AudioConfig
from src.logging import get_logger
from src.utils.audio_utils import find_device_by_name, select_audio_device
from src.utils.config_manager import ConfigManager

logger = get_logger()


@dataclass
class DeviceConfig:
    """设备配置数据类"""

    input_device_id: int
    output_device_id: int
    input_sample_rate: int
    output_sample_rate: int
    input_channels: int
    output_channels: int
    input_frame_size: int
    output_frame_size: int
    input_device_name: str = ""
    output_device_name: str = ""


class AudioDeviceManager:
    """音频设备管理器（无状态，纯逻辑）"""

    def __init__(self, config_manager: ConfigManager):
        self.config = config_manager

    def load_or_detect_devices(self) -> DeviceConfig:
        """加载配置或自动检测设备（按名称匹配）

        Returns:
            DeviceConfig: 设备配置

        Raises:
            RuntimeError: 无法找到可用设备
        """
        audio_config = self.config.get_config("AUDIO_DEVICES", {}) or {}

        _INTERNAL_HINTS = (
            "realtek",
            "high definition audio",
            "hda",
            "built-in",
            "analog",
            "microsoft sound mapper",
            "primary sound driver",
            "primary sound capture",
        )

        def _is_internal_or_mapper(dev_name: str | None) -> bool:
            if not dev_name:
                return True
            low = str(dev_name).lower()
            return any(hint in low for hint in _INTERNAL_HINTS)

        def _clean_pref(val) -> str | None:
            if not val:
                return None
            txt = str(val).strip()
            for suffix in (" (默认)", " (Bawaan Sistem)", " (Bawaan)", " (Default)"):
                if txt.endswith(suffix):
                    txt = txt[: -len(suffix)].strip()
            return txt or None

        input_mode = audio_config.get("input_device_mode")
        output_mode = audio_config.get("output_device_mode")
        input_device_name = _clean_pref(audio_config.get("input_device_name"))
        output_device_name = _clean_pref(audio_config.get("output_device_name"))

        # Migrasi satu kali: konfigurasi lama menulis speaker internal ke config.json
        # sehingga menolak speaker eksternal / TV HDMI / Bluetooth.
        if input_mode is None:
            input_mode = (
                "system_default"
                if (not input_device_name or _is_internal_or_mapper(input_device_name))
                else "manual"
            )
            self.config.update_config("AUDIO_DEVICES.input_device_mode", input_mode)
            if input_mode == "system_default" and audio_config.get("input_device_name"):
                self.config.update_config("AUDIO_DEVICES.input_device_name", "")
                input_device_name = None

        if output_mode is None:
            output_mode = (
                "system_default"
                if (not output_device_name or _is_internal_or_mapper(output_device_name))
                else "manual"
            )
            self.config.update_config("AUDIO_DEVICES.output_device_mode", output_mode)
            if output_mode == "system_default" and audio_config.get("output_device_name"):
                self.config.update_config("AUDIO_DEVICES.output_device_name", "")
                output_device_name = None

        # 1. Bila mode manual, cari perangkat pilihan pengguna
        input_info = None
        output_info = None

        if input_mode == "manual" and input_device_name:
            logger.info(f"尝试查找输入设备: {input_device_name}")
            input_info = find_device_by_name("input", input_device_name)
            if input_info:
                logger.info(f"✓ 找到输入设备: {input_info['name']} (ID: {input_info['index']})")
            else:
                logger.warning(f"✗ 未找到设备 '{input_device_name}'，将使用系统默认设备")

        if output_mode == "manual" and output_device_name:
            logger.info(f"尝试查找输出设备: {output_device_name}")
            output_info = find_device_by_name("output", output_device_name)
            if output_info:
                logger.info(f"✓ 找到输出设备: {output_info['name']} (ID: {output_info['index']})")
            else:
                logger.warning(f"✗ 未找到设备 '{output_device_name}'，将使用系统默认设备")

        # 2. Default sistem selalu membaca endpoint OS terbaru (tidak dikunci permanen)
        if not input_info:
            logger.info("自动选择输入设备 (系统默认)...")
            input_info = select_audio_device("input")
            if not input_info:
                raise RuntimeError("未找到可用的输入设备")

        if not output_info:
            logger.info("自动选择输出设备 (系统默认)...")
            output_info = select_audio_device("output")
            if not output_info:
                raise RuntimeError("未找到可用的输出设备")

        # 3. 输入固定单声道（协议要求 + 避免阵列驱动延迟）
        input_channels = 1
        # 输出最多双声道。Di Linux dengan PipeWire, perangkat "default"
        # melaporkan puluhan channel (pernah terbaca 64ch); membuka stream
        # selebar itu memboroskan CPU dan membuat pemutaran tersendat atau
        # senyap. Suara asisten hanya perlu stereo.
        output_channels = min(2, max(1, int(output_info["channels"] or 1)))

        device_input_sample_rate = input_info["sample_rate"]
        device_output_sample_rate = output_info["sample_rate"]

        logger.info(
            f"使用输入设备: {input_info['name']} | "
            f"{device_input_sample_rate}Hz {input_channels}ch"
        )
        logger.info(
            f"使用输出设备: {output_info['name']} | "
            f"{device_output_sample_rate}Hz {output_channels}ch"
        )

        # 4. Perbarui parameter stream tanpa mem-pin nama hardware ke mode system_default
        self.config.update_config("AUDIO_DEVICES.input_sample_rate", device_input_sample_rate)
        self.config.update_config("AUDIO_DEVICES.input_channels", input_channels)
        self.config.update_config("AUDIO_DEVICES.output_sample_rate", device_output_sample_rate)
        self.config.update_config("AUDIO_DEVICES.output_channels", output_channels)
        if input_mode == "system_default" and audio_config.get("input_device_name") not in ("", None):
            self.config.update_config("AUDIO_DEVICES.input_device_name", "")
        if output_mode == "system_default" and audio_config.get("output_device_name") not in ("", None):
            self.config.update_config("AUDIO_DEVICES.output_device_name", "")

        return DeviceConfig(
            input_device_id=input_info["index"],
            output_device_id=output_info["index"],
            input_sample_rate=device_input_sample_rate,
            output_sample_rate=device_output_sample_rate,
            input_channels=input_channels,
            output_channels=output_channels,
            input_frame_size=int(
                device_input_sample_rate * (AudioConfig.FRAME_DURATION / 1000)
            ),
            output_frame_size=int(
                device_output_sample_rate * (AudioConfig.FRAME_DURATION / 1000)
            ),
            input_device_name=str(input_info.get("name") or ""),
            output_device_name=str(output_info.get("name") or ""),
        )
