from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.database.database import create_tables
from app.routers.workflow import router as workflow_router
from app.routers.test_case import router as test_case_router
from app.routers.agent import router as agent_router
from app.routers.test_run import router as test_run_router
from app.routers.evaluation import router as evaluation_router
from app.routers.state_leakage import router as state_leakage_router
from app.routers.config import router as config_router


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
app.include_router(test_case_router)
app.include_router(agent_router)
app.include_router(test_run_router)
app.include_router(evaluation_router)

app.include_router(state_leakage_router)
app.include_router(config_router)
