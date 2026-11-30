FROM node:24-alpine AS build
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/backend
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./
COPY database/migrations /app/database/migrations
COPY infra/postgres/grant-runtime.cjs infra/postgres/runtime-grants.sql /app/infra/postgres/
USER node
EXPOSE 4100
CMD ["node", "dist/server.js"]

