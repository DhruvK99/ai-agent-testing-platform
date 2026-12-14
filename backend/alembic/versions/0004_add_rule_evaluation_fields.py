"""persist deterministic rule-evaluation outcomes on test results

Revision ID: 0004
Revises: 0003
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "test_results" not in tables:
        # On a correctly migrated fresh database, revision 0003 creates this table.
        raise RuntimeError("test_results table is missing; apply earlier migrations before revision 0004")
    columns = {item["name"] for item in inspector.get_columns("test_results")}
    if "evaluation_score" not in columns:
        op.add_column("test_results", sa.Column("evaluation_score", sa.Integer(), nullable=True))
    if "evaluation_summary" not in columns:
        op.add_column("test_results", sa.Column("evaluation_summary", sa.Text(), nullable=True))
    if "evaluation_details" not in columns:
        op.add_column("test_results", sa.Column("evaluation_details", sa.JSON(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "test_results" not in set(inspector.get_table_names()):
        return
    columns = {item["name"] for item in inspector.get_columns("test_results")}
    for name in ("evaluation_details", "evaluation_summary", "evaluation_score"):
        if name in columns:
            op.drop_column("test_results", name)
