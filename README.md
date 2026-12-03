# Wiresploit Core – Live Timeline Backend

FastAPI backend that receives captured packets and streams them live to clients.

## Features
- **Ingest:** `POST /ingest` takes in packet events from the capture pipeline
- **Live stream:** `GET /stream` sends packets to clients in real time (SSE)
- **Ordering:** "show now, fix later": packets go out immediately (each batch sorted), and the frontend inserts late ones at their place
- **Event model:** one packet event structure used across the backend

## Structure
app/ <br>
├── main.py              # starts the app, adds the routes <br>
├── live_timeline/ <br>
│   ├── router.py        # /ingest and /stream endpoints <br>
│   ├── service.py       # receives packets, sends them to connected clients <br>
│   └── reorder_buffer.py <br>
└── models/ <br>
    └── event.py         # packet event structure <br>
tests/ <br>
└── test_live_timeline.py <br>

## Run <br>
cd backend <br>
pip install -r requirements.txt <br>
uvicorn app.main:app --port 8000 <br>

**Ordering ("show now, fix later"):** packets are streamed as soon as they arrive (`REORDER_DELAY_MS`, default 0). The frontend inserts any packet that belongs before ones already shown at its timestamp, so the live view is always sorted by `(timestamp, node_id)`. Optional: `REORDER_DELAY_MS=150 uvicorn app.main:app --port 8000` holds packets 150 ms so fewer rows move, at the cost of 150 ms extra delay. <br>
Frontend ordering tests: `cd frontend && npm test` <br>

## Test <br>
pytest tests/test_live_timeline.py <br>

