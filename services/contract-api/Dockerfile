FROM golang:1.26-alpine AS build
WORKDIR /src
COPY packages/go-kit packages/go-kit
COPY services/contract-api/go.mod services/contract-api/go.sum services/contract-api/
WORKDIR /src/services/contract-api
RUN go mod download
COPY services/contract-api .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /contract-api ./cmd/contract-api

FROM alpine:3.22
COPY --from=build /contract-api /contract-api
USER nobody
ARG APP_VERSION=dev GIT_SHA=local BUILT_AT=
ENV PORT=8080 APP_VERSION=$APP_VERSION GIT_SHA=$GIT_SHA BUILT_AT=$BUILT_AT
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["/contract-api"]
