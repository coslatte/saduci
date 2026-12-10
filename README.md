# SADUCI

Sistema de Ayuda a la Decisión en la Unidad de Cuidados Intensivos. Proyecto
académico desarrollado en el contexto del Hospital Universitario Arnaldo Milián
Castro.

El repositorio reúne el código de la plataforma y las instrucciones de desarrollo.

## Desarrollo

- Backend: `cd apps/core && cp .env.example .env && docker compose up --build`
- Plataforma: `cd apps/platform && bun install && bun run dev`
- Instrucciones para agentes: `AGENTS.md` y `.agents/`

El gateway está en `http://localhost:7000` y la plataforma en
`http://localhost:4000`. Consulta las instrucciones de desarrollo de este proyecto.
