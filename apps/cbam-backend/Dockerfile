FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --quiet --fetch-retries=0 && npm cache clean --force
COPY src ./src
COPY public ./public
RUN mkdir var && chown node:node var
USER node
EXPOSE 8080
CMD ["node", "src/main.mjs"]
