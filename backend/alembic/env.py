import asyncio
from logging.config import fileConfig

from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import context
from app.core.config import settings
from app.db.base import Base
from app.db.session import build_async_engine_config
from app.models import Account, Budget, Category, PlaidItem, Report, Transaction, User  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _select_migration_raw_url() -> str:
    # Preserve temporary SQLite URLs during unit tests; otherwise prefer Neon's direct unpooled
    # connection (`DATABASE_URL_UNPOOLED`) for schema DDL per `neon-postgres` best practices.
    if settings.DATABASE_URL.strip().startswith("sqlite"):
        return settings.DATABASE_URL
    return settings.DATABASE_URL_UNPOOLED.strip() or settings.DATABASE_URL


def run_migrations_offline() -> None:
    url, _ = build_async_engine_config(_select_migration_raw_url(), force_null_pool=True)
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    mig_url, mig_kwargs = build_async_engine_config(
        _select_migration_raw_url(),
        force_null_pool=True,
    )
    connectable = create_async_engine(mig_url, **mig_kwargs)
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
