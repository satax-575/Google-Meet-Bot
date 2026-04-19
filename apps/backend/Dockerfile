# Production-grade multi-stage Dockerfile for Backend
# Must be built from the monorepo root: docker build -f apps/backend/Dockerfile .

# Stage 1: Build shared types
FROM node:22-alpine AS shared-builder

WORKDIR /workspace

COPY package*.json ./
COPY turbo.json ./
COPY packages/shared-types ./packages/shared-types

RUN npm ci --workspace=@meet-bot/shared-types
RUN npm run build --workspace=@meet-bot/shared-types

# Stage 2: Build backend
FROM node:22-alpine AS backend-builder

WORKDIR /workspace

COPY package*.json ./
COPY turbo.json ./
COPY --from=shared-builder /workspace/packages/shared-types ./packages/shared-types
COPY apps/backend ./apps/backend

RUN npm ci --workspace=@meet-bot/backend
RUN npm run build --workspace=@meet-bot/backend

# Stage 3: Production runtime
FROM node:22-alpine AS production

RUN apk add --no-cache dumb-init

WORKDIR /app

# Copy root lockfile + backend package.json so npm ci works
COPY package-lock.json ./
COPY apps/backend/package.json ./

# Install production deps only using root lockfile
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# Copy built backend
COPY --from=backend-builder /workspace/apps/backend/dist ./dist

# Copy shared-types into node_modules
COPY packages/shared-types/package.json ./node_modules/@meet-bot/shared-types/package.json
COPY --from=shared-builder /workspace/packages/shared-types/dist ./node_modules/@meet-bot/shared-types/dist

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 && \
    chown -R nodejs:nodejs /app

USER nodejs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3001/api/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
