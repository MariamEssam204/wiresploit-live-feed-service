# Wiresploit Core – Live Timeline Backend

FastAPI backend that receives captured packets and streams them live to clients.

## Features
- **Ingest:** `POST /ingest` takes in packet events from the capture pipeline
- **Live stream:** `GET /stream` sends packets to clients in real time (SSE)
- **Ordering:** "show now, fix later": packets go out immediately (each batch sorted), and the frontend inserts late ones at their place
- **Event model:** one packet event structure used across the backend

## Structure
Three service modules (`live_timeline`, `session`, `node`), each with a `router.py` and a `service.py` plus any extra files it needs. Models and index schemas shared across modules live in `models/`. <br>

app/ <br>
├── main.py              # starts the app, adds the routes <br>
├── config.py            # settings + the 1.8–5 V voltage range <br>
├── errors.py            # domain errors -> HTTP status <br>
├── ids.py               # IDs the Core generates <br>
├── database.py          # thin Elasticsearch client, used by repositories <br>
├── live_timeline/ <br>
│   ├── router.py        # /ingest and /stream endpoints <br>
│   ├── service.py       # receives packets, sends them to connected clients <br>
│   └── reorder_buffer.py <br>
├── session/ <br>
│   ├── router.py        # /duts and /sessions endpoints <br>
│   ├── service.py       # DutService, SessionService (start/stop on all nodes) <br>
│   └── repository.py    # DUTs and sessions in Elasticsearch <br>
├── node/ <br>
│   ├── service.py       # session part of the Node Service: send session info, start, stop <br>
│   ├── client.py        # Node Client: HTTP to the Node Agent <br>
│   └── directory.py     # which nodes are configured (env stand-in for now) <br>
└── models/              # shared across modules <br>
    ├── event.py         # packet event structure <br>
    ├── dut.py           # DUT models, voltage rule, wiresploit-dut schema <br>
    ├── session.py       # session models, wiresploit-session schema <br>
    └── node.py          # NodeTarget, NodeResult <br>
tests/ <br>
├── test_live_timeline.py <br>
└── test_session_dut.py <br>

## Run <br>
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --env-file .env --timeout-graceful-shutdown 3
```
- `--host 0.0.0.0`: Fluent Bit (in Docker) reaches the Core at `host.docker.internal:8000`; a Core on 127.0.0.1 only never receives its events.
- `--env-file .env`: Elasticsearch key and `WIRESPLOIT_NODES`.
- `--timeout-graceful-shutdown 3`: the browser keeps `/stream` open forever, so without it a stop or reload waits forever and the Core hangs. Do not use `--reload` without it. <br>

**Ordering ("show now, fix later"):** packets are streamed as soon as they arrive (`REORDER_DELAY_MS`, default 0). The frontend inserts any packet that belongs before ones already shown at its timestamp, so the live view is always sorted by `(timestamp, node_id)`. Optional: `REORDER_DELAY_MS=150 uvicorn app.main:app --port 8000` holds packets 150 ms so fewer rows move, at the cost of 150 ms extra delay. <br>
Frontend ordering tests: `cd frontend && npm test` <br>

## Per-node setup and Capture configuration

The Nodes panel sends changes to `PUT /nodes/{node_id}/config`. The Core
validates the body, keeps the current node configuration in memory only, and
sends just the `setup` and `capture` objects to the configured Node Agent as
`PUT /config`. Elasticsearch does not receive the node configuration. Node
identity and role metadata are separate from the configuration payload.

The hardware configuration has this shape (time values are milliseconds and
size/rate values use bytes and hertz):

```json
{
  "setup": {
    "node_name": "pi-a",
    "max_capture_size_bytes": 1073741824,
    "dma_buffer_size_bytes": 1048576,
    "dma_periods": 4
  },
  "capture": {
    "sampling_rate_hz": 2000000,
    "gap_time_ms": 100,
    "pre_time_ms": 10,
    "post_time_ms": 50,
    "max_duration_ms": null,
    "silence_timeout_ms": null,
    "channels": [{
      "channel": 0,
      "trigger": { "type": "rising" },
      "protocol": "uart",
      "type": "data",
      "baud": 115200,
      "clock_hz": null,
      "protocol_type": "8N1",
      "protocol_config": { "format": "8N1" }
    }]
  }
}
```

The UI lets you add and configure channel entries. The fake Node Agent checks
that both objects and all agreed fields are present, then exposes the accepted
JSON in `GET /status`. It does not configure real capture hardware. This
bridge still uses the prototype Node Agent routes (`/node`, `/config`,
`/session`, `/start`, `/stop`); the `/api/v1` session, Capture-start and status
routes from the Node Agent proposal still need a separate integration change.

## Sessions and DUTs
Before capture starts, the analyst sets up a session: a saved or new **DUT** (device under test: name, model, voltage, notes) and a session name. The Core generates the `session_id` and `dut_id`. On **Confirm**, the Core **saves** the session and sends the session + DUT info to every configured node that answers, over plain HTTP (not through Fluent Bit); each node goes **online → ready** (or **error**, with the node's reason).

**No node is needed to set up a session.** The analyst can set up the session first and the nodes later: every `SESSION_SYNC_S` seconds the Core sends the saved session to any configured node that does not have it yet (a node that was off, unreachable, or added later), and that node turns **ready** by itself. **Start** needs at least one node; it re-sends the info to any node not ready, then starts every node, on all nodes or none. **Stop** returns them to online.

**From Start to Stop (the whole chain).**
1. Confirm: each node gets the session info, including the `session_id` and `dut_id` the Core generated.
2. Start: the Core tells the live timeline which session is recording, then starts the nodes.
3. Each node stamps every event with those two IDs and its `node_id`, and sends it to Fluent Bit (`POST http://<this PC>:9880/packets`).
4. Fluent Bit writes it to `wiresploit-event` **and** forwards it to the Core's `/ingest`.
5. The live timeline accepts an event only if it carries the recording session's `session_id` **and** its `dut_id`. Anything else is refused and counted in `GET /live/stats` (`no_session`, `other_session`, `wrong_dut`). It is still stored by Fluent Bit.
6. Stop: the nodes are stopped and `ended_at` is set. Events still in flight are shown for 10 more seconds. About 12 seconds after Stop (once the last events are stored), `event_count` is set to the number of `wiresploit-event` documents with that `session_id`; until then it is `null`. The sync loop does this, so it also happens after a Core restart or once Elasticsearch is back.

The UI also keeps only packets of the session it started. Fluent Bit runs in Docker and reaches the Core at `host.docker.internal:8000`, so the Core must listen on all interfaces: `uvicorn app.main:app --host 0.0.0.0 --port 8000 --env-file .env`.

**What is stored.** DUTs go to `wiresploit-dut`. Each session is one document in `wiresploit-session` (`dynamic: strict`) with exactly these fields:

| Field | Type | Set when |
|---|---|---|
| `session_id`, `name`, `analyst` (required), `dut_id` | keyword / text / keyword / keyword | Confirm |
| `status` | keyword | `configured` at Confirm, `running` at Start, `stopped` at Stop (`cancelled` if replaced before Start) |
| `started_at` | date_nanos | Start is pressed and the nodes start recording |
| `ended_at` | date_nanos | Stop is pressed |
| `event_count` | long | ~12 s after Stop: the number of documents in `wiresploit-event` with this `session_id` (`null` until counted) |
| `performance` | flattened | `{}` for now |

The DUT's details are not copied into the session (only `dut_id`). The nodes are not stored either: the Backend keeps which nodes are recording a session in memory, and the API adds them (and the DUT) when it returns a session.

Node states (`online`, `ready`, `recording`, `error`) are kept by the Core in memory and come only from the answers to its own commands, because nodes do not report anything yet. When nodes send acks and heartbeats, they will update the same states through `NodeService.record()`.

| Endpoint | Does |
|---|---|
| `GET /duts`, `POST /duts`, `GET /duts/{dut_id}` | List, create, read saved DUTs (a saved DUT cannot be edited) |
| `POST /sessions` | Save a session setup and send it to the configured nodes (none needed); answers each node's result |
| `GET /sessions/current` | The session set up or recording, and each configured node's state |
| `POST /sessions/{id}/start` | Start every configured node (nodes not ready get the session info first); 409 if no node is configured |
| `POST /sessions/{id}/stop` | Stop the session's nodes |
| `GET /sessions/{id}/events` | The session's events stored in `wiresploit-event` so far, in time order, in the live stream's form (up to 100,000). The UI loads them after a page reload during a recording |

Voltage must be **1.8–5.0 V in 0.1 V steps** (protection circuit range); it is checked in the UI, the API, again at Start, and by the node.

What each node receives (`PUT {node}/session`), then `POST {node}/start` / `POST {node}/stop` with `{"command_id", "session_id"}`:
```json
{"command_id": "cmd-…", "session": {"session_id": "S-…", "name": "…", "analyst": "…"},
 "dut": {"dut_id": "DUT-…", "name": "…", "model": "…", "voltage_v": 3.3, "notes": "…"}}
```
The node configuration (capture mode, channels, buses) is separate and not part of this.

Settings (environment): `ES_URL` (default `http://localhost:9200`), `ES_API_KEY` (the encoded API key; `ES_API` also works; used instead of `ES_USER` / `ES_PASS` when set), `ES_USER`, `ES_PASS`, `NODE_TIMEOUT_S` (default 5), `SESSION_SYNC_S` (how often the saved session is sent to nodes that do not have it; default 5), and `WIRESPLOIT_NODES`: the configured nodes, until the Node Service provides them, e.g. `WIRESPLOIT_NODES="pi-a=http://10.0.0.11:9000,pi-b=http://10.0.0.12:9000"`. If Elasticsearch is down or refuses the login, these endpoints answer 503 and the session sync logs one line until it works again; the live timeline keeps working.

Elasticsearch needs a login. Put the settings in `backend/.env` (git-ignored): `ES_API_KEY`, or `ES_USER` / `ES_PASS` and start the Core with:
```bash
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000 --env-file .env --timeout-graceful-shutdown 3
```

Try it without a Pi: `python tools/fake_pi_node.py` runs two fake Pis on fake IPs (`pi-a` on 127.0.0.11:9000, `pi-b` on 127.0.0.12:9000; every 127.x.x.x address is this computer on Linux). They answer the Core's session / start / stop commands like real nodes and, while recording, send UART events stamped with the session's IDs to the Core's `/ingest` (`--events http://127.0.0.1:9880/packets` sends them through Fluent Bit instead, like a real node, so they also reach Elasticsearch and get counted in `event_count`; `--refuse pi-b:start` simulates a failing node). Put `WIRESPLOIT_NODES=pi-a=http://127.0.0.11:9000,pi-b=http://127.0.0.12:9000` in `backend/.env` and restart the Core. <br>

Demo traffic for a session you started: `tools/fake_pi.py` (one burst of shuffled packets) and `tools/late_demo.py` (steady traffic with late bursts; `--mode slow` step by step) ask the Core for the session being recorded (`GET /sessions/current`) and stamp every event with its generated `session_id`, `dut_id`, node IDs and voltage, so they show on the live timeline like real node traffic. The test:
1. `python tools/fake_pi_node.py --events off` (nodes that answer Start / Stop, sending nothing themselves), or real Pis.
2. In the UI: Configure session, Confirm, Start capture.
3. `python tools/late_demo.py` (straight to the Core's `/ingest`), or `python tools/late_demo.py --target http://localhost:9880/packets` (through Fluent Bit, so the events are also stored and counted in `event_count` about 12 s after Stop).
4. Stop capture.

Run before Start, they stop with "Nothing is recording". `--session ID --dut ID` uses those IDs without asking the Core (e.g. to test Fluent Bit alone); events with IDs that are not the recording session's are rejected by the Core (`GET /live/stats` shows why). <br>

## Test <br>
pytest tests/ <br>

