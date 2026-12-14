"""
Alembic migration environment.

The database URL is loaded from the application's .env file via
app.database.database — it is NEVER hardcoded here or in alembic.ini.
All application models must be imported so that autogenerate can
compare metadata against the live schema.
"""

from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy import engine_from_config

from alembic import context

# ---------------------------------------------------------------------------
# Pull the app's SQLAlchemy metadata and URL
# ---------------------------------------------------------------------------
# These imports also trigger the model registrations in database.py,
# ensuring all tables are visible to autogenerate.
from app.database.database import Base, DATABASE_URL  # noqa: F401
import app.models.workflow   # noqa: F401
import app.models.test_case  # noqa: F401
import app.models.agent      # noqa: F401

# ---------------------------------------------------------------------------
# Alembic config
# ---------------------------------------------------------------------------
config = context.config

# Wire up the DB URL from the environment (never from alembic.ini).
config.set_main_option("sqlalchemy.url", DATABASE_URL)

# Set up Python logging as configured in alembic.ini.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


# ---------------------------------------------------------------------------
# Migration runners
# ---------------------------------------------------------------------------

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (no live connection required)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode (live connection)."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
