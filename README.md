# Intelligent Labeler-Task Matching Engine

A full-stack contributor optimization platform that matches **100K+ labelers** to high-volume labeling work using skill fit, quality history, retention-aware routing, and ML-based difficulty estimation.

## Stack

- **Frontend:** React + TypeScript + Vite
- **Backend:** FastAPI + PostgreSQL + Redis
- **ML:** scikit-learn + optional Sentence Transformers fallback embeddings
- **Data:** synthetic contributor/task generator with 1M+ labeling-record exporter
- **Deployment:** Docker Compose

## Core capabilities

- Real-time matching API with cached vector scoring
- Task difficulty estimation from text + image nuance metadata
- Contributor growth simulator for retention-aware assignment planning
- A/B testing hooks for validating ranking changes
- Dashboard for match quality, experiment metrics, and contributor snapshots

## Project structure

```text
backend/   FastAPI services, matching engine, ML estimators, tests
frontend/  React dashboard for operations and experiments
```

## Quick start

### Option 1: Docker

```bash
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend docs: `http://localhost:8001/docs`

### Option 2: Local development

#### Backend

```bash
cd backend
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

#### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Key API endpoints

- `GET /health` — service health and cache status
- `POST /auth/register` — create a dashboard account
- `POST /auth/login` — sign in and receive a bearer token
- `GET /reports` / `POST /reports` — list and save dashboard snapshots
- `GET /metrics/summary` — dashboard summary metrics
- `GET /contributors` — sample contributor profiles
- `POST /match/request` — top task recommendations for a contributor
- `POST /difficulty/estimate` — ML-backed difficulty score
- `POST /simulate/growth` — retention-aware growth forecast
- `GET /ab/summary` — synthetic experiment lift summary

## Synthetic data generation

Generate 1M+ labeling records:

```bash
cd backend
python scripts/generate_synthetic_data.py --records 1000000 --output synthetic_records.csv
```

## Optional sentence-transformer embeddings

The default app uses a fast `TF-IDF + scikit-learn` path for lightweight local and Docker startup.
If you want semantic embeddings locally, install the extra package and set the flag:

```bash
cd backend
pip install sentence-transformers
set ENABLE_SENTENCE_TRANSFORMER=true
```

## Performance notes

- Matching is computed from pre-indexed NumPy matrices and cached in Redis.
- Default setup seeds **100,000 contributors** and **20,000 tasks** for fast local demos.
- The API exposes request latency so ranking changes can be validated quickly.
