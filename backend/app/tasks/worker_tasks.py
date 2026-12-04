import asyncio
import uuid
from datetime import date

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models import Report, Transaction, User
from app.services.categorizer import suggest_category_for_text
from app.services.report_builder import build_report_pdf_for_record
from app.tasks.celery_app import celery_app


@celery_app.task(name="app.tasks.worker_tasks.generate_report_task")
def generate_report_task(report_id_str: str) -> str:
    async def _run() -> str:
        async with AsyncSessionLocal() as db:
            rep = await build_report_pdf_for_record(db, uuid.UUID(report_id_str))
            return rep.status if rep else "not_found"

    return asyncio.run(_run())


@celery_app.task(name="app.tasks.worker_tasks.auto_categorize_task")
def auto_categorize_task(transaction_id_str: str) -> str:
    async def _run() -> str:
        async with AsyncSessionLocal() as db:
            tx = await db.scalar(
                select(Transaction).where(Transaction.id == uuid.UUID(transaction_id_str))
            )
            if not tx or not tx.description:
                return "skipped"
            cat_id, cat_name, _ = await suggest_category_for_text(
                db, tx.user_id, tx.description, tx.type
            )
            if cat_id:
                tx.category_id = cat_id
                await db.commit()
                return cat_name or "updated"
            return "no_match"

    return asyncio.run(_run())


@celery_app.task(name="app.tasks.worker_tasks.monthly_summary_task")
def monthly_summary_task() -> int:
    async def _run() -> int:
        today = date.today()
        first_this_month = today.replace(day=1)
        prev_end = date.fromordinal(first_this_month.toordinal() - 1)
        prev_start = prev_end.replace(day=1)
        count = 0
        async with AsyncSessionLocal() as db:
            users = list(await db.scalars(select(User).where(User.is_active.is_(True))))
            for u in users:
                rep = Report(
                    user_id=u.id,
                    title=f"Monthly Summary - {prev_start.strftime('%B %Y')}",
                    report_type="monthly",
                    period_start=prev_start,
                    period_end=prev_end,
                    status="pending",
                )
                db.add(rep)
                await db.flush()
                await build_report_pdf_for_record(db, rep.id)
                count += 1
        return count

    return asyncio.run(_run())
