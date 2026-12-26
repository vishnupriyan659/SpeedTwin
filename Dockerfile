FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY server/package*.json ./server/
COPY final-frontend/package*.json ./final-frontend/
RUN npm install && npm install --prefix final-frontend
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
