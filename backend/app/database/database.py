from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from dotenv import load_dotenv
import os

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()

from app.models.workflow import Workflow
from app.models.test_case import TestCase
from app.models.agent import Agent  # noqa: F401 — registers table in metadata
from app.models.test_run import TestRun  # noqa: F401 — registers table in metadata
from app.models.test_result import TestResult  # noqa: F401 — registers table in metadata

from app.models.state_leakage_run import StateLeakageRun  # noqa: F401 — registers state leakage report table


def create_tables():
    Base.metadata.create_all(bind=engine)
