from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class IngestSourceRequest(BaseModel):
    report_code: str
    period: str
    source_type: str
    source_label: Optional[str] = None
    records: List[Dict[str, Any]]


class ConsolidateRequest(BaseModel):
    key_fields: List[str]
    priority_rules: Optional[Dict[str, List[str]]] = None
