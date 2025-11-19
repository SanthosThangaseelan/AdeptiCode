from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

from models.domain_catalog import get_domain_track
from utils.resources import fetch_resources_bundle

try:
    from utils.database import DatabaseManager
except ImportError:  # pragma: no cover
    DatabaseManager = None  # type: ignore

if TYPE_CHECKING:  # pragma: no cover
    from models.local_llm import LocalLLMModel


def generate_fallback_quiz(topic: str, difficulty: str, count: int):
    return {
        "topic": topic,
        "difficulty": difficulty,
        "questions": [
            {
                "question": f"What is {topic}?",
                "options": ["Definition", "Use case", "Example", "All of the above"],
                "answer": 3,
                "explanation": f"{topic} fundamentals include definitions, use cases, and examples.",
            }
            for _ in range(count)
        ],
        "source": "fallback",
    }


def generate_fallback_tasks(topic: str, level: str, count: int):
    return {
        "tasks": [
            {
                "title": f"{topic} Practice",
                "description": f"Implement a {level.lower()} level exercise for {topic}.",
                "expected_output": "Varies",
                "hint": f"Break the requirement into 2-3 smaller subtasks for {topic}.",
                "difficulty": level,
            }
            for _ in range(count)
        ],
        "source": "fallback",
    }


def generate_fallback_explanation(topic: str):
    return f"# {topic}\n\n- Understand the idea\n- Practice a tiny snippet\n- Apply it to a mini-project\n\n*(Fallback lesson)*"


@dataclass
class PerformanceSnapshot:
    quiz_accuracy: float = 0.65
    coding_score: float = 0.6
    challenge_score: float = 0.55
    recent_failures: int = 0
    sample_size: int = 0


class ScheduleEngine:
    """
    Adaptive scheduling that blends BKT mastery, topic difficulty, time bands,
    and recent performance signals to build daily, weekly, and domain roadmaps.
    """

    def __init__(
        self,
        *,
        llm: Optional["LocalLLMModel"],
        db_manager: Optional[DatabaseManager],
    ):
        self.llm = llm
        self.db = db_manager

    # ------------------------------------------------------------------ #
    # Core helpers
    # ------------------------------------------------------------------ #
    def _decide_level(self, mastery: float) -> str:
        if mastery < 0.4:
            return "Beginner"
        if mastery < 0.7:
            return "Intermediate"
        return "Advanced"

    def _bucketize(self, concepts: List[str], mastery_map: Dict[str, float]) -> Dict[str, List[str]]:
        weak, mid, strong = [], [], []
        for concept in concepts:
            mastery = mastery_map.get(concept, 0.5)
            if mastery < 0.4:
                weak.append(concept)
            elif mastery < 0.7:
                mid.append(concept)
            else:
                strong.append(concept)
        return {"weak": weak, "mid": mid, "strong": strong}

    def _allocate_time(self, minutes: Optional[int], time_band_minutes: int) -> Dict[str, int]:
        total = minutes or time_band_minutes or 90
        ratios = {
            "lesson": 0.35,
            "quiz": 0.2,
            "coding": 0.2,
            "practice": 0.15,
            "reflection": 0.1,
        }
        allocation = {phase: max(5, int(total * ratio)) for phase, ratio in ratios.items()}
        # Adjust rounding differences
        delta = total - sum(allocation.values())
        if delta != 0:
            allocation["lesson"] += delta
        return allocation

    def _resolve_track(self, domain: str, programming_language: Optional[str]):
        domain_key, language_choice, track = get_domain_track(domain, programming_language)
        return domain_key, language_choice, track

    def _fetch_mastery_map(
        self,
        *,
        user_id: int,
        domain_key: str,
        programming_language: Optional[str],
        concept_pool: List[str],
    ) -> Dict[str, float]:
        if not self.db:
            return {concept: 0.35 for concept in concept_pool}

        lang_clause = (
            "AND (programming_language = %s OR programming_language IS NULL)"
            if programming_language
            else "AND programming_language IS NULL"
        )
        params: List[Any] = [user_id, domain_key]
        if programming_language:
            params.append(programming_language)

        rows = self.db.fetch_all(
            f"""
            SELECT concept, mastery_prob
            FROM user_mastery
            WHERE user_id = %s
              AND domain = %s
              {lang_clause}
            """,
            tuple(params),
        )
        mastery = {row["concept"]: float(row["mastery_prob"]) for row in rows}
        if not mastery:
            mastery = {concept: 0.35 for concept in concept_pool}
        return mastery

    def _fetch_recent_performance(self, user_id: int) -> PerformanceSnapshot:
        if not self.db:
            return PerformanceSnapshot()

        snapshot = PerformanceSnapshot()

        daily = self.db.fetch_one(
            """
            SELECT 
              AVG(quiz_correct / NULLIF(quiz_total, 0)) AS quiz_acc,
              AVG(coding_score) AS coding_score,
              COUNT(*) AS sample_count
            FROM user_daily_assessment
            WHERE user_id = %s
              AND plan_date >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
            """,
            (user_id,),
        )
        if daily and daily.get("quiz_acc") is not None:
            snapshot.quiz_accuracy = float(daily["quiz_acc"]) or snapshot.quiz_accuracy
            snapshot.coding_score = float(daily["coding_score"] or snapshot.coding_score)
            snapshot.sample_size = int(daily["sample_count"] or 0)

        weekly = self.db.fetch_one(
            """
            SELECT theory_score, coding_score
            FROM weekly_assessments
            WHERE user_id = %s
            ORDER BY week_start DESC
            LIMIT 1
            """,
            (user_id,),
        )
        if weekly:
            if weekly.get("theory_score") is not None:
                snapshot.quiz_accuracy = float(weekly["theory_score"]) / 100.0
            if weekly.get("coding_score") is not None:
                snapshot.coding_score = float(weekly["coding_score"]) / 100.0

        coding = self.db.fetch_one(
            """
            SELECT 
              AVG(score) AS avg_score,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures
            FROM user_coding_challenge_results
            WHERE user_id = %s
              AND last_attempt_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
            """,
            (user_id,),
        )
        if coding:
            snapshot.challenge_score = float(coding["avg_score"] or snapshot.challenge_score) / 100.0
            snapshot.recent_failures = int(coding["failures"] or 0)

        return snapshot

    def _fetch_recent_mistakes(
        self,
        *,
        user_id: int,
        domain_key: str,
        programming_language: Optional[str],
        limit: int = 120,
    ) -> Dict[str, Dict[str, Any]]:
        if not self.db:
            return {}
        lang_clause = (
            "AND (programming_language = %s OR programming_language IS NULL)"
            if programming_language
            else "AND programming_language IS NULL"
        )
        params: List[Any] = [user_id, domain_key]
        if programming_language:
            params.append(programming_language)
        params.append(limit)
        rows = self.db.fetch_all(
            f"""
            SELECT concept, posterior_prob, evidence_correct, created_at
            FROM user_mastery_history
            WHERE user_id = %s
              AND domain = %s
              {lang_clause}
            ORDER BY created_at DESC
            LIMIT %s
            """,
            tuple(params),
        )
        stats: Dict[str, Dict[str, Any]] = {}
        for row in rows:
            concept = row["concept"]
            concept_stats = stats.setdefault(
                concept,
                {"mistakes": 0, "recent_incorrect_at": None, "last_mastery": float(row.get("posterior_prob") or 0.5)},
            )
            if not row.get("evidence_correct"):
                concept_stats["mistakes"] += 1
                if concept_stats["recent_incorrect_at"] is None:
                    concept_stats["recent_incorrect_at"] = row.get("created_at")
        return stats

    def _score_concepts(
        self,
        concept_pool: List[str],
        mastery_map: Dict[str, float],
        difficulty_overrides: Dict[str, str],
        performance: PerformanceSnapshot,
    ) -> List[Tuple[str, float]]:
        scored: List[Tuple[str, float]] = []
        for idx, concept in enumerate(concept_pool):
            mastery = mastery_map.get(concept, 0.35)
            difficulty = difficulty_overrides.get(concept, self._decide_level(mastery))
            difficulty_bias = {"Beginner": 0.1, "Intermediate": 0.2, "Advanced": 0.3}[difficulty]
            recency_bias = 0.05 * idx
            stability_penalty = 0.1 if performance.quiz_accuracy < 0.6 else 0.0
            score = (1 - mastery) * 0.7 + difficulty_bias + recency_bias + stability_penalty
            scored.append((concept, score))
        scored.sort(key=lambda pair: pair[1], reverse=True)
        return scored

    # ------------------------------------------------------------------ #
    # Content builders
    # ------------------------------------------------------------------ #
    def _build_lesson(self, topic: str, concepts: List[str], level: str) -> str:
        instruction = (
            f"Create a markdown lesson (~220 words) for {level} learners. "
            f"Concepts: {', '.join(concepts) if concepts else topic}. "
            "Include overview, bullet key ideas, and a bite-sized example."
        )
        if self.llm:
            try:
                content = self.llm.generate_explanation(topic=topic, instruction=instruction, difficulty=level)
                if content:
                    return content
            except Exception:
                pass
        return generate_fallback_explanation(topic)

    def _build_quiz(self, topic: str, level: str, count: int = 20) -> Dict[str, Any]:
        if self.llm:
            try:
                quiz = self.llm.generate_quiz(topic=topic, difficulty=level, count=count)
                if quiz and quiz.get("questions"):
                    return quiz
            except Exception:
                pass
        return generate_fallback_quiz(topic, level, count)

    def _build_tasks(self, topic: str, level: str, count: int = 2) -> List[Dict[str, Any]]:
        if self.llm:
            try:
                tasks = self.llm.generate_tasks(topic=topic, level=level, count=count)
                if tasks and tasks.get("tasks"):
                    return tasks["tasks"]
            except Exception:
                pass
        return generate_fallback_tasks(topic, level, count)["tasks"]

    def _tutor_intro(self, topic: str, level: str) -> str:
        return (
            f"You're focusing on **{topic}** ({level}). "
            "Ask me to clarify a tricky step, debug a snippet, or plan next practice."
        )

    # ------------------------------------------------------------------ #
    # Public builders
    # ------------------------------------------------------------------ #
    def generate_daily_plan(
        self,
        *,
        user_id: int,
        domain: str,
        programming_language: Optional[str],
        time_availability_minutes: Optional[int],
        max_concepts: int = 3,
    ) -> Dict[str, Any]:
        domain_key, language_choice, track = self._resolve_track(domain, programming_language)
        concept_pool: List[str] = track.get("concepts", [])
        difficulty_overrides: Dict[str, str] = track.get("difficulty_overrides", {})
        time_band = track.get("time_bands", {"standard": 90}).get("standard", 90)

        mastery_map = self._fetch_mastery_map(
            user_id=user_id,
            domain_key=domain_key,
            programming_language=language_choice,
            concept_pool=concept_pool,
        )
        performance = self._fetch_recent_performance(user_id)
        scored = self._score_concepts(concept_pool, mastery_map, difficulty_overrides, performance)
        focus_concepts = [concept for concept, _ in scored[:max_concepts]] or concept_pool[:max_concepts]

        mastery_values = [mastery_map.get(c, 0.5) for c in focus_concepts]
        avg_mastery = sum(mastery_values) / (len(mastery_values) or 1)
        level = (
            difficulty_overrides.get(focus_concepts[0])
            if focus_concepts and focus_concepts[0] in difficulty_overrides
            else self._decide_level(avg_mastery)
        )

        topic_title = " / ".join(focus_concepts) if focus_concepts else track.get("domain_label", domain_key.title())
        lesson_md = self._build_lesson(topic_title, focus_concepts, level)
        quiz = self._build_quiz(topic_title, level, count=20)
        tasks = self._build_tasks(topic_title, level, count=2)
        resources = fetch_resources_bundle(f"{topic_title} {level}", max_videos=3, max_articles=4)
        buckets = self._bucketize(focus_concepts, mastery_map)
        time_allocation = self._allocate_time(time_availability_minutes, time_band)

        plan = {
            "day": date.today().isoformat(),
            "domain": domain_key,
            "programming_language": language_choice,
            "topic": topic_title,
            "concepts": focus_concepts,
            "difficulty": level,
            "lesson_markdown": lesson_md,
            "tutor_intro": self._tutor_intro(topic_title, level),
            "resources": resources,
            "activities": [
                {"type": "lesson", "title": f"Guided lesson: {topic_title}", "allocation_minutes": time_allocation["lesson"]},
                {"type": "quiz", "title": "Daily mastery check", "count": len(quiz.get("questions", [])), "payload": quiz, "allocation_minutes": time_allocation["quiz"]},
                {"type": "coding", "title": "Hands-on practice", "count": len(tasks), "payload": tasks, "allocation_minutes": time_allocation["coding"]},
                {"type": "practice", "title": "Spaced repetition review", "allocation_minutes": time_allocation["practice"], "payload": {"focus": buckets["weak"][:1]}},
                {"type": "reflection", "title": "Learning journal", "allocation_minutes": time_allocation["reflection"], "questions": [
                    "What felt easy vs. hard?",
                    "Which concept needs more practice?",
                    "How confident are you (1-5)?",
                ]},
            ],
            "meta": {
                "avg_mastery": avg_mastery,
                "concept_buckets": buckets,
                "mastery_snapshot": {c: mastery_map.get(c, 0.5) for c in focus_concepts},
                "performance": performance.__dict__,
                "time_allocation": time_allocation,
                "engine": "adaptive_schedule_v2",
            },
        }
        return plan

    def build_weekly_plan(
        self,
        *,
        user_id: int,
        domain: str,
        programming_language: Optional[str],
        days: int = 7,
        time_availability_minutes: Optional[int] = None,
    ) -> Dict[str, Any]:
        domain_key, language_choice, track = self._resolve_track(domain, programming_language)
        concept_pool = track.get("concepts", [])
        difficulty_overrides = track.get("difficulty_overrides", {})
        time_band = track.get("time_bands", {"standard": 90})
        mastery_map = self._fetch_mastery_map(
            user_id=user_id,
            domain_key=domain_key,
            programming_language=language_choice,
            concept_pool=concept_pool,
        )
        performance = self._fetch_recent_performance(user_id)
        scored = self._score_concepts(concept_pool, mastery_map, difficulty_overrides, performance)
        ordered_concepts = [concept for concept, _ in scored]

        time_alloc = self._allocate_time(time_availability_minutes, time_band.get("standard", 90))
        week_start = date.today()
        weekly_plan: List[Dict[str, Any]] = []
        for day_index in range(days):
            concept = ordered_concepts[day_index % len(ordered_concepts)] if ordered_concepts else concept_pool[day_index % len(concept_pool)]
            mastery = mastery_map.get(concept, 0.4)
            level = difficulty_overrides.get(concept, self._decide_level(mastery))
            weekly_plan.append(
                {
                    "day": day_index + 1,
                    "concept": concept,
                    "mastery_level": mastery,
                    "difficulty": level,
                    "objective": f"Push {concept} to {min(1.0, mastery + 0.15):.2f}",
                    "time_allocation": time_alloc,
                    "focus": "revision" if mastery < 0.4 else "reinforce" if mastery < 0.7 else "extend",
                }
            )

        avg_mastery = sum(mastery_map.values()) / (len(mastery_map) or 1)
        response = {
            "success": True,
            "domain": domain_key,
            "programming_language": language_choice,
            "week_start": week_start.isoformat(),
            "weeklyPlan": weekly_plan,
            "meta": {
                "avg_mastery": avg_mastery,
                "performance": performance.__dict__,
                "time_band": time_band,
                "engine": "adaptive_schedule_v2",
            },
        }
        return response

    def build_domain_roadmap(
        self,
        *,
        user_id: int,
        domain: str,
        programming_language: Optional[str],
        weeks: int = 6,
    ) -> Dict[str, Any]:
        domain_key, language_choice, track = self._resolve_track(domain, programming_language)
        concept_pool = track.get("concepts", [])
        difficulty_overrides = track.get("difficulty_overrides", {})
        mastery_map = self._fetch_mastery_map(
            user_id=user_id,
            domain_key=domain_key,
            programming_language=language_choice,
            concept_pool=concept_pool,
        )
        performance = self._fetch_recent_performance(user_id)
        scored = self._score_concepts(concept_pool, mastery_map, difficulty_overrides, performance)
        ordered_concepts = [concept for concept, _ in scored]

        chunk_size = 3
        roadmap_weeks: List[Dict[str, Any]] = []
        for idx in range(weeks):
            start = idx * chunk_size
            chunk = ordered_concepts[start : start + chunk_size]
            if not chunk:
                break
            mastery_vals = [mastery_map.get(c, 0.4) for c in chunk]
            target_mastery = min(1.0, sum(mastery_vals) / len(mastery_vals) + 0.2) if mastery_vals else 0.75
            roadmap_weeks.append(
                {
                    "week": idx + 1,
                    "focus": chunk[0],
                    "concepts": chunk,
                    "target_mastery": round(target_mastery, 2),
                    "recommended_hours": len(chunk) * track.get("time_bands", {}).get("standard", 90) / 60,
                    "actions": [
                        "Review weak prerequisites",
                        "Complete adaptive quiz",
                        "Deploy mini-project",
                    ],
                    "status": "pending",
                }
            )

        return {
            "success": True,
            "domain": domain_key,
            "programming_language": language_choice,
            "generated_at": date.today().isoformat(),
            "roadmap": roadmap_weeks,
            "meta": {
                "performance": performance.__dict__,
                "mastery_snapshot": mastery_map,
                "engine": "adaptive_schedule_v2",
            },
        }

    def build_recommendations(
        self,
        *,
        user_id: int,
        domain: str,
        programming_language: Optional[str],
        limit: int = 5,
    ) -> List[Dict[str, Any]]:
        domain_key, language_choice, track = self._resolve_track(domain, programming_language)
        concept_pool = track.get("concepts", [])
        mastery_map = self._fetch_mastery_map(
            user_id=user_id,
            domain_key=domain_key,
            programming_language=language_choice,
            concept_pool=concept_pool,
        )
        performance = self._fetch_recent_performance(user_id)
        mistake_stats = self._fetch_recent_mistakes(
            user_id=user_id,
            domain_key=domain_key,
            programming_language=language_choice,
        )

        scores: List[Tuple[str, float]] = []
        for concept, mastery in mastery_map.items():
            mistakes = mistake_stats.get(concept, {}).get("mistakes", 0)
            mastery_component = (1 - mastery) * 0.6
            mistakes_component = min(mistakes / 5, 1.0) * 0.3
            performance_component = (1 - performance.quiz_accuracy) * 0.1
            score = mastery_component + mistakes_component + performance_component
            scores.append((concept, score))

        if not scores:
            scores = [(concept, 0.5) for concept in concept_pool[:limit]]

        scores.sort(key=lambda pair: pair[1], reverse=True)
        focus_concepts = [concept for concept, _ in scores[: limit or 5]]
        recommendations: List[Dict[str, Any]] = []

        for concept in focus_concepts:
            mastery = mastery_map.get(concept, 0.5)
            stats = mistake_stats.get(concept, {})
            level = track["difficulty_overrides"].get(concept, self._decide_level(mastery))
            lesson = self._build_lesson(concept, [concept], level)
            resources = fetch_resources_bundle(f"{concept} {level}", max_videos=3, max_articles=4)
            practice = self._build_tasks(concept, level, count=2)

            priority_score = next((score for name, score in scores if name == concept), 0.5)
            if priority_score >= 0.65:
                priority = "high"
            elif priority_score >= 0.45:
                priority = "medium"
            else:
                priority = "low"

            recent_incorrect = stats.get("recent_incorrect_at")
            if recent_incorrect and hasattr(recent_incorrect, "isoformat"):
                recent_incorrect = recent_incorrect.isoformat()

            recommendations.append({
                "concept": concept,
                "mastery": mastery,
                "priority": priority,
                "score": round(priority_score, 3),
                "reason": {
                    "low_mastery": mastery < 0.55,
                    "recent_mistakes": stats.get("mistakes", 0),
                    "recent_incorrect_at": recent_incorrect,
                    "performance_flags": performance.__dict__,
                },
                "notes": lesson,
                "videos": resources.get("videos", []),
                "articles": resources.get("articles", []),
                "practice": practice,
            })

        return recommendations


__all__ = [
    "ScheduleEngine",
    "generate_fallback_quiz",
    "generate_fallback_tasks",
    "generate_fallback_explanation",
]
