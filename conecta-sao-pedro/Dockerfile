# Conecta São Pedro: um contêiner só serve a API e o aplicativo web.

# 1) Compila o aplicativo web.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

# 2) Imagem final: só o servidor, suas dependências e o aplicativo já compilado.
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=3333 \
    DB_PATH=/data/conecta.db \
    UPLOADS_DIR=/data/uploads
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server && npm cache clean --force
COPY server/src server/src
COPY server/import server/import
COPY --from=build /app/web/dist web/dist
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data/uploads && chown -R node:node /data

# Banco de dados e fotos enviadas ficam em /data: monte um volume aqui para não perder nada a cada publicação.
VOLUME /data
EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3333) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/src/index.js"]
