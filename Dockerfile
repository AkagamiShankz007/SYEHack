FROM node:24-slim AS build
WORKDIR /app

COPY package.json ./
COPY packages ./packages
COPY content ./content
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm --prefix server install --omit=dev && npm --prefix web install

COPY server ./server
COPY web ./web
RUN npm run build:web

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_DIR=/data

RUN mkdir -p /data && chown node:node /data
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/packages ./packages
COPY --from=build --chown=node:node /app/content ./content
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/web/dist ./web/dist

USER node
EXPOSE 8080
CMD ["node", "server/src/index.ts"]
