from __future__ import annotations

from fastapi import APIRouter

from app.modules.auth.schemas import LicensePackage, LicensesResponse, RulesetOut
from app.modules.srd.packs import pack_stats

router = APIRouter(prefix="/api/v1", tags=["meta"])

RULESETS = [
    RulesetOut(
        code="dnd5e-2024", title="D&D 5e (2024)", family="dnd5e", **pack_stats("dnd5e-2024")
    ),
    RulesetOut(
        code="dnd5e-2014", title="D&D 5e (2014)", family="dnd5e", **pack_stats("dnd5e-2014")
    ),
    RulesetOut(
        code="daggerheart",
        title="Daggerheart",
        family="daggerheart",
        srd_available=False,
        srd_version=None,
        srd_entry_count=0,
    ),
]

LICENSES = [
    LicensePackage(
        code="srd-5.1",
        title="System Reference Document 5.1",
        version="5.1",
        license="CC BY 4.0",
        attribution="D&D 5e 2014 content by Wizards of the Coast, licensed under CC BY 4.0.",
    ),
    LicensePackage(
        code="srd-5.2",
        title="System Reference Document 5.2",
        version="5.2",
        license="CC BY 4.0",
        attribution="D&D 5e 2024 content by Wizards of the Coast, licensed under CC BY 4.0.",
    ),
]


@router.get("/rulesets", response_model=list[RulesetOut])
async def list_rulesets() -> list[RulesetOut]:
    return RULESETS


@router.get("/meta/licenses", response_model=LicensesResponse)
async def get_licenses() -> LicensesResponse:
    return LicensesResponse(packages=LICENSES)
