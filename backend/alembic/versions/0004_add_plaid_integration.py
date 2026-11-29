"""Add Plaid items table and linked account/transaction columns

Revision ID: 0004_add_plaid_integration
Revises: 0003_add_clerk_user_id
Create Date: 2026-11-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004_add_plaid_integration"
down_revision: Union[str, None] = "0003_add_clerk_user_id"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "plaid_items" not in existing_tables:
        op.create_table(
            "plaid_items",
            sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.Uuid(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="CASCADE", name="fk_plaid_items_user"),
                nullable=False,
            ),
            sa.Column("item_id", sa.String(length=128), nullable=False),
            sa.Column("access_token_encrypted", sa.Text(), nullable=False),
            sa.Column("institution_id", sa.String(length=64), nullable=True),
            sa.Column("institution_name", sa.String(length=120), nullable=True),
            sa.Column("sync_cursor", sa.Text(), nullable=True),
            sa.Column(
                "country_codes",
                sa.String(length=120),
                nullable=False,
                server_default="PL,FR,DE,ES,NL,IE",
            ),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
            sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("item_id", name="uq_plaid_items_item_id"),
        )
        op.create_index("idx_plaid_items_user", "plaid_items", ["user_id"])

    acct_cols = {col["name"] for col in inspector.get_columns("accounts")}
    with op.batch_alter_table("accounts") as batch_op:
        if "plaid_item_id" not in acct_cols:
            batch_op.add_column(sa.Column("plaid_item_id", sa.Uuid(as_uuid=True), nullable=True))
            batch_op.create_foreign_key(
                "fk_accounts_plaid_item",
                "plaid_items",
                ["plaid_item_id"],
                ["id"],
                ondelete="SET NULL",
            )
        if "plaid_account_id" not in acct_cols:
            batch_op.add_column(
                sa.Column("plaid_account_id", sa.String(length=128), nullable=True)
            )
            batch_op.create_index(
                "ix_accounts_plaid_account_id", ["plaid_account_id"], unique=True
            )
        if "institution_name" not in acct_cols:
            batch_op.add_column(
                sa.Column("institution_name", sa.String(length=120), nullable=True)
            )
        if "mask" not in acct_cols:
            batch_op.add_column(sa.Column("mask", sa.String(length=16), nullable=True))

    tx_cols = {col["name"] for col in inspector.get_columns("transactions")}
    if "plaid_transaction_id" not in tx_cols:
        op.add_column(
            "transactions",
            sa.Column("plaid_transaction_id", sa.String(length=128), nullable=True),
        )
        op.create_index(
            "ix_transactions_plaid_transaction_id",
            "transactions",
            ["plaid_transaction_id"],
            unique=True,
        )


def downgrade() -> None:
    op.drop_index("ix_transactions_plaid_transaction_id", table_name="transactions")
    op.drop_column("transactions", "plaid_transaction_id")

    with op.batch_alter_table("accounts") as batch_op:
        batch_op.drop_column("mask")
        batch_op.drop_column("institution_name")
        batch_op.drop_index("ix_accounts_plaid_account_id")
        batch_op.drop_column("plaid_account_id")
        batch_op.drop_constraint("fk_accounts_plaid_item", type_="foreignkey")
        batch_op.drop_column("plaid_item_id")

    op.drop_index("idx_plaid_items_user", table_name="plaid_items")
    op.drop_table("plaid_items")
