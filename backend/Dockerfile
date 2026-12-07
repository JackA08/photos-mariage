FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

ENV NODE_ENV=production MALLOC_ARENA_MAX=2
WORKDIR /app

COPY --chmod=0644 package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY migrations ./migrations
RUN chmod -R a+rX src migrations

USER node
EXPOSE 3000

CMD ["node", "src/server.js"]
