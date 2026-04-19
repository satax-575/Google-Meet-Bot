# Production-grade multi-stage Dockerfile for Bot
# Must be built from the monorepo root: docker build -f apps/bot/Dockerfile .

# Stage 1: Build
FROM node:22-bookworm-slim AS builder

RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

COPY package*.json ./
COPY turbo.json ./
COPY packages/shared-types ./packages/shared-types
COPY apps/bot ./apps/bot

RUN npm ci --workspace=@meet-bot/bot
RUN npm run build --workspace=@meet-bot/bot

# Stage 2: Production runtime
FROM node:22-bookworm-slim

# Set Playwright browsers path to a globally accessible location BEFORE any installs
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# Install Playwright system dependencies + Chromium browser deps + Xvfb + fonts as root
# CRITICAL: xvfb is required to run Chrome in non-headless mode inside a container.
# Google Meet blocks headless Chrome from datacenter IPs, so we MUST use a virtual
# framebuffer (Xvfb) with headless: false in Playwright.
RUN apt-get update && apt-get install -y \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdrm2 libdbus-1-3 libxkbcommon0 libxcomposite1 libxdamage1 \
    libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 \
    libcairo2 libatspi2.0-0 libwayland-client0 \
    xvfb dbus-x11 \
    fonts-liberation fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

# Copy package.json and install production deps (playwright is in dependencies)
# Note: bot has no standalone lock file (monorepo), so use npm install --omit=dev
COPY apps/bot/package.json ./
RUN npm install --omit=dev && npm cache clean --force

# Install Playwright chromium to the shared global path (runs as root)
RUN npx playwright install chromium --with-deps

# Copy built artifacts
COPY --from=builder /workspace/apps/bot/dist ./dist

# Create non-root user and set permissions
RUN groupadd -r botuser && useradd -r -g botuser -m -d /home/botuser botuser && \
    mkdir -p /tmp/playwright-google-auth /tmp/bot-screenshots && \
    chown -R botuser:botuser /app /tmp/playwright-google-auth /tmp/bot-screenshots /home/botuser && \
    chown -R botuser:botuser /ms-playwright

USER botuser

ENV PLAYWRIGHT_AUTH_DIR=/tmp/playwright-google-auth
# Virtual display for non-headless Chrome inside Xvfb
ENV DISPLAY=:99

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "process.exit(0)"

# CRITICAL FIX: Use xvfb-run to create a virtual X display, then launch Chrome
# in NON-HEADLESS mode. Google Meet aggressively blocks headless browsers from
# datacenter IPs. Running real Chrome inside Xvfb makes it indistinguishable
# from a normal desktop browser to Google's bot detection.
CMD ["xvfb-run", "--auto-servernum", "--server-args=-screen 0 1280x720x24 -ac", "node", "dist/index.js"]
