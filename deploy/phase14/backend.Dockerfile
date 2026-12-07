FROM node:26-trixie-slim AS base
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
FROM base AS dependencies
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
RUN npm ci --include=dev
FROM dependencies AS build
COPY apps/backend/ apps/backend/
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build npm run db:generate -w @fincore/backend
RUN npm run build -w @fincore/backend
FROM build AS migrate
ENV PATH=/app/apps/backend/node_modules/.bin:/app/node_modules/.bin:$PATH
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm
WORKDIR /app/apps/backend
USER node
CMD ["prisma", "migrate", "deploy", "--config", "prisma7.config.ts"]
FROM build AS production-dependencies
RUN npm prune --omit=dev --ignore-scripts && mkdir -p apps/backend/node_modules
FROM base AS runtime
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=production-dependencies --chown=node:node /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=build --chown=node:node /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=build --chown=node:node /app/apps/backend/dist ./apps/backend/dist
WORKDIR /app/apps/backend
USER node
EXPOSE 5000
CMD ["node", "dist/server.js"]
