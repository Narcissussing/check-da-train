FROM node:24-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM node:24-alpine AS energie-builder
WORKDIR /app/energie/frontend
COPY energie/frontend/package*.json ./
RUN npm ci
COPY energie/frontend/ .
COPY energie/dates.js ../dates.js
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
COPY --from=energie-builder /app/energie/frontend/dist ./energie/frontend/dist
EXPOSE 3000
CMD ["node", "index.js"]
