FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY vite.player.config.ts ./
COPY game ./game
COPY packages ./packages
RUN npm run player:build

FROM nginx:stable-alpine
COPY infra/player/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/player-dist/ /usr/share/nginx/html/play/
EXPOSE 8080
