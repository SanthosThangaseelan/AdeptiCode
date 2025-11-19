import logging
import json
from typing import Optional, Dict, Any
import google.generativeai as genai
from utils.config import Config

logger = logging.getLogger(__name__)

class GeminiModel:
    """Gemini API integration for adaptive learning — quizzes, tutoring, and practice generation."""
    
    def __init__(self):
        self.api_key = Config.GEMINI_API_KEY
        self.model = None
        self.is_available = False
        
        if self.api_key:
            try:
                genai.configure(api_key=self.api_key)
                # ✅ Use the latest stable model
                self.model = genai.GenerativeModel("gemini-1.5-flash-latest")
                self.is_available = True
                logger.info("✅ Gemini API initialized successfully with gemini-1.5-flash-latest")
            except Exception as e:
                logger.warning(f"⚠️ Failed to initialize Gemini API: {e}")
                self.is_available = False
        else:
            logger.warning("⚠️ GEMINI_API_KEY not found in environment variables")
            self.is_available = False

    # ------------------------------
    # QUIZ GENERATION
    # ------------------------------
    def generate_quiz(self, topic: str, difficulty: str = "Beginner", count: int = 10) -> Optional[Dict]:
        if not self.is_available:
            return None
        try:
            prompt = f"""
You are an expert programming instructor. Generate {count} high-quality multiple-choice questions about "{topic}" at {difficulty} level.
Output ONLY valid JSON.

Requirements:
- 4 options per question (A,B,C,D)
- Include correct answer index or letter
- Add detailed explanation for each question
JSON format:
{{
  "topic": "{topic}",
  "difficulty": "{difficulty}",
  "questions": [
    {{
      "question": "...",
      "options": ["A", "B", "C", "D"],
      "answer": 1,
      "explanation": "..."
    }}
  ]
}}
"""
            response = self.model.generate_content(prompt)
            output_text = getattr(response, "text", None)
            if not output_text and hasattr(response, "candidates"):
                output_text = response.candidates[0].content.parts[0].text

            if output_text:
                output_text = output_text.replace("```json", "").replace("```", "").strip()
                json_text = self._extract_json_from_response(output_text)
                if json_text:
                    quiz_data = json.loads(json_text)
                    if self._validate_quiz_structure(quiz_data):
                        logger.info(f"✅ Gemini quiz generated successfully for topic: {topic}")
                        return quiz_data
            logger.warning(f"⚠️ Invalid Gemini quiz response for {topic}")
            return None
        except Exception as e:
            logger.error(f"❌ Error generating quiz with Gemini API: {e}")
            return None

    # ------------------------------
    # EXPLANATION GENERATION
    # ------------------------------
    def generate_explanation(self, topic: str, instruction: str = None, difficulty: str = "Beginner") -> Optional[str]:
        if not self.is_available:
            return None
        try:
            instruction_text = f"\n\nFocus specifically on: {instruction}" if instruction else ""
            prompt = f"""
You are a senior programming tutor. Write a clear, structured Markdown explanation for "{topic}" at {difficulty} level.
Include sections for overview, code examples, common mistakes, and a short practice exercise.{instruction_text}

Output only Markdown text, no JSON.
"""
            response = self.model.generate_content(prompt)
            output_text = getattr(response, "text", None)
            if not output_text and hasattr(response, "candidates"):
                output_text = response.candidates[0].content.parts[0].text

            if output_text:
                explanation = output_text.strip()
                logger.info(f"✅ Explanation generated for topic: {topic}")
                return explanation
            return None
        except Exception as e:
            logger.error(f"❌ Error generating explanation for {topic}: {e}")
            return None

    # ------------------------------
    # PRACTICE TASK GENERATION
    # ------------------------------
    def generate_practice_tasks(self, topic: str, level: str = "Beginner", count: int = 3) -> Optional[Dict]:
        if not self.is_available:
            return None
        try:
            prompt = f"""
You are an expert programming instructor. Generate {count} practical programming challenges for "{topic}" at {level} level.
Output ONLY valid JSON.

Each task should include:
- Title
- Description
- Expected Output
- Hint
- Difficulty ("{level}")
Format:
{{
  "tasks": [
    {{
      "title": "...",
      "description": "...",
      "expected_output": "...",
      "hint": "...",
      "difficulty": "{level}"
    }}
  ]
}}
"""
            response = self.model.generate_content(prompt)
            output_text = getattr(response, "text", None)
            if not output_text and hasattr(response, "candidates"):
                output_text = response.candidates[0].content.parts[0].text

            if output_text:
                output_text = output_text.replace("```json", "").replace("```", "").strip()
                json_text = self._extract_json_from_response(output_text)
                if json_text:
                    task_data = json.loads(json_text)
                    if self._validate_task_structure(task_data):
                        logger.info(f"✅ Practice tasks generated for topic: {topic}")
                        return task_data
            logger.warning(f"⚠️ Invalid Gemini task response for {topic}")
            return None
        except Exception as e:
            logger.error(f"❌ Error generating tasks with Gemini API: {e}")
            return None

    # ------------------------------
    # HELPERS
    # ------------------------------
    def _extract_json_from_response(self, text: str) -> Optional[str]:
        """Extract JSON block from text"""
        try:
            start_idx = text.find('{')
            if start_idx == -1:
                return None
            brace_count = 0
            end_idx = start_idx
            for i in range(start_idx, len(text)):
                if text[i] == '{':
                    brace_count += 1
                elif text[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end_idx = i + 1
                        break
            return text[start_idx:end_idx] if brace_count == 0 else None
        except Exception as e:
            logger.error(f"Error extracting JSON: {e}")
            return None

    def _validate_quiz_structure(self, data: Dict) -> bool:
        """Ensure quiz JSON is well-formed"""
        try:
            if not isinstance(data, dict) or "questions" not in data:
                return False
            for q in data["questions"]:
                if not isinstance(q, dict):
                    return False
                for f in ["question", "options", "answer", "explanation"]:
                    if f not in q:
                        return False
                if isinstance(q["answer"], str):
                    map_a = {"A": 0, "B": 1, "C": 2, "D": 3}
                    q["answer"] = map_a.get(q["answer"].upper(), 0)
            return True
        except Exception:
            return False

    def _validate_task_structure(self, data: Dict) -> bool:
        """Ensure practice JSON is well-formed"""
        try:
            if not isinstance(data, dict) or "tasks" not in data:
                return False
            for t in data["tasks"]:
                for f in ["title", "description", "expected_output", "hint"]:
                    if f not in t:
                        return False
            return True
        except Exception:
            return False

    def get_status(self) -> Dict[str, Any]:
        """Return model status"""
        return {
            "available": self.is_available,
            "api_key_configured": bool(self.api_key),
            "model": "gemini-1.5-flash-latest" if self.is_available else None
        }
