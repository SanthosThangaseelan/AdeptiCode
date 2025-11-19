# ml_service/app.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any, Tuple
from datetime import datetime, date
from contextlib import asynccontextmanager
import logging
import requests
import json
import os

# --- Internal models (yours) ---
from models.bkt_model import BKTModel
from models.embeddings_model import EmbeddingsModel
from models.local_llm import LocalLLMModel
from models.domain_catalog import get_domain_track, list_domains, normalize_domain_key
from models.schedule_engine import (
    ScheduleEngine,
    generate_fallback_quiz,
    generate_fallback_tasks,
    generate_fallback_explanation,
)
from utils.database import DatabaseManager

# -------------------------------------------------
# Logging
# -------------------------------------------------
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# -------------------------------------------------
# Globals
# -------------------------------------------------
bkt_model: Optional[BKTModel] = None
embeddings_model: Optional[EmbeddingsModel] = None
llm_model: Optional[LocalLLMModel] = None
db_manager: Optional[DatabaseManager] = None

# -------------------------------------------------
# External resource fetchers (no paid keys)
# -------------------------------------------------
PIPED = "https://pipedapi.kavin.rocks/search"     # YouTube frontend (scrape-friendly)
DEVTO = "https://dev.to/api/articles"             # Articles (free)
DDG_INSTANT = "https://api.duckduckgo.com/"       # MDN + W3Schools via DDG Instant Answer

# ---------- BKT config (tweak as needed) ----------
DEFAULT_BKT = {
    "p_init": 0.30,   # prior knowledge
    "p_learn": 0.15,  # learning transition per opportunity
    "slip": 0.10,     # knows but answers wrong
    "guess": 0.20     # doesn't know but answers right
}


def fetch_youtube_videos(topic: str, max_items: int = 3) -> List[Dict]:
    try:
        clean_topic = topic.replace("/", " ").replace(",", " ").split()[0]  # first keyword only

        r = requests.get(
            PIPED,
            params={"q": clean_topic, "filter": "videos"},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=12
        )
        r.raise_for_status()

        data = r.json()
        results = data.get("data", data)  # supports both formats

        out = []
        for v in results[:max_items]:
            if v.get("type") != "video":
                continue

            url = v.get("url")
            yt = "https://www.youtube.com" + url if url and url.startswith("/watch?v=") else url

            out.append({
                "title": v.get("title"),
                "url": yt,
                "channel": v.get("uploaderName"),
                "duration": v.get("duration")
            })

        return out

    except Exception as e:
        logger.warning(f"video fetch failed: {e}")
        return []

def fetch_devto_articles(topic: str, max_items: int = 3) -> List[Dict]:
    """Fetch articles from dev.to by tag."""
    try:
        tag = topic.lower().split()[0]
        r = requests.get(DEVTO, params={"per_page": max_items, "tag": tag}, timeout=12)
        r.raise_for_status()
        data = r.json()
        return [{
            "title": a.get("title"),
            "url": a.get("url"),
            "source": "dev.to"
        } for a in data[:max_items] if a.get("url")]
    except Exception as e:
        logger.warning(f"dev.to fetch failed: {e}")
        return []

def fetch_ddg_results(query: str, max_items: int = 3) -> List[Dict]:
    """DuckDuckGo Instant Answer for MDN or W3Schools."""
    try:
        r = requests.get(
            DDG_INSTANT,
            params={"q": query, "format": "json", "no_redirect": 1, "no_html": 1},
            timeout=10
        )
        r.raise_for_status()
        data = r.json()
        out = []
        for item in data.get("RelatedTopics", [])[: max_items + 3]:
            if isinstance(item, dict) and "FirstURL" in item and "Text" in item:
                out.append({"title": item["Text"], "url": item["FirstURL"]})
            if len(out) >= max_items:
                break
        return out[:max_items]
    except Exception as e:
        logger.warning(f"DDG fetch failed: {e}")
        return []

def fetch_mdn(topic: str, max_items: int = 2) -> List[Dict]:
    hits = fetch_ddg_results(f'{topic} site:developer.mozilla.org', max_items)
    for h in hits:
        h["source"] = "MDN"
    return hits

def fetch_w3schools(topic: str, max_items: int = 2) -> List[Dict]:
    hits = fetch_ddg_results(f'{topic} site:w3schools.com', max_items)
    for h in hits:
        h["source"] = "W3Schools"
    return hits

def fetch_resources_bundle(topic: str, max_videos=3, max_articles=3) -> Dict:
    """Bundle for the day: YouTube (Piped), Dev.to, MDN, W3Schools."""
    vids = fetch_youtube_videos(topic, max_videos)
    dev = fetch_devto_articles(topic, max_articles)
    mdn = fetch_mdn(topic, 2)
    w3  = fetch_w3schools(topic, 2)

    # De-dup by URL
    seen = set()
    def dedup(items):
        out = []
        for it in items:
            u = it.get("url")
            if not u or u in seen:
                continue
            seen.add(u)
            out.append(it)
        return out

    return {
        "videos": dedup(vids),
        "articles": dedup(dev + mdn + w3)
    }

def bkt_update_once(prior: float, correct: bool, *, p_learn: float, slip: float, guess: float) -> float:
    """
    One BKT update step:
    1) compute P(Know|Obs)
    2) apply learning transition
    """
    if correct:
        numer = prior * (1 - slip)
        denom = numer + (1 - prior) * guess
    else:
        numer = prior * slip
        denom = numer + (1 - prior) * (1 - guess)

    posterior_given_obs = (numer / denom) if denom > 0 else prior
    # Learning transition
    posterior = posterior_given_obs + (1 - posterior_given_obs) * p_learn
    # clamp
    return max(0.0, min(1.0, posterior))

# -------------------------------------------------
# FastAPI App + lifespan
# -------------------------------------------------
schedule_engine: Optional[ScheduleEngine] = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global bkt_model, embeddings_model, llm_model, db_manager, schedule_engine
    try:
        logger.info("🚀 Starting ML service...")
        db_manager = DatabaseManager()
        bkt_model = BKTModel()
        embeddings_model = EmbeddingsModel()

        try:
            # Use your Ollama local model (you created 'phi3local')
            llm_model = LocalLLMModel(model_name=os.getenv("OLLAMA_MODEL", "phi3local"))
            logger.info("✅ Local LLM (Ollama) initialized")
        except Exception as e:
            logger.error(f"❌ Local LLM init failed: {e}")
            llm_model = None

        schedule_engine = ScheduleEngine(llm=llm_model, db_manager=db_manager)
        logger.info("✅ Schedule engine ready")
        logger.info("✅ ML service ready")
    except Exception as e:
        logger.error(f"❌ ML Init failed: {e}")
    yield
    logger.info("🛑 Shutting down ML service...")

app = FastAPI(
    title="Adaptive Learning ML Service",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:8080",
        "http://localhost:8000"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------------------------------------------------
# Pydantic payloads
# -------------------------------------------------
class MasteryPredictionRequest(BaseModel):
    user_id: int
    concept_id: int
    correct: bool
    response_time_ms: int = 0
    hint_used: bool = False
    attempt_no: int = 1

class MasteryPredictionResponse(BaseModel):
    concept_id: int
    mastery_prob: float
    uncertainty: float
    recommendation: Optional[str] = None

class QuizGenerationRequest(BaseModel):
    topic: str
    difficulty: str = "Beginner"
    count: int = 10

class TaskGenerationRequest(BaseModel):
    topic: str
    level: str = "Beginner"
    count: int = 3

class TutorRequest(BaseModel):
    topic: str
    instruction: Optional[str] = None
    difficulty: str = "Beginner"

class ScheduleRequest(BaseModel):
    user_id: int
    # track_id and current_day are optional; engine auto-picks by predictions.
    track_id: Optional[int] = None
    current_day: Optional[int] = None
    domain: str = "web_development"
    programming_language: Optional[str] = None
    time_availability_minutes: Optional[int] = None
    
class BKTEvent(BaseModel):
    concept: str
    correct: bool
    response_time_ms: int = 0
    hint_used: bool = False
    attempt_no: int = 1
    # Optional: override per-event parameters
    params: Optional[Dict[str, float]] = None
    domain: Optional[str] = None
    programming_language: Optional[str] = None

class BKTUpdateRequest(BaseModel):
    user_id: int
    events: List[BKTEvent]
    domain: Optional[str] = None
    programming_language: Optional[str] = None

class BKTUpdateResult(BaseModel):
    concept: str
    prior_prob: float
    posterior_prob: float
    params: Dict[str, float]
    
class MasteryMapRequest(BaseModel):
    user_id: int
    concepts: Optional[List[str]] = None  # if None => all for domain in DB (if you store domain alongside)
    
class WeeklyScheduleRequest(BaseModel):
    user_id: int
    domain: str = "web_development"
    programming_language: Optional[str] = None
    time_availability_minutes: Optional[int] = None

class RecommendationRequest(BaseModel):
    user_id: int
    domain: str = "web_development"
    programming_language: Optional[str] = None
    limit: Optional[int] = 5

class DomainRoadmapRequest(BaseModel):
    user_id: int
    domain: str = "web_development"
    programming_language: Optional[str] = None
    weeks: int = 6



# -------------------------------------------------
# Health
# -------------------------------------------------
@app.get("/")
async def root():
    return {
        "status": "running",
        "timestamp": datetime.now().isoformat(),
        "models": {
            "bkt": bkt_model is not None,
            "embeddings": embeddings_model is not None,
            "llm": llm_model is not None
        }
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy", "ts": datetime.now().isoformat()}


@app.get("/v1/catalog/domains")
async def domain_catalog():
    return {"success": True, "domains": list_domains()}

# -------------------------------------------------
# BKT
# -------------------------------------------------
@app.post("/v1/predict/mastery", response_model=MasteryPredictionResponse)
async def predict_mastery(req: MasteryPredictionRequest):
    try:
        mastery, uncertainty = bkt_model.update_mastery(
            req.user_id, req.concept_id, req.correct,
            req.response_time_ms, req.hint_used, req.attempt_no
        )
        if mastery < 0.3:
            rec = "Revise basics"
        elif mastery < 0.6:
            rec = "Practice more"
        elif mastery < 0.8:
            rec = "Try advanced tasks"
        else:
            rec = "Excellent!"
        return {
            "concept_id": req.concept_id,
            "mastery_prob": mastery,
            "uncertainty": uncertainty,
            "recommendation": rec
        }
    except Exception as e:
        logger.error(f"BKT error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/bkt/update")
async def bkt_update(req: BKTUpdateRequest):
    """
    Updates BKT mastery for a batch of (concept, correct/incorrect) evidence,
    persists to `user_mastery`, logs into `user_mastery_history`, and returns
    per-concept posteriors.
    """
    if db_manager is None:
        raise HTTPException(status_code=503, detail="DB unavailable")

    results: List[BKTUpdateResult] = []

    for ev in req.events:
        params = {**DEFAULT_BKT, **(ev.params or {})}
        p_init  = params["p_init"]
        p_learn = params["p_learn"]
        slip    = params["slip"]
        guess   = params["guess"]

        event_domain = (ev.domain or req.domain or "web_development")
        event_language = ev.programming_language or req.programming_language

        # fetch current mastery (fallback to p_init)
        row = db_manager.fetch_one(
            """
            SELECT mastery_prob FROM user_mastery 
            WHERE user_id=%s 
              AND concept=%s
              AND domain=%s
              AND (
                    programming_language = %s OR 
                    (programming_language IS NULL AND %s IS NULL)
                  )
            """,
            (req.user_id, ev.concept, event_domain, event_language, event_language)
        )
        prior = float(row["mastery_prob"]) if row else float(p_init)

        posterior = bkt_update_once(prior, ev.correct, p_learn=p_learn, slip=slip, guess=guess)

        # upsert current snapshot
        db_manager.execute(
            """
            INSERT INTO user_mastery (user_id, concept, domain, programming_language, mastery_prob)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE mastery_prob=VALUES(mastery_prob), updated_at=CURRENT_TIMESTAMP
            """,
            (req.user_id, ev.concept, event_domain, event_language, posterior)
        )

        # history log
        db_manager.execute(
            """
            INSERT INTO user_mastery_history
            (user_id, concept, domain, programming_language, prior_prob, evidence_correct, response_time_ms, hint_used, attempt_no, posterior_prob, params_json)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                req.user_id,
                ev.concept,
                event_domain,
                event_language,
                prior,
                1 if ev.correct else 0,
                ev.response_time_ms,
                1 if ev.hint_used else 0,
                ev.attempt_no,
                posterior,
                json.dumps(params)
            )
        )

        results.append(BKTUpdateResult(
            concept=ev.concept,
            prior_prob=prior,
            posterior_prob=posterior,
            params=params
        ))

    return {"success": True, "updated": [r.dict() for r in results]}

@app.post("/v1/bkt/mastery_map")
async def get_mastery_map(req: MasteryMapRequest):
    if db_manager is None:
        raise HTTPException(status_code=503, detail="DB unavailable")

    if req.concepts and len(req.concepts) > 0:
        q_marks = ",".join(["%s"] * len(req.concepts))
        rows = db_manager.fetch_all(
            f"SELECT concept, mastery_prob FROM user_mastery WHERE user_id=%s AND concept IN ({q_marks})",
            (req.user_id, *req.concepts)
        )
    else:
        rows = db_manager.fetch_all(
            "SELECT concept, mastery_prob FROM user_mastery WHERE user_id=%s",
            (req.user_id,)
        )

    return {"success": True, "mastery": {r["concept"]: float(r["mastery_prob"]) for r in rows}}

# -------------------------------------------------
# Quiz / Tasks / Tutor (Local LLM only)
# -------------------------------------------------
@app.post("/v1/generate/quiz")
async def generate_quiz(req: QuizGenerationRequest):
    try:
        if llm_model:
            quiz = llm_model.generate_quiz(req.topic, req.difficulty, req.count)
            if not quiz or not quiz.get("questions"):
                quiz = generate_fallback_quiz(req.topic, req.difficulty, req.count)
            quiz["source"] = "local_llm"
            return quiz
        return generate_fallback_quiz(req.topic, req.difficulty, req.count)
    except Exception as e:
        logger.error(f"Quiz error: {e}")
        raise HTTPException(status_code=500, detail="Quiz generation failed")

@app.post("/v1/generate/tasks")
async def generate_tasks(req: TaskGenerationRequest):
    try:
        if llm_model:
            tasks = llm_model.generate_tasks(req.topic, req.level, req.count)
            if not tasks or not tasks.get("tasks"):
                tasks = generate_fallback_tasks(req.topic, req.level, req.count)
            tasks["source"] = "local_llm"
            return tasks
        return generate_fallback_tasks(req.topic, req.level, req.count)
    except Exception as e:
        logger.error(f"Tasks error: {e}")
        raise HTTPException(status_code=500, detail="Task generation failed")

@app.post("/v1/tutor/explain")
async def tutor_explain(req: TutorRequest):
    try:
        if llm_model:
            exp = llm_model.generate_explanation(req.topic, req.instruction, req.difficulty)
            return {"explanation": exp, "source": "local_llm"}
        return {"explanation": generate_fallback_explanation(req.topic), "source": "fallback"}
    except Exception as e:
        logger.error(f"Tutor error: {e}")
        raise HTTPException(status_code=500, detail="Tutor failed")

# -------------------------------------------------
# Schedule (auto concepts from DB)
# -------------------------------------------------

@app.post("/v1/generate/weekly_plan")
async def generate_weekly_plan(req: WeeklyScheduleRequest):
    try:
        if schedule_engine is None:
            raise HTTPException(status_code=503, detail="Schedule engine unavailable")
        weekly_plan = schedule_engine.build_weekly_plan(
            user_id=req.user_id,
            domain=req.domain,
            programming_language=req.programming_language,
            days=7,
            time_availability_minutes=req.time_availability_minutes
        )
        return weekly_plan

    except Exception as e:
        logger.exception("Weekly schedule failed")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/generate/schedule")
async def generate_schedule(req: ScheduleRequest):
    try:
        if schedule_engine is None:
            raise HTTPException(status_code=503, detail="Schedule engine unavailable")
        plan = schedule_engine.generate_daily_plan(
            user_id=req.user_id,
            domain=req.domain,
            programming_language=req.programming_language,
            time_availability_minutes=req.time_availability_minutes
        )
        return {"success": True, "plan": plan}
    except Exception as e:
        logger.exception("Schedule generation failed")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/recommend/resources")
async def recommend_resources(req: RecommendationRequest):
    try:
        if schedule_engine is None:
            raise HTTPException(status_code=503, detail="Schedule engine unavailable")
        recommendations = schedule_engine.build_recommendations(
            user_id=req.user_id,
            domain=req.domain,
            programming_language=req.programming_language,
            limit=req.limit or 5
        )
        return {"success": True, "recommendations": recommendations}
    except Exception as e:
        logger.exception("Recommendation generation failed")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/generate/domain_roadmap")
async def generate_domain_roadmap(req: DomainRoadmapRequest):
    try:
        if schedule_engine is None:
            raise HTTPException(status_code=503, detail="Schedule engine unavailable")
        roadmap = schedule_engine.build_domain_roadmap(
            user_id=req.user_id,
            domain=req.domain,
            programming_language=req.programming_language,
            weeks=req.weeks
        )
        return roadmap
    except Exception as e:
        logger.exception("Domain roadmap failed")
        raise HTTPException(status_code=500, detail=str(e))

# -------------------------------------------------
# Dev run
# -------------------------------------------------
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True, timeout_keep_alive=120)
