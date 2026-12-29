import csv
import io
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select, text, Integer

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.models.reports_and_homologation import MasterHomologation, ReferenceTable
from app.schemas.reports import (
    HomologationCategorySummary,
    HomologationCreate,
    HomologationResponse,
    HomologationUpdate,
    ReferenceTableCreate,
    ReferenceTableUpdate,
    ReferenceTableResponse,
    BulkHomologationRequest,
)
from app.services.auth_service import get_current_admin, get_current_user

router = APIRouter(prefix="/homologation", tags=["Homologacion"])


async def _fields_using_category(db: AsyncSession, category: str) -> List[str]:
    result = await db.execute(
        text(
            "SELECT report_code || '.' || field_name FROM regulatory_field_specs "
            "WHERE domain_category = :cat ORDER BY 1"
        ),
        {"cat": category},
    )
    return [r[0] for r in result.all()]


@router.get("/reference-tables", response_model=List[ReferenceTableResponse])
async def list_reference_tables(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Metadata de las tablas de referencia/dominio (Eje 5, T2): a que tabla numerada del
    anexo tecnico corresponde cada categoria, si es lista de validez u homologacion, y que
    campos la usan hoy (T5) -- antes esto solo se podia averiguar buscando a mano en el
    codigo."""
    rows = (await db.execute(select(ReferenceTable).order_by(ReferenceTable.category))).scalars().all()
    out = []
    for r in rows:
        used_by = await _fields_using_category(db, r.category)
        out.append(
            ReferenceTableResponse(
                category=r.category, table_number=r.table_number, title=r.title,
                kind=r.kind, anexo_report_code=r.anexo_report_code, description=r.description,
                used_by_fields=used_by,
            )
        )
    return out


@router.post("/reference-tables", response_model=ReferenceTableResponse, status_code=status.HTTP_201_CREATED)
async def create_reference_table(
    data: ReferenceTableCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    existing = await db.get(ReferenceTable, data.category)
    if existing:
        raise HTTPException(400, f"Ya existe la tabla de referencia '{data.category}'")
    table = ReferenceTable(**data.model_dump())
    db.add(table)
    await db.commit()
    await db.refresh(table)
    return ReferenceTableResponse(**{**data.model_dump(), "used_by_fields": []})


@router.put("/reference-tables/{category}", response_model=ReferenceTableResponse)
async def update_reference_table(
    category: str,
    data: ReferenceTableUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    table = await db.get(ReferenceTable, category)
    if not table:
        raise HTTPException(404, "Tabla de referencia no encontrada")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(table, field, value)
    await db.commit()
    await db.refresh(table)
    used_by = await _fields_using_category(db, category)
    return ReferenceTableResponse(
        category=table.category, table_number=table.table_number, title=table.title,
        kind=table.kind, anexo_report_code=table.anexo_report_code, description=table.description,
        used_by_fields=used_by,
    )


@router.get("/reference-tables/duplicates")
async def find_possible_duplicate_tables(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Eje 5, T4: detecta pares de categorias activas que probablemente representan el MISMO
    concepto. Comparar por source_code no sirve en este dominio -- casi todas las tablas de la
    circular son enumeraciones chicas con codigos convencionales (1, 2, 3...), asi que tablas
    totalmente distintas (Tipo de Sector vs Sexo) comparten codigos por pura coincidencia y
    disparan falsos positivos todo el tiempo. La señal real es la DESCRIPCION de cada fila
    (ej. "Cedula de Ciudadania" aparecia igual en 'TIPO_DOC' y en 'TABLA_4_TIPO_IDENTIFICACION'
    aunque sus codigos fueran distintos, 'CC' vs '1') -- eso es lo que de verdad delato el
    duplicado que se encontro y resolvio en esta sesion."""
    result = await db.execute(
        select(MasterHomologation.category, MasterHomologation.description).where(
            MasterHomologation.is_active == True, MasterHomologation.description.isnot(None)
        )
    )
    by_category: dict = {}
    for category, desc in result.all():
        norm = desc.strip().lower()
        if norm:
            by_category.setdefault(category, set()).add(norm)

    categories = list(by_category.keys())
    duplicates = []
    for i in range(len(categories)):
        for j in range(i + 1, len(categories)):
            a, b = categories[i], categories[j]
            set_a, set_b = by_category[a], by_category[b]
            if not set_a or not set_b:
                continue
            shared = set_a & set_b
            overlap = len(shared) / min(len(set_a), len(set_b))
            # Al menos 2 descripciones iguales (una sola coincidencia, ej. "No aplica" o
            # "Otro", es demasiado comun para significar nada) y al menos el 40% de la tabla
            # mas chica solapada.
            if len(shared) >= 2 and overlap >= 0.4:
                duplicates.append({
                    "category_a": a, "category_b": b,
                    "shared_descriptions": sorted(shared),
                    "overlap_pct": round(overlap * 100, 1),
                })
    return {"duplicates": duplicates}


@router.post("/{category}/bulk", response_model=List[HomologationResponse])
async def bulk_create_homologations(
    category: str,
    request: BulkHomologationRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    """Eje 5, T3: carga varias filas de una tabla de una sola vez (pegadas desde el anexo
    tecnico), en vez de una por una -- util para tablas grandes (TABLA_15 tiene 44 filas,
    TABLA_9 tiene 27)."""
    existing = await db.execute(
        select(MasterHomologation.source_code).where(MasterHomologation.category == category)
    )
    existing_codes = {r[0] for r in existing.all()}
    created = []
    for item in request.items:
        if item.source_code in existing_codes:
            continue
        row = MasterHomologation(
            category=category, source_code=item.source_code, target_code=item.target_code,
            description=item.description, is_active=True,
        )
        db.add(row)
        created.append(row)
        existing_codes.add(item.source_code)
    await db.commit()
    for row in created:
        await db.refresh(row)
    return created


@router.get("/{category}/export-csv")
async def export_category_csv(
    category: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Eje 5, T8: exporta una tabla completa a CSV (codigo, codigo destino, descripcion)."""
    rows = (
        await db.execute(
            select(MasterHomologation)
            .where(MasterHomologation.category == category)
            .order_by(MasterHomologation.source_code)
        )
    ).scalars().all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["source_code", "target_code", "description", "is_active"])
    for r in rows:
        writer.writerow([r.source_code, r.target_code, r.description or "", r.is_active])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{category}.csv"'},
    )


@router.get("/categories/summary", response_model=List[HomologationCategorySummary])
async def list_categories_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(
            MasterHomologation.category,
            func.count(MasterHomologation.id),
            func.sum(func.cast(MasterHomologation.is_active, Integer)),
        ).group_by(MasterHomologation.category).order_by(MasterHomologation.category)
    )
    return [
        HomologationCategorySummary(category=row[0], total=row[1], active=row[2] or 0)
        for row in result.all()
    ]


@router.post("/", response_model=HomologationResponse, status_code=status.HTTP_201_CREATED)
async def create_homologation(
    data: HomologationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    existing = await db.execute(
        select(MasterHomologation).where(
            MasterHomologation.category == data.category,
            MasterHomologation.source_code == data.source_code,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, f"Ya existe el codigo '{data.source_code}' en la categoria '{data.category}'")

    homologation = MasterHomologation(
        category=data.category,
        source_code=data.source_code,
        target_code=data.target_code,
        description=data.description,
        is_active=True,
    )
    db.add(homologation)
    await db.commit()
    await db.refresh(homologation)
    return homologation


@router.get("/", response_model=List[HomologationResponse])
async def list_homologations(
    category: Optional[str] = None,
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(MasterHomologation)
    if not include_inactive:
        query = query.where(MasterHomologation.is_active == True)
    if category:
        query = query.where(MasterHomologation.category == category)
    query = query.order_by(MasterHomologation.category, MasterHomologation.source_code)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{homologation_id}", response_model=HomologationResponse)
async def get_homologation(
    homologation_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")
    return homologation


@router.put("/{homologation_id}", response_model=HomologationResponse)
async def update_homologation(
    homologation_id: UUID,
    data: HomologationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")

    if data.source_code is not None:
        homologation.source_code = data.source_code
    if data.target_code is not None:
        homologation.target_code = data.target_code
    if data.description is not None:
        homologation.description = data.description
    if data.is_active is not None:
        homologation.is_active = data.is_active

    await db.commit()
    await db.refresh(homologation)
    return homologation


@router.delete("/{homologation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_homologation(
    homologation_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin),
):
    homologation = await db.get(MasterHomologation, homologation_id)
    if not homologation:
        raise HTTPException(status_code=404, detail="Homologacion no encontrada")

    homologation.is_active = False
    await db.commit()
