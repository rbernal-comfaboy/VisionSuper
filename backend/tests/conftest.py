import asyncio
import uuid

import pytest
import pytest_asyncio

from app.core.database import AsyncSessionLocal


@pytest.fixture(scope="session")
def event_loop():
    """El engine async de app.core.database es un singleton de modulo creado una sola vez;
    con el event loop por-test que usa pytest-asyncio por defecto, la segunda prueba rompe
    la conexion (asyncpg queda atado al loop de la primera). Se comparte un unico loop para
    toda la sesion de pytest, igual que la app en produccion usa un unico loop por proceso.
    (asyncio_default_fixture_loop_scope=session en pytest.ini no basta solo: tambien hay que
    fijar el loop de las funciones de test, no solo el de los fixtures.)"""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture
async def db_session():
    """Sesion real contra la base de datos de desarrollo (la misma que usa la app). No hay
    una base de datos de pruebas separada en este entorno, asi que cada test que escribe
    datos debe usar un identificador unico (ver `unique_suffix`) y limpiar lo que creo."""
    async with AsyncSessionLocal() as session:
        yield session
        await session.close()


@pytest.fixture
def unique_suffix():
    return uuid.uuid4().hex[:8]
