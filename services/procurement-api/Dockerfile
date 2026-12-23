FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY contracts contracts
COPY packages packages
COPY services/procurement-api services/procurement-api
RUN pnpm install --offline --frozen-lockfile --filter @srm/procurement-api...
RUN pnpm --filter @srm/procurement-api build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /repo/services/procurement-api/dist/index.cjs ./
USER node
ARG APP_VERSION=dev GIT_SHA=local BUILT_AT=
ENV NODE_ENV=production PORT=8080 APP_VERSION=$APP_VERSION GIT_SHA=$GIT_SHA BUILT_AT=$BUILT_AT
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "index.cjs"]
