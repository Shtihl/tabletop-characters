from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.models import SrdEntry

SRD_DIR = Path(__file__).resolve().parents[2] / "data" / "srd"
PACK_FILES = ("srd-5.1.json", "srd-5.2.json")

RULESET_TO_PACK = {
    "dnd5e-2014": "srd-5.1",
    "dnd5e-2024": "srd-5.2",
}
PACK_TO_RULESET = {value: key for key, value in RULESET_TO_PACK.items()}

KIND_ORDER = (
    "class",
    "subclass",
    "species",
    "subspecies",
    "background",
    "feat",
    "feature",
    "spell",
    "equipment",
)


def ruleset_for_pack(content_version: str) -> str:
    return PACK_TO_RULESET.get(content_version, "")


def pack_for_ruleset(ruleset_code: str) -> str | None:
    return RULESET_TO_PACK.get(ruleset_code)


@lru_cache(maxsize=1)
def load_srd_packs() -> tuple[SrdEntry, ...]:
    """Load normalized SRD packs bundled with the application."""
    entries: list[SrdEntry] = []
    for filename in PACK_FILES:
        path = SRD_DIR / filename
        raw = json.loads(path.read_text(encoding="utf-8"))
        version = str(raw["content_version"])
        ruleset_code = str(raw["ruleset_code"])
        for item in raw.get("entries", []):
            kind = str(item["kind"])
            slug = str(item["slug"])
            ref = f"{version}:{kind}:{slug}"
            entries.append(
                SrdEntry(
                    id=ref,
                    ruleset_code=ruleset_code,
                    content_version=version,
                    kind=kind,  # type: ignore[arg-type]
                    slug=slug,
                    name=str(item["name"]),
                    summary=str(item.get("summary", "")),
                    source=str(item.get("source", raw.get("source", ""))),
                    license=str(item.get("license", raw.get("license", "CC BY 4.0"))),
                    data=dict(item.get("data") or {}),
                )
            )
    return tuple(entries)


@lru_cache(maxsize=1)
def entries_by_ref() -> dict[str, SrdEntry]:
    return {entry.id: entry for entry in load_srd_packs()}


def find_entry(ref: str | None) -> SrdEntry | None:
    if not ref:
        return None
    return entries_by_ref().get(ref)


def find_entry_by_slug(
    ruleset_code: str, kind: str, slug: str
) -> SrdEntry | None:
    for entry in load_srd_packs():
        if (
            entry.ruleset_code == ruleset_code
            and entry.kind == kind
            and entry.slug == slug
        ):
            return entry
    return None


def class_metadata(ruleset_code: str, ref: str | None, name: str | None) -> dict[str, Any]:
    """Resolve class metadata from ref, falling back to class name."""
    entry = find_entry(ref)
    if entry is None or entry.kind != "class" or entry.ruleset_code != ruleset_code:
        normalized = (name or "").strip().lower()
        for candidate in load_srd_packs():
            if (
                candidate.ruleset_code == ruleset_code
                and candidate.kind == "class"
                and candidate.slug == normalized
            ):
                entry = candidate
                break
    return entry.data if entry is not None else {}


def subclass_metadata(
    ruleset_code: str, ref: str | None, name: str | None
) -> dict[str, Any]:
    entry = find_entry(ref)
    if entry is None or entry.kind != "subclass" or entry.ruleset_code != ruleset_code:
        normalized = (name or "").strip().lower().replace(" ", "-")
        for candidate in load_srd_packs():
            if (
                candidate.ruleset_code == ruleset_code
                and candidate.kind == "subclass"
                and candidate.slug == normalized
            ):
                entry = candidate
                break
    return entry.data if entry is not None else {}


def species_metadata(
    ruleset_code: str, ref: str | None, name: str | None
) -> dict[str, Any]:
    entry = find_entry(ref)
    if entry is None or entry.ruleset_code != ruleset_code or entry.kind != "species":
        normalized = (name or "").strip().lower()
        for candidate in load_srd_packs():
            if (
                candidate.ruleset_code == ruleset_code
                and candidate.kind == "species"
                and candidate.slug == normalized
            ):
                entry = candidate
                break
    return entry.data if entry is not None else {}


def pack_stats(ruleset_code: str) -> dict[str, Any]:
    content_version = pack_for_ruleset(ruleset_code)
    if content_version is None:
        return {"srd_available": False, "srd_version": None}
    count = sum(1 for entry in load_srd_packs() if entry.ruleset_code == ruleset_code)
    return {
        "srd_available": count > 0,
        "srd_version": content_version,
        "srd_entry_count": count,
    }
