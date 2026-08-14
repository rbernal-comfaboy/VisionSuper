import json
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone

from sqlalchemy import Column, Integer, String, DateTime, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class ColumnConfig(Base):
    __tablename__ = "column_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    template_code: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    config_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    def get_columns(self) -> List[Dict[str, Any]]:
        return json.loads(self.config_json) if self.config_json else []

    def set_columns(self, columns: List[Dict[str, Any]]):
        self.config_json = json.dumps(columns, ensure_ascii=False, default=str)
