FROM golang:1.27.3-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
ENV GOMAXPROCS=2 GOMEMLIMIT=256MiB
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/api ./cmd/api && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/migrate ./cmd/migrate && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/worker ./cmd/worker && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/snapshot ./cmd/snapshot && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/media-sync ./cmd/media-sync && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/identity-audit ./cmd/identity-audit && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/offer-cleanup ./cmd/offer-cleanup && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/firebase-archive ./cmd/firebase-archive && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/awin-sync ./cmd/awin-sync && \
    CGO_ENABLED=0 go build -trimpath -tags=nomsgpack -o /out/matching-index ./cmd/matching-index
FROM alpine:3.23
COPY services/product-matching/requirements.txt /opt/matcher/requirements.txt
RUN apk add --no-cache ca-certificates tzdata python3 py3-pip && \
    python3 -m venv /opt/matcher/venv && \
    /opt/matcher/venv/bin/pip install --no-cache-dir --only-binary=:all: -r /opt/matcher/requirements.txt && \
    addgroup -g 10001 app && adduser -D -u 10001 -G app app && mkdir -p /data/media && chown app:app /data/media
COPY services/product-matching/compare_images.py /opt/matcher/compare_images.py
COPY --from=build /out/ /usr/local/bin/
USER 10001:10001
WORKDIR /data
ENV HTTP_ADDR=0.0.0.0:8080 MEDIA_ROOT=/data/media PYTHON_BINARY=/opt/matcher/venv/bin/python3 MATCHER_SCRIPT=/opt/matcher/compare_images.py
EXPOSE 8080
ENTRYPOINT ["api"]
