# API imajı (Coolify). Repo kökünden derlenir: pnpm kilidi ve çalışma alanı ayarı kökte.
FROM node:24-slim
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter api
COPY apps/api apps/api
RUN pnpm --filter api build
# migration klasörü (drizzle/) çalışma dizinine göre çözülür
WORKDIR /app/apps/api
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node", "dist/main"]
