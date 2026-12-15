FROM node:24.22.1-alpine AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY tsconfig*.json ./
COPY src ./src
RUN npm run typecheck && npm run build

FROM node:24.22.1-alpine AS production

WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/lib ./lib

USER node
EXPOSE 4100 8080
CMD ["node", "lib/index.js"]
