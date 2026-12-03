FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY vite.player.config.ts ./
COPY game ./game
COPY packages ./packages
COPY public/expert100-v2/release.json ./public/expert100-v2/release.json
COPY assets/animal-library ./assets/animal-library
COPY assets/cartoon-gallery ./assets/cartoon-gallery
COPY scripts/cartoon-gallery/content.mjs ./scripts/cartoon-gallery/
COPY scripts/v0242/baseline-content.mjs ./scripts/v0242/
COPY scripts/v0243/player-content.mjs ./scripts/v0243/
COPY scripts/v0250/web-rules.mjs ./scripts/v0250/
COPY scripts/v0251/player-content.mjs ./scripts/v0251/
COPY campaign/v0251/stage1 ./campaign/v0251/stage1
COPY scripts/visible-bonds/content.mjs scripts/visible-bonds/release-entries.mjs ./scripts/visible-bonds/
COPY campaign/v0262.1-visible/entries ./campaign/v0262.1-visible/entries
COPY campaign/v0262.1-diagonal/entries ./campaign/v0262.1-diagonal/entries
COPY scripts/diagonal-bonds/content.mjs scripts/diagonal-bonds/release-entries.mjs ./scripts/diagonal-bonds/
ARG PLAYER_MODE=production
RUN ./node_modules/.bin/vite build --config vite.player.config.ts --mode "$PLAYER_MODE" --outDir /app/player-dist

FROM nginx:stable-alpine
ARG PLAYER_GATEWAY=nginx.conf
COPY infra/player/${PLAYER_GATEWAY} /etc/nginx/conf.d/default.conf
COPY --from=build /app/player-dist/ /usr/share/nginx/html/play/
EXPOSE 8080
