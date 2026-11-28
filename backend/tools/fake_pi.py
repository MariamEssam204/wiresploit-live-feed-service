"""Fake Raspberry Pi: sends shuffled UART packets so you can test ordering.

Every event follows the wiresploit-event schema (the same document a real
node sends, Fluent Bit forwards and Elasticsearch stores), with UART PSF.

  Direct to backend:   python tools/fake_pi.py --mode http --target http://localhost:8000/ingest
  Through Fluent Bit:  python tools/fake_pi.py --mode tcp  --target localhost:5170
"""
import argparse
import hashlib
import json
import random
import socket
import time
import urllib.request
from datetime import datetime, timezone

SAMPLERATE_HZ = 2_000_000          # logic analyser sample rate
BAUD_RATE = 115_200
BITS_PER_FRAME = 10                # 8N1: start + 8 data + stop
FRAME_SPACING_NS = 2_000_000       # one UART burst every 2 ms per run
NS_PER_S = 1_000_000_000


def iso_timestamp(ns: int) -> str:
    """Epoch ns -> '2026-09-21T11:25:25.278009000Z' (UTC, 9 fraction digits)."""
    sec, frac = divmod(ns, NS_PER_S)
    base = datetime.fromtimestamp(sec, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
    return f"{base}.{frac:09d}Z"


def escape_text(data: bytes) -> str:
    """Bytes as readable text, control bytes escaped: b'hi\\r\\n' -> 'hi\\\\r\\\\n'."""
    named = {0x0D: "\\r", 0x0A: "\\n", 0x09: "\\t", 0x5C: "\\\\"}
    return "".join(
        named.get(b) or (chr(b) if 32 <= b <= 126 else f"\\x{b:02x}") for b in data
    )


def make_packets(count: int, nodes: list[str], session: str, dut: str) -> list[dict]:
    start_ns = time.time_ns()
    last_end_ns: dict[str, int] = {}       # per node, for gap_before_s
    samples_used: dict[str, int] = {}      # per node, sample offset in the capture
    packets = []
    for i in range(count):
        node = random.choice(nodes)
        first_edge_ns = start_ns + i * FRAME_SPACING_NS + random.randint(0, 200_000)
        payload = f"hello es {i}\r\n".encode()          # text = original index
        frame_samples = len(payload) * BITS_PER_FRAME * SAMPLERATE_HZ // BAUD_RATE
        duration_ns = frame_samples * NS_PER_S // SAMPLERATE_HZ
        start_sample = samples_used.get(node, 20_000) + random.randint(10, 40)
        end_sample = start_sample + frame_samples
        samples_used[node] = end_sample
        gap_ns = first_edge_ns - last_end_ns[node] if node in last_end_ns else 0
        last_end_ns[node] = first_edge_ns + duration_ns
        burst = f"burst-{i // 50 + 1:04d}.sr"
        timestamp = iso_timestamp(first_edge_ns)

        packets.append({
            "timestamp": timestamp,
            "node_id": node,
            "session_id": session,
            "dut_id": dut,
            "event_type": "onboard",
            "protocol": "UART",
            "duration": duration_ns,
            "length_bytes": len(payload),
            "payload_hex": payload.hex(),
            "psf": {
                "channel": 0, "gpio": 2, "port": "ch0",
                "text": escape_text(payload), "byte_count": len(payload), "error": False,
                "file": burst, "burst": burst,
                "start_sample": start_sample, "end_sample": end_sample,
                "samplerate_hz": SAMPLERATE_HZ, "gap_before_s": round(gap_ns / NS_PER_S, 6),
                "first_edge_time_ns": first_edge_ns,
                "clock_synchronised": True, "clock_max_error_us": random.randint(200, 2000),
                "clock_drift_ns": random.randint(-50_000, 50_000),
                "uart_type": "TTL-3V3", "baud_rate": BAUD_RATE,
                "data_bits": 8, "parity": "none", "stop_bits": 1, "framing_error": False,
                "event_id": hashlib.sha256(
                    f"{node}|{session}|{timestamp}|{payload.hex()}".encode()
                ).hexdigest(),
            },
        })
    return packets


def shuffle_locally(packets: list[dict], window: int) -> list[dict]:
    """Swap packets only within small windows = realistic slight disorder."""
    out = []
    for i in range(0, len(packets), window):
        chunk = packets[i:i + window]
        random.shuffle(chunk)
        out.extend(chunk)
    return out


def send_http(target: str, packets: list[dict], batch: int) -> None:
    for i in range(0, len(packets), batch):
        body = "\n".join(json.dumps(p) for p in packets[i:i + batch]).encode()
        req = urllib.request.Request(target, data=body, method="POST")
        print(urllib.request.urlopen(req).read().decode())
        time.sleep(0.05)


def send_tcp(target: str, packets: list[dict]) -> None:
    host, port = target.split(":")
    with socket.create_connection((host, int(port))) as sock:
        for p in packets:
            sock.sendall((json.dumps(p) + "\n").encode())
    print(f"sent {len(packets)} packets to Fluent Bit")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["http", "tcp"], default="http")
    ap.add_argument("--target", default="http://localhost:8000/ingest")
    ap.add_argument("--count", type=int, default=200)
    ap.add_argument("--nodes", default="pi-01,pi-02")
    ap.add_argument("--session", default=datetime.now(timezone.utc).strftime("mon-%Y%m%d-%H%M%S"))
    ap.add_argument("--dut", default="esp32-uart-01")
    ap.add_argument("--window", type=int, default=10, help="disorder window")
    ap.add_argument("--batch", type=int, default=20)
    args = ap.parse_args()

    pkts = shuffle_locally(
        make_packets(args.count, args.nodes.split(","), args.session, args.dut), args.window
    )
    if args.mode == "http":
        send_http(args.target, pkts, args.batch)
    else:
        send_tcp(args.target, pkts)
