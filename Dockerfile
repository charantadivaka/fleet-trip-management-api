FROM node:20-alpine

# Set working directory
WORKDIR /usr/src/app

# Install dependencies first (leverage Docker cache)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application code and SQL scripts
COPY src/ ./src/
COPY sql/ ./sql/

# Expose HTTP port
EXPOSE 3000

# Set default production environment
ENV NODE_ENV=production

# Start production server
CMD ["node", "src/server.js"]
