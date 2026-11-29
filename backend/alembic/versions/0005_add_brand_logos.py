"""Add institution and merchant logo columns

Revision ID: 0005_add_brand_logos
Revises: 0004_add_plaid_integration
Create Date: 2026-11-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005_add_brand_logos"
down_revision: Union[str, None] = "0004_add_plaid_integration"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    plaid_cols = {col["name"] for col in inspector.get_columns("plaid_items")}
    if "institution_logo_url" not in plaid_cols:
        op.add_column("plaid_items", sa.Column("institution_logo_url", sa.Text(), nullable=True))

    acct_cols = {col["name"] for col in inspector.get_columns("accounts")}
    if "institution_logo_url" not in acct_cols:
        op.add_column("accounts", sa.Column("institution_logo_url", sa.Text(), nullable=True))

    tx_cols = {col["name"] for col in inspector.get_columns("transactions")}
    if "merchant_name" not in tx_cols:
        op.add_column("transactions", sa.Column("merchant_name", sa.String(length=120), nullable=True))
    if "merchant_logo_url" not in tx_cols:
        op.add_column("transactions", sa.Column("merchant_logo_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("transactions", "merchant_logo_url")
    op.drop_column("transactions", "merchant_name")
    op.drop_column("accounts", "institution_logo_url")
    op.drop_column("plaid_items", "institution_logo_url")
