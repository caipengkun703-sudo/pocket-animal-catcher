FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY admin ./admin
COPY packages ./packages
COPY game ./game
COPY assets/animal-library/forest/animal-forest-001/large.png ./assets/animal-library/forest/animal-forest-001/large.png
RUN npm run admin:build

FROM nginx:stable-alpine
COPY admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/admin/dist/ /usr/share/nginx/html/
EXPOSE 8080
