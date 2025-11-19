const express = require("express");
const axios = require("axios");
const { query, queryOne } = require("../utils/database");

const router = express.Router();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";

/**
 * POST /assessments/daily-complete
 * Body:
 * {
 *   "date": "2025-11-02",
 *   "domain": "webdev",
 *   "quiz": {
 *      "topic": "HTML Basics / Tags",
 *      "questions": 20,
 *      "correct": 14,
 *      "per_concept": [{"concept":"HTML Basics","correct":7,"total":10},{"concept":"HTML Tags","correct":7,"total":10}]
 *   },
 *   "coding": [
 *      {"concept":"HTML Basics","passed":true,"attempts":1,"time_ms":420000},
 *      {"concept":"HTML Tags","passed":false,"attempts":2,"time_ms":600000}
 *   ],
 *   "reflection": {
 *      "confused_topics": ["HTML Forms"],
 *      "confidence_1_5": 3,
 *      "notes": "Struggled with required attribute"
 *   }
 * }
 */
router.post("/daily-complete", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const {
      date,
      domain = "webdev",
      quiz = {},
      coding = [],
      reflection = {}
    } = req.body || {};

    // --- Normalize evidence into BKT events ---
    // Quiz per concept -> multiple events (one per question aggregate)
    const events = [];

    if (Array.isArray(quiz?.per_concept)) {
      for (const pc of quiz.per_concept) {
        const { concept, correct = 0, total = 0 } = pc;
        if (!concept || total <= 0) continue;

        const acc = correct / total;

        // Heuristic: convert aggregate into 1–3 events depending on volume
        const bins = total >= 15 ? 3 : total >= 8 ? 2 : 1;
        for (let i = 0; i < bins; i++) {
          events.push({
            concept,
            correct: acc >= 0.6,        // treat as correct if accuracy >= 60%
            response_time_ms: 0,
            hint_used: false,
            attempt_no: i + 1,
            params: undefined           // use default BKT params on server
          });
        }
      }
    }

    // Coding tasks -> strong signal
    if (Array.isArray(coding)) {
      for (const t of coding) {
        if (!t?.concept) continue;
        events.push({
          concept: t.concept,
          correct: !!t.passed,                    // pass = correct evidence
          response_time_ms: Number(t.time_ms || 0),
          hint_used: false,                       // extend later if you log hints
          attempt_no: Number(t.attempts || 1),
          params: { p_learn: 0.20, slip: 0.08, guess: 0.10 } // slightly stronger transition
        });
      }
    }

    // If nothing to update, just store reflection and exit
    if (events.length === 0) {
      await storeDailySummary(userId, date, domain, quiz, coding, reflection);
      return res.json({ success: true, updated: [], warning: "No BKT events derived; only reflection saved." });
    }

    // --- Send batch to ML service for BKT update ---
    const resp = await axios.post(`${ML_SERVICE_URL}/v1/bkt/update`, {
      user_id: userId,
      events
    }, { timeout: 15000 });

    const updated = resp.data?.updated || [];

    // --- Persist daily summary + the BKT response for auditability ---
    await storeDailySummary(userId, date, domain, quiz, coding, reflection, updated);

    return res.json({
      success: true,
      message: "Daily assessment processed",
      updated
    });

  } catch (err) {
    console.error("daily-complete error:", err?.response?.data || err.message);
    next(err);
  }
});

/**
 * Save a daily row; upsert by (user_id, date, domain)
 */
async function storeDailySummary(userId, dateStr, domain, quiz, coding, reflection, bktUpdated = []) {
  const dayISO = dateStr || new Date().toISOString().slice(0, 10);

  const quizTotal = Number(quiz?.questions || 0);
  const quizCorrect = Number(quiz?.correct || 0);
  const quizAccuracy = quizTotal > 0 ? +(quizCorrect / quizTotal).toFixed(3) : null;

  const codingTotal = Array.isArray(coding) ? coding.length : 0;
  const codingPassed = Array.isArray(coding) ? coding.filter(x => !!x.passed).length : 0;

  await query(
    `
    INSERT INTO user_daily_summary
      (user_id, day, domain, quiz_json, coding_json, reflection_json, bkt_updated_json,
       quiz_total, quiz_correct, quiz_accuracy, coding_total, coding_passed)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE
      quiz_json = VALUES(quiz_json),
      coding_json = VALUES(coding_json),
      reflection_json = VALUES(reflection_json),
      bkt_updated_json = VALUES(bkt_updated_json),
      quiz_total = VALUES(quiz_total),
      quiz_correct = VALUES(quiz_correct),
      quiz_accuracy = VALUES(quiz_accuracy),
      coding_total = VALUES(coding_total),
      coding_passed = VALUES(coding_passed),
      updated_at = CURRENT_TIMESTAMP
    `,
    [
      userId,
      dayISO,
      domain,
      JSON.stringify(quiz || {}),
      JSON.stringify(coding || []),
      JSON.stringify(reflection || {}),
      JSON.stringify(bktUpdated || []),
      quizTotal,
      quizCorrect,
      quizAccuracy,
      codingTotal,
      codingPassed
    ]
  );
}

module.exports = router;
