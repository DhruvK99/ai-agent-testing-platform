"""baseline_workflows_and_test_cases

Revision ID: 0001
Revises:
Create Date: 2026-10-24

Baseline migration representing the schema that was originally created
by SQLAlchemy's create_all() before Alembic was introduced.

Schema mirrors:
  - app/models/workflow.py   → table: workflows
  - app/models/test_case.py  → table: test_cases

APPLYING THIS MIGRATION
=======================

For an EXISTING development database (already has workflows + test_cases):
    The database has been stamped at 0001, so Alembic already knows
    these tables exist. Run:

        alembic upgrade head

    This applies 0002 (agents table) only and skips 0001's DDL.

For a FRESH database (no tables at all):
    Run:

        alembic upgrade head

    Alembic applies 0001 (creates workflows + test_cases), then
    0002 (creates agents). No manual steps needed.

IMPORTANT: upgrade() uses `checkfirst=True` on create_table so it is
safe to run even if a table already exists (it will skip creation).
This means the migration is idempotent for both scenarios.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create workflows and test_cases tables if they do not already exist."""
    # Use get_bind() + inspect to check existence before creating,
    # making this safe for both fresh and already-stamped databases.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = inspector.get_table_names()

    if 'workflows' not in existing:
        op.create_table(
            'workflows',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('name', sa.String(), nullable=False),
            sa.Column('description', sa.String(), nullable=True),
            sa.Column(
                'created_at',
                sa.DateTime(timezone=True),
                nullable=True,
            ),
            sa.PrimaryKeyConstraint('id'),
        )

    if 'test_cases' not in existing:
        op.create_table(
            'test_cases',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('workflow_id', sa.Integer(), nullable=False),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('prompt', sa.Text(), nullable=False),
            sa.Column('expected_output', sa.Text(), nullable=False),
            sa.Column('difficulty', sa.String(length=50), nullable=True),
            sa.Column('category', sa.String(length=100), nullable=True),
            sa.Column(
                'created_at',
                sa.DateTime(timezone=True),
                server_default=sa.text('now()'),
                nullable=True,
            ),
            sa.Column(
                'updated_at',
                sa.DateTime(timezone=True),
                server_default=sa.text('now()'),
                nullable=True,
            ),
            sa.ForeignKeyConstraint(['workflow_id'], ['workflows.id']),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(
            op.f('ix_test_cases_id'), 'test_cases', ['id'], unique=False
        )


def downgrade() -> None:
    """Drop test_cases then workflows in reverse dependency order."""
    op.drop_index(op.f('ix_test_cases_id'), table_name='test_cases')
    op.drop_table('test_cases')
    op.drop_table('workflows')
