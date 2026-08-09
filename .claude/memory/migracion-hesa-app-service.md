---
name: migracion-hesa-app-service
description: Estado de la migración de hesa-coming-soon de Static Web App a App Service (Fases 1-3 hechas; cutover DNS y decomisión pendientes)
metadata: 
  node_type: memory
  type: project
  originSessionId: f7328a87-c9b3-442a-823c-dfa34e0822d2
---

Migración de `hesa-coming-soon` (repo `linkdesignOrganization/hesa-coming-soon`) de Azure **Static Web App → App Service**, homóloga a la de mirabolante. Ejecutadas el **2026-05-31** las **Fases 1–3** del plan (`PLAN-migracion-app-service.md`, local/gitignored):

- **App Service** `hesa-coming-soon` en RG `HESA-RG`, reusando el plan B3 `ASP-WebSite-b6c1` (RG `WebSite`). Runtime NODE:22-lts, `WEBSITE_RUN_FROM_PACKAGE=1`, servido por `server.js` zero-dep. Vivo en `https://hesa-coming-soon.azurewebsites.net` (200, headers de hardening, gzip).
- **OIDC**: app reg `github-actions-hesa-coming-soon-deploy` (AZURE_CLIENT_ID `2a004101-709a-4dd4-845d-65293b42a30f`), federated credential a `refs/heads/main`, role Website Contributor scoped solo al sitio. Repo variables AZURE_CLIENT_ID/TENANT_ID/SUBSCRIPTION_ID seteadas.
- **Workflow** `.github/workflows/azure-appservice-hesa-coming-soon.yml` mergeado a `main`, CI verde. El workflow del SWA sigue vivo (rollback).

**Pendiente (gates del usuario):**
- **Fase 4 — Cutover DNS** en GoDaddy (estrategia forwarding apex→www). Runbook listo en `CUTOVER-DNS-godaddy.md` (local/gitignored). Producción `hesa.co.cr`/`www` **se sigue sirviendo del SWA** hasta el cutover. **BLOQUEADO:** el usuario no tiene acceso al panel DNS de GoDaddy; lo gestiona con el cliente (~martes 2026-06-02).
- **Fase 5 — Decomisión del SWA** (`Microsoft.Web/staticSites/hesa-coming-soon` en `HESA-RG`) — solo tras cutover estable + OK explícito. ⚠️ Colisión de nombre: borrar el `staticSites` por ID exacto, nunca el `sites`.

**Why:** el repo no refleja que es una migración a medias; el SWA y el App Service coexisten en `HESA-RG` con el mismo nombre.
**How to apply:** para retomar, seguir `CUTOVER-DNS-godaddy.md`. Sub `CEFSA-prod` `4bdfcf40-ec56-4258-92e9-6f31b977a808`, tenant `566e7def-c2ee-49b7-91e5-b045805f416a`.
