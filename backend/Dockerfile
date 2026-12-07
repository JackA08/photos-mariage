FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY --chmod=0644 package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY migrations ./migrations
RUN chmod -R a+rX src migrations

USER node
EXPOSE 3000

CMD ["node", "src/server.js"]
