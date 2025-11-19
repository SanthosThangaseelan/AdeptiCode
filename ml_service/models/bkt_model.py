# models/bkt_model.py
import numpy as np
from typing import Dict, Tuple, List, Any
from datetime import datetime
import logging
from utils.database import DatabaseManager

logger = logging.getLogger(__name__)


class BKTModel:
    """
    Bayesian Knowledge Tracing model for student mastery estimation.
    Implements hybrid BKT with response time and hint modifiers.
    """

    def __init__(self):
        try:
            self.db = DatabaseManager()
        except Exception as e:
            logger.warning(f"Database connection failed: {e}")
            self.db = None

        # BKT parameters (can be loaded from config or learned from data)
        self.params = {
            "p_L0": 0.2,  # Initial mastery probability
            "p_T": 0.15,  # Learning/transition probability
            "p_G": 0.1,  # Guess probability
            "p_S": 0.1,  # Slip probability
        }

        # Response time modifiers
        self.time_params = {
            "fast_threshold": 5000,  # ms - very fast response
            "slow_threshold": 30000,  # ms - very slow response
            "fast_bonus": 0.1,  # bonus for fast correct answers
            "slow_penalty": 0.05,  # penalty for slow responses
        }

        # Hint modifiers
        self.hint_penalty = 0.15  # reduction in learning when hint is used

        logger.info("BKT Model initialized with default parameters")

    def update_mastery(
        self,
        user_id: int,
        concept_id: int,
        correct: bool,
        response_time_ms: int = 0,
        hint_used: bool = False,
        attempt_no: int = 1,
    ) -> Tuple[float, float]:
        """
        Update mastery probability using BKT with modifications for response time and hints.

        Returns:
            Tuple of (mastery_probability, uncertainty)
        """
        try:
            # Normalize inputs
            try:
                correct = bool(int(correct)) if not isinstance(correct, bool) else correct
            except Exception:
                correct = bool(correct)

            attempt_no = int(attempt_no) if attempt_no is not None else 1
            if attempt_no < 1:
                attempt_no = 1

            # Get current mastery estimate
            current_mastery = self._get_current_mastery(user_id, concept_id)

            # Apply BKT update
            new_mastery = self._bkt_update(current_mastery, correct)

            # Apply response time modifier
            new_mastery = self._apply_time_modifier(new_mastery, correct, int(response_time_ms or 0))

            # Apply hint penalty
            if hint_used:
                new_mastery = self._apply_hint_penalty(new_mastery)

            # Bound mastery before uncertainty calc
            new_mastery = float(np.clip(new_mastery, 0.0, 1.0))

            # Calculate uncertainty (decreases with more attempts)
            uncertainty = self._calculate_uncertainty(attempt_no, new_mastery)

            # Ensure bounds
            new_mastery = float(np.clip(new_mastery, 0.01, 0.99))
            uncertainty = float(np.clip(uncertainty, 0.01, 0.5))

            # Store updated prediction (store clipped values)
            if self.db:
                try:
                    self._store_prediction(user_id, concept_id, new_mastery, uncertainty)
                except Exception as e:
                    logger.error(f"Error while storing prediction to DB: {e}")

            logger.info(
                f"Updated mastery for user {user_id}, concept {concept_id}: mastery={new_mastery:.4f}, uncertainty={uncertainty:.4f}"
            )
            return new_mastery, uncertainty

        except Exception as e:
            logger.error(f"Error updating mastery: {e}", exc_info=True)
            # Return default values if error occurs
            return 0.5, 0.3

    def _get_current_mastery(self, user_id: int, concept_id: int) -> float:
        """Get current mastery probability for user-concept pair"""
        if not self.db:
            return self.params["p_L0"]

        try:
            query = """
            SELECT mastery_prob FROM predictions 
            WHERE user_id = %s AND concept_id = %s
            ORDER BY created_at DESC
            LIMIT 1
            """
            result = self.db.fetch_one(query, (user_id, concept_id))

            if result and "mastery_prob" in result:
                return float(result["mastery_prob"])
            else:
                return self.params["p_L0"]

        except Exception as e:
            logger.error(f"Error getting current mastery: {e}")
            return self.params["p_L0"]

    def _bkt_update(self, prior_mastery: float, correct: bool) -> float:
        """Apply standard BKT update equations"""
        p_L = float(prior_mastery)
        p_T = float(self.params["p_T"])
        p_G = float(self.params["p_G"])
        p_S = float(self.params["p_S"])

        # avoid boundary values that break math
        p_L = np.clip(p_L, 1e-6, 1 - 1e-6)

        if correct:
            # P(L_t|obs_t = 1) = P(L_t)(1-P(S)) / [P(L_t)(1-P(S)) + (1-P(L_t))P(G)]
            numerator = p_L * (1.0 - p_S)
            denominator = p_L * (1.0 - p_S) + (1.0 - p_L) * p_G
            p_L_given_obs = numerator / (denominator + 1e-12)
        else:
            # P(L_t|obs_t = 0) = P(L_t)P(S) / [P(L_t)P(S) + (1-P(L_t))(1-P(G))]
            numerator = p_L * p_S
            denominator = p_L * p_S + (1.0 - p_L) * (1.0 - p_G)
            p_L_given_obs = numerator / (denominator + 1e-12)

        # Update for next time step
        new_mastery = p_L_given_obs + (1.0 - p_L_given_obs) * p_T
        return float(new_mastery)

    def _apply_time_modifier(self, mastery: float, correct: bool, response_time_ms: int) -> float:
        """Apply response time modifiers to mastery update"""
        try:
            if response_time_ms <= 0:
                return mastery

            modifier = 0.0
            if correct and response_time_ms < self.time_params["fast_threshold"]:
                modifier = self.time_params["fast_bonus"]
            elif response_time_ms > self.time_params["slow_threshold"]:
                modifier = -self.time_params["slow_penalty"]

            return mastery + modifier
        except Exception:
            return mastery

    def _apply_hint_penalty(self, mastery: float) -> float:
        """Apply penalty for using hints"""
        try:
            return mastery * (1.0 - float(self.hint_penalty))
        except Exception:
            return mastery

    def _calculate_uncertainty(self, attempt_no: int, mastery: float) -> float:
        """Calculate uncertainty based on number of attempts and current mastery"""
        try:
            # ensure attempt_no >= 1
            n = max(1, int(attempt_no))
            base_uncertainty = 0.3 / np.log(n + 2.0 + 1e-6)
            mastery_uncertainty = 2.0 * mastery * (1.0 - mastery)  # highest at mastery=0.5
            return float(base_uncertainty * (1.0 + mastery_uncertainty))
        except Exception:
            return 0.3

    def _store_prediction(self, user_id: int, concept_id: int, mastery_prob: float, uncertainty: float):
        """Store or update mastery prediction in database

        NOTE: This uses ON DUPLICATE KEY UPDATE: ensure the `predictions` table
        has a UNIQUE(user_id, concept_id) constraint to enable this behavior.
        """
        if not self.db:
            return

        try:
            query = """
            INSERT INTO predictions (user_id, concept_id, mastery_prob, uncertainty, created_at)
            VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP)
            ON DUPLICATE KEY UPDATE
              mastery_prob = VALUES(mastery_prob),
              uncertainty = VALUES(uncertainty),
              created_at = CURRENT_TIMESTAMP
            """
            params = (user_id, concept_id, mastery_prob, uncertainty)
            self.db.execute(query, params)
        except Exception as e:
            logger.error(f"Error storing prediction: {e}")

    def get_user_analytics(self, user_id: int) -> Dict[str, Any]:
        """Get comprehensive analytics for a user"""
        if not self.db:
            return {"error": "Database not available"}

        try:
            # This is a placeholder; add real analytics queries if desired
            return {
                "user_id": user_id,
                "status": "Analytics generated",
                "generated_at": datetime.now().isoformat(),
            }
        except Exception as e:
            logger.error(f"Error getting user analytics: {e}")
            return {"error": str(e)}
