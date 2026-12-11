FROM node:24-alpine3.25 AS build-stage

WORKDIR /workdir

COPY package.json package-lock.json ./

RUN npm ci --loglevel error --no-fund

COPY . .

RUN npm run generate:uows && \
    npm run build && \
    npm prune --omit=dev

FROM alpine:3.25

RUN apk upgrade --no-cache \
 && apk add --no-cache libstdc++ \
 && addgroup -g 1000 node \
 && adduser -u 1000 -G node -s /bin/sh -D node

COPY --from=build-stage /usr/local/bin/node /usr/local/bin/node

USER node

WORKDIR /usr/src/app

COPY --from=build-stage /workdir/node_modules ./node_modules
COPY --from=build-stage /workdir/build ./build
COPY --from=build-stage /workdir/package.json ./

EXPOSE 8100

CMD ["node", "build/index.js"]
