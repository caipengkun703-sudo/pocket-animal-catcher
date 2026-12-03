FROM node:24-alpine AS build
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/tsconfig*.json ./
COPY editor/src/native-png.ts /app/editor/src/native-png.ts
COPY packages/visible-bonds /app/packages/visible-bonds
COPY packages/runtime-rescue /app/packages/runtime-rescue
COPY packages/level-format /app/packages/level-format
COPY packages/core /app/packages/core
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS runtime
ENV NODE_ENV=production ASSET_DIR=/var/lib/animal-catcher/assets
WORKDIR /app/backend
COPY package.json /app/package.json
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./
COPY packages/core /app/packages/core
COPY packages/editor-model /app/packages/editor-model
COPY packages/analysis /app/packages/analysis
COPY packages/operations /app/packages/operations
COPY packages/visible-bonds /app/packages/visible-bonds
COPY packages/runtime-rescue /app/packages/runtime-rescue
COPY packages/level-format /app/packages/level-format
COPY database/migrations /app/database/migrations
COPY infra/postgres/grant-runtime.cjs infra/postgres/runtime-grants.sql /app/infra/postgres/
RUN mkdir -p /var/lib/animal-catcher/assets && chown node:node /var/lib/animal-catcher/assets
USER node
EXPOSE 4100
CMD ["node", "dist/server.js"]

FROM runtime AS seed
COPY scripts/visible-bonds/release-entries.mjs /app/scripts/visible-bonds/release-entries.mjs
COPY campaign/v0262.1-visible/entries /app/campaign/v0262.1-visible/entries
COPY campaign/v0262.1-diagonal/entries /app/campaign/v0262.1-diagonal/entries
COPY scripts/diagonal-bonds/release-entries.mjs /app/scripts/diagonal-bonds/release-entries.mjs
COPY campaign/v0251/stage1/selection.json /app/campaign/v0251/stage1/selection.json
COPY campaign/v0251/stage1/levels /app/campaign/v0251/stage1/levels
COPY scripts/v0241/verify-seed.mjs /app/scripts/v0241/verify-seed.mjs
COPY public/expert100-v2/release.json /app/public/expert100-v2/release.json
COPY assets/animal-library /app/assets/animal-library
CMD ["node", "dist/seed-content.js"]
