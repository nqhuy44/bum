# ================================
# STAGE 1: BUILDER
# ================================
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files first to leverage Docker layer caching
COPY package*.json ./

# Install ALL dependencies (including devDependencies like TypeScript)
# 'npm ci' is faster and more reliable than 'npm install' for CI/CD
RUN npm ci

# Copy source code and public assets
COPY . .

# Build TypeScript to JavaScript (Creates /dist folder)
RUN npm run build

# ================================
# STAGE 2: RUNNER (Production)
# ================================
FROM node:18-alpine

# Set environment to production (Optimizes Node.js performance)
ENV NODE_ENV=production

WORKDIR /app

# Copy package files again
COPY package*.json ./

# Install ONLY production dependencies (skips TypeScript, ts-node, types)
# && clean cache to reduce image size
RUN npm ci --only=production && npm cache clean --force

# Copy the compiled JS from the Builder stage
COPY --from=builder /app/dist ./dist

# Copy the static frontend assets
COPY --from=builder /app/public ./public

# SECURITY: Run as the non-root 'node' user provided by the image
USER node

# Expose port
EXPOSE 3000

# Run node directly (Lower overhead than 'npm start')
CMD ["node", "dist/server.js"]