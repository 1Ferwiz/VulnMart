
# Stage 1: Install dependencies and build NestJS
FROM node:24-alpine AS builder

WORKDIR /app

# Install dependencies from the API project
COPY app/api/package*.json ./
RUN npm ci

# Copy Prisma schema from the repository root
COPY db ./db

# Generate Prisma Client for Linux
RUN npx prisma generate --schema=./db/schema.prisma

# Copy NestJS source and configuration
COPY app/api/ ./

# Compile NestJS
RUN npm run build


# Stage 2: Production runtime
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Install production dependencies
COPY app/api/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy generated Prisma Client and engine
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

# Copy compiled NestJS application
COPY --from=builder /app/dist ./dist

# Keep database schema available for migrations
COPY --from=builder /app/db ./db

EXPOSE 3000

CMD ["node", "dist/src/main.js"]
