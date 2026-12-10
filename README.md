# SADUCI

**Sistema de Ayuda a la Decisión en la Unidad de Cuidados Intensivos** es un
proyecto académico de software para ayudar al personal clínico a consultar
información de pacientes, revisar predicciones y explorar simulaciones de
cuidados intensivos.

> SADUCI es una herramienta de investigación y ayuda a la valoración clínica.
> No sustituye el criterio profesional ni los protocolos de la institución.
> Las predicciones no deben usarse como diagnósticos ni como garantía de un
desenlace clínico.

## Arquitectura

La plataforma web usa un backend de microservicios. El navegador se comunica con
los servicios a través de los Route Handlers del frontend y el API Gateway.

```mermaid
flowchart LR
    Browser[Personal clínico] --> Platform[Plataforma web · Next.js]
    Platform --> Gateway[API Gateway · FastAPI]
    Gateway --> Users[Servicio de usuarios]
    Gateway --> Patients[Servicio de pacientes]
    Gateway --> Predictions[Servicio de predicción]
    Gateway --> Simulation[Servicio de simulación]
    Users --> UserDB[(PostgreSQL)]
    Patients --> PatientDB[(PostgreSQL)]
    Predictions --> PredictionDB[(PostgreSQL)]
    Simulation --> SimulationDB[(PostgreSQL)]
```

| Componente | Puerto local | Responsabilidad |
| --- | ---: | --- |
| Plataforma web | 4000 | Interfaz clínica y BFF |
| API Gateway | 7000 | Autenticación, autorización y enrutado |
| Servicio de usuarios | 7001 | Usuarios y roles |
| Servicio de pacientes | 7002 | Registro de pacientes |
| Servicio de predicción | 7003 | Predicciones y explicaciones |
| Servicio de simulación | 7004 | Simulación ICU y pruebas estadísticas |

## Desarrollo local

Se requiere Docker Compose para el backend y Bun para la plataforma.

```bash
cd apps/core
cp .env.example .env
# Configura los valores de desarrollo requeridos en .env.
docker compose up --build
```

En otra terminal:

```bash
cd apps/platform
bun install
bun run dev
```

Abre `http://localhost:4000`. El API Gateway está disponible en
`http://localhost:7000`.

## Verificación

```bash
python scripts/saduci.py test
cd apps/platform
bun run test
bunx tsc --noEmit
bun run lint
```

La prueba de navegador de supervivencia en UCI necesita servicios locales y una
base de datos desechable: crea un registro sintético y requiere habilitar
explícitamente la escritura antes de ejecutarla:

```bash
cd apps/platform
E2E_ALLOW_DB_WRITES=1 bun run test:e2e:hospital-survival
```

## Licencia

El código se publica para consulta. No se concede permiso para usar, modificar
o redistribuir SADUCI. Todos los derechos reservados.
