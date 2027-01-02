FROM rust:1-alpine AS tokei
ARG TOKEI_VERSION=15.0.0
RUN cargo install tokei --version "$TOKEI_VERSION" --locked --root /tokei

FROM node:22-alpine
# Node doesn't handle signals or reap git's orphaned processes as PID 1.
RUN apk add --no-cache git tini
COPY --from=tokei /tokei/bin/tokei /usr/local/bin/tokei
WORKDIR /app
ENV NODE_ENV=production DATABASE=/app/data/loc-badges.db
COPY package.json package-lock.json ./
# better-sqlite3 includes a prebuilt binary, but npm tries to compile it anyway.
RUN npm ci --omit=dev --ignore-scripts
# tsx reads the JSX settings from tsconfig.json.
COPY tsconfig.json ./
COPY src ./src
RUN mkdir data && chown node:node data
USER node
VOLUME /app/data
EXPOSE 3000
ENTRYPOINT ["tini", "--"]
CMD ["node", "--import", "tsx", "src/server.ts"]
