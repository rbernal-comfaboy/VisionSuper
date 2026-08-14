from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class ValidationRule(BaseModel):
    type: str = Field(
        ...,
        description="enum|date|numeric_range|regex_pattern|text_length|aggregate",
    )
    message: Optional[str] = None
    params: Dict[str, Any] = Field(default_factory=dict)
    params_example: Optional[Dict[str, Any]] = None


class AutoFormat(BaseModel):
    type: str = Field(
        ..., description="pad_left|pad_right|uppercase|lowercase|remove_spaces|truncate"
    )
    char: str = "0"
    length: int = 10


class ColumnDefinition(BaseModel):
    field: str = Field(..., description="Nombre del campo (key del JSON)")
    header_name: str = Field(..., description="Titulo de la columna visible")
    data_type: str = Field(
        default="string", description="string|integer|decimal|date|boolean"
    )
    width: Optional[int] = 150
    editable: bool = True
    required: bool = True
    default_value: Optional[Any] = None
    validation: Optional[ValidationRule] = None
    auto_format: Optional[AutoFormat] = None


class ColumnConfigCreate(BaseModel):
    template_code: str
    columns: List[ColumnDefinition]


class ColumnConfigResponse(BaseModel):
    id: int
    template_code: str
    columns: List[ColumnDefinition]
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ColumnConfigUpsert(BaseModel):
    columns: List[ColumnDefinition]
