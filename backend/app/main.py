from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.database.database import create_tables
from app.routers.workflow import router as workflow_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    yield


app = FastAPI(
    lifespan=lifespan
)


@app.get("/health")
def health():
    return {
        "status": "Backend Running"
    }


app.include_router(workflow_router)