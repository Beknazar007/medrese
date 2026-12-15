from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import DocumentOwnerKind

# Kept in one place: the API, the upload checks and the database CHECKs must agree on these.
ALLOWED_CONTENT_TYPES = ("application/pdf", "image/jpeg", "image/png")
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_FILES_PER_DOCUMENT = 5
EXCUSE_CERTIFICATE_CODE = "EXCUSE_CERTIFICATE"


class DocumentType(Base):
    """A kind of paper the madrasa keeps (passport copy, contract, ...), separately for students and
    teachers. system_code marks the one type the app itself relies on (the excuse certificate)."""

    __tablename__ = "document_types"
    __table_args__ = (
        UniqueConstraint("owner_kind", "name", name="uq_document_types_owner_name"),
        # The excuse certificate type is never required or archived, even if someone bypasses the API:
        # otherwise every student without an excuse would show up as "missing a document".
        CheckConstraint(
            "system_code IS NULL OR (is_required = false AND is_archived = false)",
            name="ck_document_types_system_flags",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_kind: Mapped[DocumentOwnerKind] = mapped_column(
        Enum(DocumentOwnerKind, name="document_owner_kind"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    is_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    has_expiry: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    system_code: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def is_system(self) -> bool:
        return self.system_code is not None


class Document(Base):
    """One paper of one person; its pages are DocumentFile rows. The file bytes live in object storage,
    never in the database. Deletion is soft (deleted_at) so the rector can restore it for 30 days."""

    __tablename__ = "documents"
    __table_args__ = (
        # A live document has exactly one owner. A document deleted together with its owner keeps no
        # owner at all — owner_label then remembers whose it was.
        CheckConstraint(
            "(student_id IS NOT NULL AND teacher_id IS NULL) "
            "OR (student_id IS NULL AND teacher_id IS NOT NULL) "
            "OR deleted_at IS NOT NULL",
            name="ck_documents_one_owner",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    document_type_id: Mapped[int] = mapped_column(
        ForeignKey("document_types.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    student_id: Mapped[int | None] = mapped_column(
        ForeignKey("students.id", ondelete="SET NULL"), nullable=True, index=True
    )
    teacher_id: Mapped[int | None] = mapped_column(
        ForeignKey("teacher_profiles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    excuse_id: Mapped[int | None] = mapped_column(
        ForeignKey("student_excuses.id", ondelete="SET NULL"), nullable=True, index=True
    )
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    owner_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    deleted_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    type: Mapped[DocumentType] = relationship()
    files: Mapped[list["DocumentFile"]] = relationship(
        back_populates="document", order_by="DocumentFile.position", cascade="all, delete-orphan"
    )
    student: Mapped["Student | None"] = relationship()
    teacher: Mapped["TeacherProfile | None"] = relationship()
    excuse: Mapped["StudentExcuse | None"] = relationship()
    created_by: Mapped["User | None"] = relationship(foreign_keys=[created_by_id])
    deleted_by: Mapped["User | None"] = relationship(foreign_keys=[deleted_by_id])

    @property
    def owner_kind(self) -> DocumentOwnerKind:
        return self.type.owner_kind


class DocumentFile(Base):
    """One page of a document: where it lies in storage and what it is. object_key is random and never
    reused, so a database restored from backup always points at the right files."""

    __tablename__ = "document_files"
    __table_args__ = (
        UniqueConstraint("document_id", "position", name="uq_document_files_document_position"),
        CheckConstraint("position BETWEEN 1 AND 5", name="ck_document_files_position"),
        CheckConstraint(
            "content_type IN ('application/pdf', 'image/jpeg', 'image/png')", name="ck_document_files_content_type"
        ),
        CheckConstraint("size_bytes BETWEEN 1 AND 10485760", name="ck_document_files_size"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    object_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    content_type: Mapped[str] = mapped_column(String(32), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    document: Mapped[Document] = relationship(back_populates="files")
