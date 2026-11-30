FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter @dashboard/api...
RUN pnpm --filter @dashboard/api build
WORKDIR /repo/apps/api
ENV NODE_ENV=production PORT=3000 DATABASE_URL=file:/data/app.db
EXPOSE 3000
# Demo entrypoint: create/upgrade the schema, seed once (idempotent), then start.
CMD ["sh", "-c", "npx prisma db push --skip-generate && npx ts-node prisma/seed.ts && node dist/main.js"]
