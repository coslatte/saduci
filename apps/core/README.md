# SADUCI Core

Backend FastAPI del monorepo. Incluye el API Gateway y los servicios de usuarios,
pacientes, predicción y simulación, cada uno con su propia base de datos.

## Desarrollo local

Desde este directorio, configura `.env` a partir de `.env.example` y arranca
los servicios:

```bash
cp .env.example .env
docker compose up --build
```

La plataforma web se inicia aparte desde `../platform` con Bun.

## Pruebas y lint

Desde la raíz del monorepo:

```bash
python scripts/saduci.py test
```

Para lint del backend, desde `apps/core`:

```bash
uv run ruff check .
```

Los contratos HTTP están definidos por los schemas en
`src/shared_core/schemas/` y los endpoints implementados en cada servicio.
