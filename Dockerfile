FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/
COPY new-frontend/package*.json ./new-frontend/
RUN npm install && npm install --prefix new-frontend
COPY . .
ARG VITE_SPEEDTWIN_API_BASE_URL=same-origin
ENV VITE_SPEEDTWIN_API_BASE_URL=$VITE_SPEEDTWIN_API_BASE_URL
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
COPY --from=builder /app /app
EXPOSE 5000
CMD ["npm", "start"]
