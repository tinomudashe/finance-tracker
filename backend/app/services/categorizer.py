"""Pure-Python TF-IDF + Multinomial Naive Bayes transaction auto-categorisation service."""
import math
import re
import uuid
from collections import Counter, defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, Transaction

TOKEN_RE = re.compile(r"\b\w\w+\b", re.UNICODE)

KEYWORD_HINTS: dict[str, tuple[str, ...]] = {
    "Salary": ("salary", "payroll", "paycheck", "wages"),
    "Freelance": ("freelance", "retainer", "consulting", "client", "invoice"),
    "Investment": ("dividend", "interest", "brokerage", "etf", "stock"),
    "Rent": ("rent", "lease", "landlord", "mortgage", "apartment"),
    "Groceries": (
        "grocer",
        "supermarket",
        "freshmart",
        "market",
        "whole foods",
        "aldi",
        "lidl",
        "biedronka",
    ),
    "Dining": (
        "lunch",
        "dinner",
        "cafe",
        "café",
        "coffee",
        "restaurant",
        "sushi",
        "brunch",
        "pizza",
    ),
    "Transport": ("transit", "uber", "lyft", "ride", "train", "metro", "fuel", "gas", "parking"),
    "Utilities": ("electric", "internet", "water", "gridpower", "fiber", "phone", "utility"),
    "Shopping": ("shoes", "amazon", "store", "clothes", "supplies", "mall"),
    "Entertainment": (
        "concert",
        "netflix",
        "spotify",
        "streaming",
        "cinema",
        "movie",
        "ticket",
    ),
    "Healthcare": ("pharmacy", "doctor", "dental", "clinic", "hospital", "medical"),
    "Transfer": ("transfer", "savings transfer", "internal"),
}


def _extract_ngrams(text: str) -> list[str]:
    words = TOKEN_RE.findall(text.lower())
    if not words:
        return []
    bigrams = [f"{words[i]} {words[i + 1]}" for i in range(len(words) - 1)]
    return words + bigrams


def _predict_tfidf_nb(
    samples: list[tuple[str, str]],
    query: str,
    alpha: float = 0.3,
) -> tuple[str | None, float]:
    n_docs = len(samples)
    doc_tokens = [_extract_ngrams(text) for text, _ in samples]
    df: Counter[str] = Counter()
    for toks in doc_tokens:
        for term in set(toks):
            df[term] += 1

    if not df:
        return None, 0.0

    idf = {term: math.log((1.0 + n_docs) / (1.0 + freq)) + 1.0 for term, freq in df.items()}
    vocab_size = len(idf)

    class_counts: Counter[str] = Counter()
    class_term_weights: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    class_total_weight: dict[str, float] = defaultdict(float)

    for toks, label in zip(doc_tokens, (lbl for _, lbl in samples)):
        class_counts[label] += 1
        if not toks:
            continue
        tf = Counter(toks)
        raw_vec = {t: cnt * idf[t] for t, cnt in tf.items() if t in idf}
        norm = math.sqrt(sum(v * v for v in raw_vec.values())) or 1.0
        for t, v in raw_vec.items():
            w = v / norm
            class_term_weights[label][t] += w
            class_total_weight[label] += w

    q_toks = [t for t in _extract_ngrams(query) if t in idf]
    if not q_toks:
        return None, 0.0

    q_tf = Counter(q_toks)
    q_raw = {t: cnt * idf[t] for t, cnt in q_tf.items()}
    q_norm = math.sqrt(sum(v * v for v in q_raw.values())) or 1.0
    q_vec = {t: v / q_norm for t, v in q_raw.items()}

    log_scores: dict[str, float] = {}
    for label, count in class_counts.items():
        log_prob = math.log(count / n_docs)
        denom = class_total_weight[label] + alpha * vocab_size
        term_map = class_term_weights[label]
        for t, qw in q_vec.items():
            log_prob += qw * math.log((term_map.get(t, 0.0) + alpha) / denom)
        log_scores[label] = log_prob

    max_log = max(log_scores.values())
    exps = {lbl: math.exp(score - max_log) for lbl, score in log_scores.items()}
    total_exp = sum(exps.values()) or 1.0
    best_label = max(exps, key=lambda k: exps[k])
    return best_label, exps[best_label] / total_exp


async def suggest_category_for_text(
    db: AsyncSession,
    user_id: uuid.UUID,
    description: str,
    tx_type: str = "debit",
) -> tuple[uuid.UUID | None, str | None, float]:
    expected_cat_type = (
        "income" if tx_type == "credit" else "transfer" if tx_type == "transfer" else "expense"
    )
    categories = list(
        await db.scalars(
            select(Category).where(
                Category.user_id == user_id,
                Category.type == expected_cat_type,
            )
        )
    )
    if not categories:
        categories = list(await db.scalars(select(Category).where(Category.user_id == user_id)))
    if not categories:
        return None, None, 0.0

    cat_by_id = {c.id: c for c in categories}
    cat_by_name_lower = {c.name.lower(): c for c in categories}

    # 1. Supervised TF-IDF + Multinomial Naive Bayes on user's historical labelled transactions
    txns = list(
        await db.scalars(
            select(Transaction).where(
                Transaction.user_id == user_id,
                Transaction.description.is_not(None),
            )
        )
    )
    valid_samples = [
        (t.description or "", str(t.category_id))
        for t in txns
        if t.category_id in cat_by_id and (t.description or "").strip()
    ]
    distinct_labels = {lbl for _, lbl in valid_samples}
    if len(valid_samples) >= 6 and len(distinct_labels) >= 2:
        pred_label, best_prob = _predict_tfidf_nb(valid_samples, description, alpha=0.3)
        if pred_label and best_prob >= 0.25:
            pred_id = uuid.UUID(pred_label)
            if pred_id in cat_by_id:
                chosen = cat_by_id[pred_id]
                return chosen.id, chosen.name, round(best_prob, 2)

    # 2. Deterministic keyword fallback
    desc_lower = description.lower()
    for canonical_name, keywords in KEYWORD_HINTS.items():
        if any(kw in desc_lower for kw in keywords):
            matched = cat_by_name_lower.get(canonical_name.lower())
            if matched:
                return matched.id, matched.name, 0.8

    fallback = categories[0]
    return fallback.id, fallback.name, 0.2
