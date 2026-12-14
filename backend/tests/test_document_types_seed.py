"""The default document types: the app's list, the migration's frozen copy and the approved spec agree."""
import importlib.util
import re
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.document import EXCUSE_CERTIFICATE_CODE, DocumentType
from app.services.document_types import DEFAULT_DOCUMENT_TYPES, default_type_rows, seed_default_types

REPO = Path(__file__).resolve().parents[2]
MIGRATION = REPO / "backend" / "alembic" / "versions" / "3f7e4666f307_documents.py"
SPEC = REPO / "specs" / "documents.md"

# Rows of the table in question 1 of the spec: "| Студенты | <ky> / <ru> | да | нет |".
SPEC_ROW = re.compile(r"^\s*\| (Студенты|Мугалимдер) \| (.+?) / .+? \| (да|нет) \| (да|нет) \|$", re.M)


def _migration_types() -> list[tuple]:
    spec = importlib.util.spec_from_file_location("documents_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.DEFAULT_TYPES


def test_migration_list_matches_the_app_list():
    app_rows = [
        (r["owner_kind"].value, r["name"], r["is_required"], r["has_expiry"], r["system_code"], r["sort_order"])
        for r in default_type_rows()
    ]
    assert _migration_types() == app_rows


def test_names_and_flags_are_word_for_word_from_the_spec():
    spec_text = "\n".join(SPEC.read_text(encoding="utf-8").splitlines())
    spec_rows = [
        ("STUDENT" if who == "Студенты" else "TEACHER", name, required == "да", expiry == "да")
        for who, name, required, expiry in SPEC_ROW.findall(spec_text)
    ]
    assert len(spec_rows) == 14
    app_rows = [
        (kind.value, name, required, expiry)
        for kind, name, required, expiry, code in DEFAULT_DOCUMENT_TYPES
        if code is None
    ]
    assert app_rows == spec_rows


def test_exactly_one_system_type_and_it_is_never_required():
    system = [t for t in DEFAULT_DOCUMENT_TYPES if t[4] is not None]
    assert len(system) == 1
    kind, name, required, _expiry, code = system[0]
    assert (kind.value, name, required, code) == (
        "STUDENT",
        "Себептүү катышпоо маалымкаты",
        False,
        EXCUSE_CERTIFICATE_CODE,
    )


def test_seed_is_idempotent_and_keeps_the_rectors_edits(db: Session):
    # The db fixture has already seeded once.
    assert len(db.scalars(select(DocumentType)).all()) == 15
    passport = db.scalar(select(DocumentType).where(DocumentType.name == "Паспорттун көчүрмөсү"))
    passport.is_required = False
    db.commit()

    seed_default_types(db)
    db.commit()

    assert len(db.scalars(select(DocumentType)).all()) == 15
    db.refresh(passport)
    assert passport.is_required is False
