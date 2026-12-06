"""Node config request/response models and persistent node metadata schema."""
from __future__ import annotations

import re
from enum import Enum
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

NODE_INDEX = "wiresploit-node"
NODE_MAPPINGS = {
    "dynamic": "strict",
    "properties": {
        "node_id": {"type": "keyword"}, "address": {"type": "keyword"},
        "port": {"type": "keyword"}, "link": {"type": "keyword"},
        "firmware": {"type": "keyword"}, "role": {"type": "keyword"},
    },
}


class NodeRole(str, Enum):
    NONE = "none"
    CAPTURE = "capture"
    SNAPSHOT = "snapshot"


class CaptureConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = False
    source: Literal["onboard", "network"] = "onboard"
    protocol: Literal["uart", "spi", "i2c"] = "uart"
    sampling_rate_mhz: Literal[1, 2, 3, 4, 5, 6, 8, 10] = 1
    gap_time_ms: int = Field(default=10, ge=0, le=60_000)
    pre_time_ms: int = Field(default=100, ge=0, le=60_000)
    post_time_ms: int = Field(default=100, ge=0, le=60_000)
    max_duration_s: int | None = Field(default=None, ge=1, le=86_400)
    silence_timeout_s: int | None = Field(default=None, ge=1, le=3_600)
    trigger: Literal["immediate", "rising_edge", "falling_edge", "any_edge"] = "immediate"
    channel_type: Literal["digital", "analog"] = "digital"
    protocol_type: str = "ttl"
    baud_rate: Literal[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600] = 9600
    clock_hz: Literal[100000, 400000, 1000000, 2000000, 5000000, 10000000, 20000000] = 1000000
    data_bits: Literal[5, 6, 7, 8] = 8
    parity: Literal["none", "even", "odd"] = "none"
    stop_bits: Literal[1, 2] = 1
    flow_control: Literal["none", "rts_cts", "xon_xoff"] = "none"
    bit_order: Literal["lsb_first", "msb_first"] = "lsb_first"
    spi_mode: Literal[0, 1, 2, 3] = 0
    chip_select: Literal["active_low", "active_high"] = "active_low"
    address_bits: Literal[7, 10] = 7

    @model_validator(mode="after")
    def protocol_fields_match(self) -> "CaptureConfiguration":
        allowed_types = {
            "uart": {"ttl", "rs232", "rs485"},
            "spi": {"standard", "dual", "quad"},
            "i2c": {"standard", "smbus"},
        }
        if self.protocol_type not in allowed_types[self.protocol]:
            raise ValueError(f"protocol_type is not valid for {self.protocol}")
        if self.protocol == "spi" and self.clock_hz not in {
            1_000_000, 2_000_000, 5_000_000, 10_000_000, 20_000_000
        }:
            raise ValueError("clock_hz is not supported for SPI")
        if self.protocol == "i2c" and self.clock_hz not in {100_000, 400_000, 1_000_000}:
            raise ValueError("clock_hz is not supported for I2C")
        return self


class NodeConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = True
    name: str = Field(default="Node", min_length=1, max_length=64)
    description: str = Field(default="", max_length=80)
    color: str = "#c4a1ff"
    keepalive_s: int = Field(default=5, ge=1, le=60)
    max_capture_mb: int = Field(default=256, ge=1, le=4096)
    dma_buffer_kb: int = Field(default=512, ge=4, le=8192)
    dma_periods: int = Field(default=4, ge=2, le=64)
    capture: CaptureConfiguration = Field(default_factory=CaptureConfiguration)

    @field_validator("name")
    @classmethod
    def nonblank_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value

    @field_validator("color")
    @classmethod
    def valid_color(cls, value: str) -> str:
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            raise ValueError("color must be in #rrggbb format")
        return value.lower()

    @model_validator(mode="after")
    def buffer_divisible_by_periods(self) -> "NodeConfig":
        if self.dma_buffer_kb % self.dma_periods:
            raise ValueError("dma_buffer_kb must divide evenly by dma_periods")
        return self


class NodeConfigurationRecord(BaseModel):
    # Ignore a legacy config field from the earlier prototype; configs are no
    # longer persisted in this index.
    model_config = ConfigDict(extra="ignore")
    node_id: str
    address: str
    port: str = ""
    link: str = ""
    firmware: str = ""
    role: NodeRole = NodeRole.NONE

    @field_validator("address")
    @classmethod
    def valid_address(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError("address must be an absolute http(s) URL")
        if parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("address must not include credentials, query or fragment")
        try:
            parsed.port
        except ValueError:
            raise ValueError("address has an invalid port") from None
        return value.rstrip("/")


class NodeConfigurationResponse(BaseModel):
    node_id: str
    address: str
    connection: Literal["online", "unreachable"] = "online"
    connection_note: str | None = None
    state: Literal["online", "ready", "recording", "error"] = "online"
    port: str = ""
    link: str = ""
    firmware: str = ""
    role: NodeRole = NodeRole.NONE
    task: str | None = None
    config: NodeConfig


class NodeConfigurationList(BaseModel):
    nodes: list[NodeConfigurationResponse]


class NodeDelivery(BaseModel):
    node_id: str
    ok: bool
    error: str | None = None


class SaveNodeConfigurationResponse(BaseModel):
    node: NodeConfigurationResponse
    delivery: NodeDelivery


class NodeSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool
    keepalive_s: int = Field(ge=1, le=60)
    max_capture_mb: int = Field(ge=1, le=4096)
    dma_buffer_kb: int = Field(ge=4, le=8192)
    dma_periods: int = Field(ge=2, le=64)
    capture: CaptureConfiguration

    @model_validator(mode="after")
    def buffer_divisible_by_periods(self) -> "NodeSettings":
        if self.dma_buffer_kb % self.dma_periods:
            raise ValueError("dma_buffer_kb must divide evenly by dma_periods")
        return self


class ApplyAllInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    settings: NodeSettings


class ApplyAllResult(BaseModel):
    node_id: str
    ok: bool
    skipped: bool = False
    error: str | None = None


class ApplyAllResponse(BaseModel):
    nodes: list[ApplyAllResult]


class NodeRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    node_id: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,64}$")
    role: NodeRole
    description: str = Field(default="", max_length=80)


class NodeRolesInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nodes: list[NodeRoleUpdate]


class NodeRolesResponse(BaseModel):
    nodes: list[NodeConfigurationResponse]
