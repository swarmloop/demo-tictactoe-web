# Production image of the web. Built by `docker compose up` from this repository.
FROM node:24-slim

WORKDIR /app

# Dependencies are installed before NODE_ENV is set, so the dev dependencies the build needs are installed too.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && chown -R node:node .next

ENV NODE_ENV=production
USER node
EXPOSE 3000

CMD ["node_modules/.bin/next", "start", "-p", "3000"]
