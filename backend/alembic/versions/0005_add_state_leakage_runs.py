"""persist Cross-Test State Leakage analysis reports

Revision ID: 0005
Revises: 0004
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005"
down_revision: Union[str, Sequence[str], None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())
    if "state_leakage_runs" in existing:
        return

    op.create_table(
        "state_leakage_runs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("agent_id", sa.Integer(), nullable=True),
        sa.Column("workflow_id", sa.Integer(), nullable=True),
        sa.Column("agent_name", sa.String(length=255), nullable=False),
        sa.Column("workflow_name", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="queued", nullable=False),
        sa.Column("permutations_requested", sa.Integer(), server_default="3", nullable=False),
        sa.Column("permutations_completed", sa.Integer(), server_default="0", nullable=False),
        sa.Column("tests_analyzed", sa.Integer(), server_default="0", nullable=False),
        sa.Column("order_sensitive_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("potential_leakage_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["agent_id"], ["agents.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["workflow_id"], ["workflows.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_state_leakage_runs_id", "state_leakage_runs", ["id"], unique=False)
    op.create_index("ix_state_leakage_runs_agent_id", "state_leakage_runs", ["agent_id"], unique=False)
    op.create_index("ix_state_leakage_runs_workflow_id", "state_leakage_runs", ["workflow_id"], unique=False)
    op.create_index("ix_state_leakage_runs_status", "state_leakage_runs", ["status"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "state_leakage_runs" not in set(inspector.get_table_names()):
        return
    indexes = {item["name"] for item in inspector.get_indexes("state_leakage_runs")}
    for name in ("ix_state_leakage_runs_status", "ix_state_leakage_runs_workflow_id", "ix_state_leakage_runs_agent_id", "ix_state_leakage_runs_id"):
        if name in indexes:
            op.drop_index(name, table_name="state_leakage_runs")
    op.drop_table("state_leakage_runs")
