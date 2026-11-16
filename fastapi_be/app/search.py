"""Literal, multiword metadata search applied before counting and pagination."""

import unicodedata

from sqlalchemy import or_


def search_words(keyword: str | None) -> list[str]:
    return unicodedata.normalize("NFKC", keyword or "").strip().split()


def literal_text_match(column, word: str):
    escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return column.ilike(f"%{escaped}%", escape="\\")


def filter_text_search(query, keyword: str | None, columns):
    for word in search_words(keyword):
        query = query.filter(or_(*(literal_text_match(column, word) for column in columns)))
    return query
