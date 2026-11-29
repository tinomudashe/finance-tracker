"""Add clerk_user_id column to users table for Clerk authentication

Revision ID: 0003_add_clerk_user_id
Revises: 0002_budget_utilization_view
Create Date: 2026-11-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003_add_clerk_user_id"
down_revision: Union[str, None] = "0002_budget_utilization_view"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_cols = {col["name"] for col in inspector.get_columns("users")}
    if "clerk_user_id" not in existing_cols:
        op.add_column("users", sa.Column("clerk_user_id", sa.String(length=128), nullable=True))
        op.create_index("ix_users_clerk_user_id", "users", ["clerk_user_id"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_clerk_user_id")
        batch_op.drop_column("clerk_user_id")
