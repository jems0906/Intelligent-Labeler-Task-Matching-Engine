from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .core.config import get_settings
from .services.ab_testing import ExperimentManager
from .services.auth_reports import AuthReportService
from .services.difficulty import DifficultyEstimator
from .services.engine import MatchEngine
from .services.simulation import GrowthSimulator
from .services.synthetic_data import SyntheticDataFactory


class MatchRequest(BaseModel):
    contributor_id: str
    top_k: int = Field(default=10, ge=1, le=25)
    strategy: str | None = Field(default=None, description="balanced, retention, throughput")


class DifficultyRequest(BaseModel):
    text: str
    image_nuance: float = Field(default=0.5, ge=0, le=1)
    instruction_steps: int = Field(default=3, ge=1, le=12)


class GrowthRequest(BaseModel):
    contributor_id: str
    top_k: int = Field(default=8, ge=1, le=20)
    preview_count: int = Field(default=5, ge=1, le=10)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=8, max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=8, max_length=120)


class SaveReportRequest(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=400)
    report_type: str = Field(default="matching_snapshot", max_length=60)
    payload: dict[str, Any] = Field(default_factory=dict)


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")

    token = authorization.split(" ", 1)[1]
    try:
        return app.state.auth.current_user(token)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    factory = SyntheticDataFactory(seed=settings.seed)
    contributors = factory.create_contributors(settings.contributor_count)
    tasks = factory.create_tasks(settings.task_count)

    app.state.experiments = ExperimentManager()
    app.state.auth = AuthReportService(storage_path=settings.storage_path, secret_key=settings.auth_secret)
    app.state.engine = MatchEngine(contributors=contributors, tasks=tasks, redis_url=settings.redis_url)
    app.state.estimator = DifficultyEstimator(enable_sentence_transformer=settings.enable_sentence_transformer)
    app.state.estimator.fit(tasks[:1500])
    app.state.simulator = GrowthSimulator()
    yield


app = FastAPI(
    title="Intelligent Labeler-Task Matching Engine",
    description="Scale Contributor Optimization Platform",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root() -> dict[str, str]:
    return {"message": "Contributor optimization engine is online"}


@app.get("/health")
def health() -> dict[str, object]:
    return app.state.engine.health()


@app.post("/auth/register")
def register(payload: RegisterRequest) -> dict[str, object]:
    try:
        return app.state.auth.register(payload.name, payload.email, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.post("/auth/login")
def login(payload: LoginRequest) -> dict[str, object]:
    try:
        return app.state.auth.login(payload.email, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@app.get("/auth/me")
def auth_me(authorization: str | None = Header(default=None)) -> dict[str, object]:
    return {"user": get_current_user(authorization)}


@app.get("/reports")
def list_reports_for_user(authorization: str | None = Header(default=None)) -> dict[str, object]:
    user = get_current_user(authorization)
    items = app.state.auth.list_reports(user["user_id"])
    return {"items": items, "total": len(items)}


@app.post("/reports")
def save_report(payload: SaveReportRequest, authorization: str | None = Header(default=None)) -> dict[str, object]:
    user = get_current_user(authorization)
    report = app.state.auth.save_report(
        user_id=user["user_id"],
        name=payload.name,
        description=payload.description,
        report_type=payload.report_type,
        payload=payload.payload,
    )
    return {"message": "Report saved", "report": report}


@app.delete("/reports/{report_id}")
def delete_report(report_id: str, authorization: str | None = Header(default=None)) -> dict[str, object]:
    user = get_current_user(authorization)
    app.state.auth.delete_report(user["user_id"], report_id)
    return {"message": "Report deleted", "report_id": report_id}


@app.get("/metrics/summary")
def metrics_summary() -> dict[str, object]:
    return app.state.engine.summary()


@app.get("/contributors")
def list_contributors(limit: int = Query(default=25, ge=1, le=100)) -> dict[str, object]:
    items = [item.to_dict() for item in app.state.engine.contributors[:limit]]
    return {"items": items, "total": len(app.state.engine.contributors)}


@app.get("/tasks")
def list_tasks(limit: int = Query(default=25, ge=1, le=100)) -> dict[str, object]:
    items = [item.to_dict() for item in app.state.engine.tasks[:limit]]
    return {"items": items, "total": len(app.state.engine.tasks)}


@app.post("/match/request")
def request_match(payload: MatchRequest) -> dict[str, object]:
    try:
        arm = app.state.experiments.assign_arm(payload.contributor_id)
        strategy = payload.strategy or app.state.experiments.strategy_for_arm(arm)
        result = app.state.engine.recommend_tasks(payload.contributor_id, payload.top_k, strategy)
        result["experiment_arm"] = arm
        return result
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/difficulty/estimate")
def estimate_difficulty(payload: DifficultyRequest) -> dict[str, object]:
    result = app.state.estimator.estimate(
        text=payload.text,
        image_nuance=payload.image_nuance,
        instruction_steps=payload.instruction_steps,
    )
    result["text_preview"] = payload.text[:120]
    return result


@app.post("/simulate/growth")
def simulate_growth(payload: GrowthRequest) -> dict[str, object]:
    try:
        contributor = app.state.engine.get_contributor(payload.contributor_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    recommendations = app.state.engine.recommend_tasks(payload.contributor_id, top_k=payload.top_k, strategy="retention")
    task_ids = [item["task_id"] for item in recommendations["matches"]]
    tasks = [app.state.engine.task_lookup[task_id] for task_id in task_ids]
    result = app.state.simulator.simulate(contributor, tasks)
    result["suggested_tasks"] = recommendations["matches"][: payload.preview_count]
    return result


@app.get("/ab/summary")
def ab_summary() -> dict[str, object]:
    return app.state.experiments.summary()
