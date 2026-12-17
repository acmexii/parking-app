# 1단계: 화면 빌드
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY vite.config.js ./
COPY client ./client
RUN npm run build

# 2단계: 운영 이미지 (API 와 빌드된 화면을 Express 하나가 내보낸다)
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
# better-sqlite3 는 패키지에 든 리눅스 바이너리를 그대로 쓴다(컴파일 불필요). 마지막 줄에서 열리는지 확인한다.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
  && node -e "const D=require('better-sqlite3'); new D(':memory:').close()"
COPY server ./server
COPY data/주차면.csv ./data/
COPY --from=build /app/dist ./dist
# DB 는 볼륨(/data)에 둔다. 새 볼륨은 이 폴더의 소유자를 물려받는다.
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/config').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/index.js"]
