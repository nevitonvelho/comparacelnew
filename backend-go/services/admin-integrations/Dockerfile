FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production ADMIN_SERVICE_PORT=3011 ADMIN_STATE_DIR=/state
RUN mkdir -p /state && chown node:node /state
COPY --chown=node:node server ./server
COPY --chown=node:node lib ./lib
COPY --chown=node:node node_modules ./node_modules
COPY --chown=node:node package.json routes.json server.cjs amazon-price-sync.cjs shopee-price-sync.cjs ./
USER node
CMD ["node", "--max-old-space-size=512", "server.cjs"]
