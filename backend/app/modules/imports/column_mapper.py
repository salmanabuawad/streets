"""Apply column mapping rules to raw parsed rows.

Each :class:`ImportColumnMapping` record maps a *source_column* (the original
file header) to a *target_field* (the canonical field name such as
``name_he``).  An optional *transform_rule* string can specify a simple
transformation applied to the value before it is stored.
"""

from __future__ import annotations

from typing import Any, Protocol


class _MappingLike(Protocol):
    """Duck-type for ImportColumnMapping ORM instances."""

    source_column: str
    target_field: str
    transform_rule: str | None


# ── Tiny transform engine ────────────────────────────────────────────────────

def _apply_transform(value: str, rule: str | None) -> str:
    """Apply a simple named transform to *value*.

    Supported rules:
    * ``upper`` / ``lower`` / ``title`` -- case conversion
    * ``strip_quotes`` -- remove leading/trailing quote chars
    * ``prefix:<text>`` -- prepend *text*
    * ``suffix:<text>`` -- append *text*
    * ``None`` / empty -- pass through unchanged
    """
    if not rule:
        return value

    rule = rule.strip().lower()

    if rule == "upper":
        return value.upper()
    if rule == "lower":
        return value.lower()
    if rule == "title":
        return value.title()
    if rule == "strip_quotes":
        return value.strip("\"'")
    if rule.startswith("prefix:"):
        return rule[7:] + value
    if rule.startswith("suffix:"):
        return value + rule[7:]

    # Unknown rule -- return value unchanged to avoid data loss
    return value


# ── Public API ───────────────────────────────────────────────────────────────

def apply_column_mapping(
    raw_rows: list[dict[str, Any]],
    mappings: list[_MappingLike],
) -> list[dict[str, Any]]:
    """Map every row from source column names to target field names.

    Only columns that have an explicit mapping are carried over; unmapped
    columns are dropped.  If a target field would be written twice (two
    source columns mapping to the same target), the mapping with the later
    list position wins.

    Returns a new list of dicts; the originals are not mutated.
    """
    # Pre-build a lookup keyed on source column name (case-insensitive
    # comparison to tolerate minor header variations).
    mapping_lookup: list[tuple[str, str, str | None]] = [
        (m.source_column.strip().lower(), m.target_field.strip(), m.transform_rule)
        for m in mappings
    ]

    mapped_rows: list[dict[str, Any]] = []
    for raw_row in raw_rows:
        mapped: dict[str, Any] = {}
        # Build a lowered-key version of the raw row for matching
        lowered: dict[str, str] = {
            k.strip().lower(): v for k, v in raw_row.items()
        }
        for source_lower, target, transform in mapping_lookup:
            value = lowered.get(source_lower, "")
            if isinstance(value, str):
                value = _apply_transform(value, transform)
            mapped[target] = value
        mapped_rows.append(mapped)

    return mapped_rows
