import os
import json
import logging
import requests
from typing import Optional, Dict

logger = logging.getLogger(__name__)

class LocalLLMModel:
    def __init__(self, model_name="phi3local"):
        self.model_name = model_name
        self.url = "http://localhost:11434/api/generate"  # Ollama API

    def _ask(self, prompt: str) -> Optional[str]:
        """Send prompt to local LLM with streaming"""
        try:
            res = requests.post(
                self.url,
                json={"model": self.model_name, "prompt": prompt, "stream": True},
                stream=True,
                timeout=180
            )

            reply = ""
            for chunk in res.iter_lines():
                if chunk:
                    try:
                        data = json.loads(chunk.decode("utf-8"))
                        part = data.get("response", "")
                        reply += part
                    except:
                        continue

            return reply.strip()

        except Exception as ex:
            logger.error(f"LLM request failed: {ex}")
            return None

    # ----------------------------------------------------------
    # ✅ QUIZ GENERATION
    # ----------------------------------------------------------
    def generate_quiz(self, topic: str, difficulty: str = "Beginner", count: int = 10) -> Dict:

        prompt = f"""
                You are an MCQ generator. DO NOT CHAT. Output only JSON.

                Generate {count} MCQs for topic "{topic}"
                Difficulty: {difficulty}

                Return ONLY JSON:

                {{
                "questions":[
                {{
                    "question":"...",
                    "options":["A","B","C","D"],
                    "answer":0,
                    "explanation":"..."
                }}
                ]
                }}
                """

        raw = self._ask(prompt)
        if not raw:
            return self._fallback_quiz(topic, difficulty, count)

        try:
            text = raw[raw.find("{"): raw.rfind("}") + 1]
            data = json.loads(text)
            if "questions" in data and isinstance(data["questions"], list):
                return data
        except Exception as e:
            logger.warning(f"⚠️ Quiz JSON parse failed: {e} | RAW={raw}")

        return self._fallback_quiz(topic, difficulty, count)

    # ----------------------------------------------------------
    # ✅ TASK GENERATION
    # ----------------------------------------------------------
    def generate_tasks(self, topic, level="Beginner", count=3):

        prompt = f"""
                You generate coding tasks. DO NOT CHAT. ONLY return JSON.

                Generate {count} tasks for "{topic}" at {level} level.

                Return ONLY JSON:

                {{
                "tasks":[
                {{
                    "title":"...",
                    "description":"...",
                    "hint":"...",
                    "difficulty":"{level}"
                }}
                ]
                }}
                """

        raw = self._ask(prompt)

        if raw:
            try:
                text = raw[raw.find("{") : raw.rfind("}") + 1]
                data = json.loads(text)
                if "tasks" in data:
                    return data
            except Exception:
                logger.error(f"⚠️ Task JSON parse failed. RAW: {raw}")

        # fallback
        return {
            "tasks": [
                {
                    "title": f"{topic} Practice",
                    "description": f"Solve a {level} exercise in {topic}",
                    "hint": "Think step-by-step",
                    "difficulty": level
                }
            ] * count
        }

    # ----------------------------------------------------------
    # ✅ EXPLANATION / TUTOR
    # ----------------------------------------------------------
    def generate_explanation(self, topic, instruction=None, difficulty="Beginner"):
        prompt = f"""
                Explain "{topic}" to a {difficulty} student.
                Style: simple, friendly teacher, step-by-step, use examples.
                Do not sound like an AI. Do not mention 'as AI'.
                Extra instruction: {instruction or "none"}
                """

        answer = self._ask(prompt)
        return answer or f"Basics of {topic}: Learn step-by-step and practice."

    # ----------------------------------------------------------
    # ✅ FALLBACK QUIZ
    # ----------------------------------------------------------
    def _fallback_quiz(self, topic, difficulty, count):
        logger.info("⚠️ Using fallback quiz for safety")
        return {
            "questions": [
                {
                    "question": f"What is important in {topic}?",
                    "options": ["Syntax", "Concepts", "Practice", "All of the above"],
                    "answer": 3,
                    "explanation": f"To master {topic}, you need all of these."
                }
            ] * count
        }

        # ----------------------------------------------------------
    # ✅ DOMAIN / CONCEPT EXPANSION (syllabus generation)
    # ----------------------------------------------------------
    def generate_syllabus(self, domain: str, max_concepts: int = 12) -> dict:
        """
        Return a structured syllabus for a domain:
        {
          "domain": "webdev",
          "syllabus": [
            {"name": "HTML Basics", "subtopics": ["Tags", "Forms"], "difficulty": "Beginner"},
            ...
          ]
        }
        """
        prompt = f"""
        You are a curriculum designer. Output ONLY JSON.
        Generate a clean ordered syllabus for domain: "{domain}".
        Produce up to {max_concepts} major concepts in progression order.
        For each concept include: name, 3-6 subtopics, and an estimated difficulty (Beginner/Intermediate/Advanced).

        Return JSON ONLY:
        {{
          "domain": "{domain}",
          "syllabus": [
            {{
              "name": "Example Concept",
              "subtopics": ["sub1","sub2","sub3"],
              "difficulty": "Beginner"
            }}
          ]
        }}
        """
        raw = self._ask(prompt)
        if not raw:
            return {"domain": domain, "syllabus": []}

        try:
            text = raw[raw.find("{") : raw.rfind("}") + 1]
            data = json.loads(text)
            if "syllabus" in data and isinstance(data["syllabus"], list):
                return data
        except Exception as e:
            logger.warning(f"⚠️ Syllabus JSON parse failed: {e} | RAW={raw}")

        # fallback simple syllabus minimal
        return {
            "domain": domain,
            "syllabus": [
                {"name": f"{domain} Basics", "subtopics": ["Overview", "Key concepts"], "difficulty": "Beginner"}
            ]
        }

    def expand_concept(self, concept_name: str, max_subtopics: int = 6) -> dict:
        """
        Expand a single concept into subtopics and learning objectives.
        Returns JSON:
        {"concept":"...", "subtopics":[...], "learning_objectives":[...], "difficulty":"Beginner"}
        """
        prompt = f"""
        Expand concept: "{concept_name}" into {max_subtopics} actionable subtopics and list 3 learning objectives.
        Return only JSON:
        {{
          "concept": "{concept_name}",
          "subtopics": ["..."],
          "learning_objectives": ["..."],
          "difficulty": "Intermediate"
        }}
        """
        raw = self._ask(prompt)
        if not raw:
            return {"concept": concept_name, "subtopics": [], "learning_objectives": [], "difficulty": "Beginner"}

        try:
            text = raw[raw.find("{") : raw.rfind("}") + 1]
            data = json.loads(text)
            return data
        except Exception as e:
            logger.warning(f"⚠️ Expand concept JSON parse failed: {e} | RAW={raw}")
            return {"concept": concept_name, "subtopics": [], "learning_objectives": [], "difficulty": "Beginner"}
