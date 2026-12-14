"""add persisted test runs and per-test results

Revision ID: 0003
Revises: 0002
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    # create_all() remains enabled for local development. These existence checks
    # let this migration safely run whether the app has already created the new
    # tables or Alembic is creating them on a fresh database.
    if "test_runs" not in existing:
        op.create_table(
            "test_runs",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("agent_id", sa.Integer(), nullable=True),
            sa.Column("workflow_id", sa.Integer(), nullable=True),
            sa.Column("agent_name", sa.String(length=255), nullable=False),
            sa.Column("workflow_name", sa.String(length=255), nullable=False),
            sa.Column("status", sa.String(length=30), server_default="queued", nullable=False),
            sa.Column("total_tests", sa.Integer(), server_default="0", nullable=False),
            sa.Column("completed_tests", sa.Integer(), server_default="0", nullable=False),
            sa.Column("passed_count", sa.Integer(), server_default="0", nullable=False),
            sa.Column("failed_count", sa.Integer(), server_default="0", nullable=False),
            sa.Column("error_count", sa.Integer(), server_default="0", nullable=False),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["agent_id"], ["agents.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["workflow_id"], ["workflows.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_test_runs_id", "test_runs", ["id"], unique=False)
        op.create_index("ix_test_runs_agent_id", "test_runs", ["agent_id"], unique=False)
        op.create_index("ix_test_runs_workflow_id", "test_runs", ["workflow_id"], unique=False)
        existing.add("test_runs")

    if "test_results" not in existing:
        op.create_table(
            "test_results",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("test_run_id", sa.Integer(), nullable=False),
            sa.Column("test_case_id", sa.Integer(), nullable=True),
            sa.Column("test_case_name", sa.String(length=255), nullable=False),
            sa.Column("prompt", sa.Text(), nullable=False),
            sa.Column("expected_output", sa.Text(), nullable=False),
            sa.Column("actual_output", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=30), server_default="queued", nullable=False),
            sa.Column("latency_ms", sa.Integer(), nullable=True),
            sa.Column("http_status", sa.Integer(), nullable=True),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
            sa.ForeignKeyConstraint(["test_run_id"], ["test_runs.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["test_case_id"], ["test_cases.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_test_results_id", "test_results", ["id"], unique=False)
        op.create_index("ix_test_results_test_run_id", "test_results", ["test_run_id"], unique=False)
        op.create_index("ix_test_results_test_case_id", "test_results", ["test_case_id"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "test_results" in existing:
        indexes = {item["name"] for item in inspector.get_indexes("test_results")}
        for index_name in ("ix_test_results_test_case_id", "ix_test_results_test_run_id", "ix_test_results_id"):
            if index_name in indexes:
                op.drop_index(index_name, table_name="test_results")
        op.drop_table("test_results")

    if "test_runs" in existing:
        indexes = {item["name"] for item in inspector.get_indexes("test_runs")}
        for index_name in ("ix_test_runs_workflow_id", "ix_test_runs_agent_id", "ix_test_runs_id"):
            if index_name in indexes:
                op.drop_index(index_name, table_name="test_runs")
        op.drop_table("test_runs")
