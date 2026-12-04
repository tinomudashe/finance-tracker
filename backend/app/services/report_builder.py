import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Account, Category, Report, Transaction, User
from app.services.exporters import generate_pdf_report_file
from app.services.ledger import (
    build_accounts_with_balances,
    build_report_analytics,
    compute_budget_utilizations,
    serialize_transaction,
)


async def build_report_pdf_for_record(db: AsyncSession, report_id: uuid.UUID) -> Report | None:
    report = await db.scalar(select(Report).where(Report.id == report_id))
    if not report:
        return None
    try:
        user = await db.scalar(select(User).where(User.id == report.user_id))
        prefs = (user.preferences if user and user.preferences else {}) or {}
        currency = str(prefs.get("currency") or "USD").upper()
        header_pattern = str(prefs.get("header_pattern") or "topography")

        analytics = await build_report_analytics(
            db,
            report.user_id,
            report.period_start,
            report.period_end,
            label=report.title,
        )
        accounts_with_bal = await build_accounts_with_balances(db, report.user_id)
        budgets_util = await compute_budget_utilizations(
            db, report.user_id, month_filter=report.period_end
        )
        if not budgets_util:
            budgets_util = await compute_budget_utilizations(db, report.user_id, month_filter=None)

        acct_map = {
            a.id: a
            for a in await db.scalars(select(Account).where(Account.user_id == report.user_id))
        }
        cat_map = {
            c.id: c
            for c in await db.scalars(select(Category).where(Category.user_id == report.user_id))
        }
        txns = list(
            await db.scalars(
                select(Transaction)
                .where(
                    Transaction.user_id == report.user_id,
                    Transaction.transaction_date >= report.period_start,
                    Transaction.transaction_date <= report.period_end,
                )
                .order_by(Transaction.transaction_date.desc())
            )
        )
        serialized = [serialize_transaction(t, acct_map, cat_map) for t in txns]
        out_path = Path(settings.REPORTS_DIR) / f"report_{report.id}.pdf"
        generate_pdf_report_file(
            out_path,
            report.title,
            analytics,
            serialized,
            user_full_name=(user.full_name or "") if user else "Account Holder",
            user_email=(user.email or "") if user else "",
            user_handle=(user.username or "") if user else "",
            currency=currency,
            header_pattern=header_pattern,
            accounts=accounts_with_bal,
            budgets=budgets_util,
        )
        report.file_path = str(out_path)
        report.status = "completed"
        report.generated_at = datetime.now(timezone.utc)
    except Exception:
        report.status = "failed"
    await db.commit()
    await db.refresh(report)
    return report
