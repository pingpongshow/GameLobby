# Zero Hour for Game Night.
#
# Stage 1 builds the WebAssembly engine from source: the community port of
# EA's GPL-3.0 Generals/Zero Hour release, at a pinned commit, plus the Game
# Night patch (single-threaded build for plain-http LAN hosting, lazy HTTP
# game files, fixes). Stage 2 is a small Node server.
#
# The game's own data is NOT in this image: it is mounted read-only at
# /gamedata at run time (see README).
ARG EMSDK_VERSION=4.0.15

FROM emscripten/emsdk:${EMSDK_VERSION} AS engine
ARG ENGINE_REPO=https://github.com/blezzedtop-ui/Generals-WebAssembly
ARG ENGINE_SHA=c19f156f02d6416dfd98070d044eb8203de04e5f
ARG JOBS=16
RUN pip install -q cmake==3.31.6 ninja
WORKDIR /src
RUN git init -q . \
 && git remote add origin "$ENGINE_REPO" \
 && git fetch -q --depth 1 origin "$ENGINE_SHA" \
 && git checkout -q FETCH_HEAD \
 && test "$(git rev-parse HEAD)" = "$ENGINE_SHA"
COPY engine/game-night.patch /src/game-night.patch
RUN git apply --whitespace=nowarn game-night.patch
ENV EMSCRIPTEN_ROOT=/emsdk/upstream/emscripten
RUN cmake --preset emscripten -B build/st -DCMAKE_BUILD_TYPE=Release -DGX_WEB_THREADS=OFF > /tmp/configure.log \
 && cmake --build build/st --target z_generals -j"$JOBS"
# Engine files for the page, plus the complete corresponding source (GPL-3.0 §6).
RUN mkdir -p /out/engine /out/source \
 && cp build/st/GeneralsMD/GeneralsXZH.js build/st/GeneralsMD/GeneralsXZH.wasm web/shell/netbridge.js web/shell/game.js /out/engine/ \
 && cp LICENSE.md /out/source/LICENSE.md \
 && cp game-night.patch /out/source/game-night.patch \
 && git add -A && git -c user.name=build -c user.email=build@localhost commit -qm "Game Night patch" \
 && git archive --format=tar.gz --prefix=generals-webassembly/ -o /out/source/engine-source.tar.gz HEAD \
 && printf '{"buildId":"%s","engineRepo":"%s","engineSha":"%s"}\n' \
      "$(sha256sum build/st/GeneralsMD/GeneralsXZH.wasm | cut -c1-12)" "$ENGINE_REPO" "$ENGINE_SHA" > /out/engine/build.json

FROM node:22-alpine
RUN apk add --no-cache font-liberation \
 && mkdir -p /app/fonts \
 && cp /usr/share/fonts/liberation/LiberationSans-Regular.ttf /app/fonts/arial.ttf \
 && cp /usr/share/fonts/liberation/LiberationSans-Bold.ttf /app/fonts/arialbold.ttf \
 && cp /usr/share/fonts/liberation/LiberationMono-Regular.ttf /app/fonts/couriernew.ttf \
 && cp /usr/share/fonts/liberation/LiberationSerif-Regular.ttf /app/fonts/timesnewroman.ttf
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/server.mjs ./
COPY web /app/web
COPY --from=engine /out/engine /app/web/engine
COPY --from=engine /out/source /app/web/source
ENV NODE_ENV=production PORT=8687 WEB_DIR=/app/web GAMEDATA_DIR=/gamedata MAPS_DIR=/maps FONTS_DIR=/app/fonts
EXPOSE 8687
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8687/healthz >/dev/null || exit 1
CMD ["node", "server.mjs"]
