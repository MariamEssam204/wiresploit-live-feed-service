"""App entry point.  Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000

Ordering is "show now, fix later": packets are released as soon as they
arrive (each 20 ms tick is sorted), and the frontend inserts any packet that
belongs before ones already shown at its place, so the view stays sorted.

REORDER_DELAY_MS (default 0 = show now): optional hold before release. Raising
it (e.g. 150, longer than Fluent Bit's Flush) means fewer rows move in the UI,
at the cost of that much extra delay. Ordering is correct either way.
"""
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.live_timeline.reorder_buffer import ReorderBuffer
from app.live_timeline.router import router as live_timeline_router
from app.live_timeline.service import LiveTimelineService


REORDER_DELAY_MS = int(os.environ.get("REORDER_DELAY_MS", "0"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    buffer = ReorderBuffer(delay_ns=REORDER_DELAY_MS * 1_000_000)
    app.state.live_timeline = LiveTimelineService(buffer)
    await app.state.live_timeline.start()
    yield
    await app.state.live_timeline.stop()


app = FastAPI(title="Wiresploit Core", lifespan=lifespan)
app.include_router(live_timeline_router)
