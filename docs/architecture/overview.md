# Phase 1 architecture

Browser -> Next.js -> Express API. FastAPI runs separately and is not yet called by Express. PostgreSQL will own financial records; Redis will support jobs/cache in later phases. No database, authentication or financial transactions exist yet.

The frontend validates the health response with Zod and uses TanStack Query. Express uses request IDs, Helmet, local development CORS and bounded JSON requests. Readiness checks only the process. These controls do not constitute production security.
