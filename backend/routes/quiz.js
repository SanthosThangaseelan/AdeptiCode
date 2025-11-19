// routes/quiz.js
const express = require('express');
const { query } = require('../utils/database');
const { body, validationResult } = require('express-validator');
const axios = require('axios');

const router = express.Router();

const LOCAL_LLM_URL = process.env.LOCAL_LLM_URL || "http://localhost:8000"; // Your local model server (Ollama / LM Studio)

// helper: avoid duplicate questions for same topic per user
async function getUsedQuestions(userId, topic) {
  return query(
    `SELECT question FROM quiz_history WHERE user_id = ? AND topic = ?`,
    [userId, topic]
  );
}

// helper: store used Qs
async function storeQuestions(userId, topic, questions) {
  for (const q of questions) {
    await query(
      `INSERT INTO quiz_history (user_id, topic, question) VALUES (?, ?, ?)`,
      [userId, topic, q.question]
    );
  }
}


/**
 * ✅ Standard Quiz Generator (Local LLM)
 * GET /quiz/generate?topic=JS&difficulty=Beginner&count=5
 */
// Generate quiz from ML service
router.get('/generate', async (req, res) => {
  try {
    const { topic, difficulty = "Beginner", count = 6 } = req.query;
    const userId = req.user?.userId;

    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    if (!topic) return res.status(400).json({ error: "Topic required" });

    // ✅ Ask ML Service for quiz
    const aiResponse = await axios.post(`${process.env.ML_SERVICE_URL || "http://localhost:8000"}/v1/generate/quiz`, {
      topic,
      difficulty,
      count: Number(count)
    });

    const quiz = aiResponse.data?.questions || aiResponse.data?.payload?.questions || [];

    if (!quiz.length) {
      return res.status(500).json({ error: "Empty quiz generated" });
    }

    // ✅ Store to DB as “asked questions”
    await storeQuestions(userId, topic, quiz);

    res.json({
      success: true,
      topic,
      difficulty,
      questions: quiz,
      source: aiResponse.data.source || "local_llm",
      generated_at: new Date()
    });

  } catch (err) {
    console.error("Quiz error:", err?.response?.data || err.message);
    res.status(500).json({ error: "Quiz generation failed" });
  }
});

// ===============================
// SUBMIT QUIZ & UPDATE MASTERY
// ===============================
router.post("/submit", async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { topic, responses } = req.body;

    if (!topic || !responses || !Array.isArray(responses))
      return res.status(400).json({ error: "Invalid body format" });

    // Score quiz (binary)
    let correct = 0;
    let detailed = [];

    for (const q of responses) {
      const isCorrect = q.selected === q.answer ? 1 : 0;
      if (isCorrect) correct++;

      detailed.push({
        question: q.question,
        correct_answer: q.answer,
        user_answer: q.selected,
        is_correct: isCorrect
      });

      // store question result
      await query(`
        INSERT INTO quiz_attempts (user_id, topic, question, correct_answer, user_answer, is_correct)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [userId, topic, q.question, q.answer, q.selected, isCorrect]);
    }

    const total = responses.length;
    const scorePercent = Math.round((correct / total) * 100);

    // ✅ Prepare BKT update input (match ML service schema)
    const events = responses.map(r => ({
      concept: topic,
      correct: r.selected === r.answer,
      response_time_ms: 0,
      hint_used: false,
      attempt_no: 1,
      params: null
    }));
    const bktBody = {
      user_id: userId,
      events
    };

    // ✅ Call ML service
    let masteryResp = null;
    try {
      const mlRes = await axios.post(`${process.env.ML_SERVICE_URL}/v1/bkt/update`, bktBody);
      masteryResp = mlRes.data;
    } catch (err) {
      console.log("⚠️ BKT update service offline, skipping");
    }

    return res.json({
      success: true,
      topic,
      score: `${correct}/${total}`,
      percent: scorePercent,
      detailed,
      mastery_update: masteryResp,
      message:
        scorePercent > 80
          ? "🔥 Great job! You're mastering this!"
          : scorePercent > 50
          ? "🙂 Good progress! Keep practicing!"
          : "⚠️ Needs improvement — we'll revise this soon"
    });

  } catch (err) {
    console.error("Quiz submit error:", err);
    return res.status(500).json({ error: "Quiz submission failed" });
  }
});


/**
 * ✅ Adaptive Quiz
 * POST /quiz/adaptive
 */
router.post(
  "/adaptive",
  [
    body("topic").notEmpty(),
    body("count").optional().isInt({ min: 3, max: 20 })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json(errors);

      const userId = req.user?.userId;
      const { topic, count = 5 } = req.body;

      if (!userId) return res.status(401).json({ error: "Unauthorized" });

      const mastery = await query(
        `SELECT concept_id, mastery_prob FROM predictions WHERE user_id = ? ORDER BY mastery_prob ASC`,
        [userId]
      );

      const level = mastery.length && mastery[0].mastery_prob < 0.5
        ? "Beginner"
        : mastery[0].mastery_prob < 0.8
        ? "Intermediate"
        : "Advanced";

      // ✅ Reuse standard generator logic
      req.query.topic = topic;
      req.query.count = count;
      req.query.difficulty = level;

      console.log(`📊 Adaptive quiz → Topic: ${topic}, Level: ${level}`);
      return router.handle(req, res); // call above handler
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Adaptive quiz failed" });
    }
  }
);

module.exports = router;
