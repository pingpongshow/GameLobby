FROM node:22-alpine
ENV NODE_ENV=production PORT=8686 DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
COPY games ./games
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8686
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8686/healthz >/dev/null || exit 1
CMD ["node", "server/index.js"]
