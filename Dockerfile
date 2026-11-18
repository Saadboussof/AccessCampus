FROM node:24-slim AS frontend
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY api/ api/
COPY pipeline/ pipeline/
COPY scripts/ scripts/
COPY sql/ sql/
COPY data/synthetic/ data/synthetic/
COPY data/atlas/ data/atlas/
COPY --from=frontend /web/dist/ web/dist/
EXPOSE 8000
