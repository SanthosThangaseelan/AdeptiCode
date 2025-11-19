const express = require('express');
const axios = require('axios');
const { query } = require('../utils/database');
const { deriveLearningContext } = require('../utils/learningContext');
const { body, validationResult } = require('express-validator');
const router = express.Router();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

async function persistRecommendations(userId, prefs, recommendations) {
  if (!recommendations?.length) return;
  const generatedFor = new Date().toISOString().split("T")[0];
  for (const rec of recommendations) {
    const score = typeof rec.score === "number" ? rec.score : (1 - (rec.mastery ?? 0.5));
    await query(
      `INSERT INTO resource_recommendations
        (user_id, concept, domain, programming_language, recommendation_type, payload, relevance_score, generated_for)
       VALUES (?, ?, ?, ?, 'note', ?, ?, ?)`,
      [
        userId,
        rec.concept,
        prefs.domain,
        prefs.programmingLanguage,
        JSON.stringify({ notes: rec.notes, priority: rec.priority, reason: rec.reason }),
        score,
        generatedFor
      ]
    );
    const videoItems = (rec.videos || []).slice(0, 3);
    for (const video of videoItems) {
      await query(
        `INSERT INTO resource_recommendations
          (user_id, concept, domain, programming_language, recommendation_type, payload, relevance_score, generated_for)
         VALUES (?, ?, ?, ?, 'video', ?, ?, ?)`,
        [
          userId,
          rec.concept,
          prefs.domain,
          prefs.programmingLanguage,
          JSON.stringify(video),
          score,
          generatedFor
        ]
      );
    }
    const articleItems = (rec.articles || []).slice(0, 3);
    for (const article of articleItems) {
      await query(
        `INSERT INTO resource_recommendations
          (user_id, concept, domain, programming_language, recommendation_type, payload, relevance_score, generated_for)
         VALUES (?, ?, ?, ?, 'article', ?, ?, ?)`,
        [
          userId,
          rec.concept,
          prefs.domain,
          prefs.programmingLanguage,
          JSON.stringify(article),
          score,
          generatedFor
        ]
      );
    }
    const practiceItems = (rec.practice || []).slice(0, 2);
    for (const practice of practiceItems) {
      await query(
        `INSERT INTO resource_recommendations
          (user_id, concept, domain, programming_language, recommendation_type, payload, relevance_score, generated_for)
         VALUES (?, ?, ?, ?, 'practice', ?, ?, ?)`,
        [
          userId,
          rec.concept,
          prefs.domain,
          prefs.programmingLanguage,
          JSON.stringify(practice),
          score,
          generatedFor
        ]
      );
    }
  }
}

async function fetchAdaptiveRecommendations(req, overrides = {}) {
  if (!req.user?.userId) {
    const err = new Error("Unauthorized");
    err.status = 401;
    throw err;
  }
  const userId = req.user.userId;
  const learningPrefs = await deriveLearningContext(req, overrides);
  const limit = parseInt(req.query?.limit || overrides.limit || 5, 10) || 5;

  const mlResp = await axios.post(`${ML_SERVICE_URL}/v1/recommend/resources`, {
    user_id: userId,
    domain: learningPrefs.domain,
    programming_language: learningPrefs.programmingLanguage,
    limit
  }, { timeout: 45000 });

  const recommendations = mlResp.data?.recommendations || [];
  await persistRecommendations(userId, learningPrefs, recommendations);

  return { recommendations, learningPrefs };
}

router.get("/next", async (req, res, next) => {
  try {
    const { recommendations } = await fetchAdaptiveRecommendations(req);
    res.json({
      success: true,
      recommendations
    });
  } catch (err) {
    console.error("Recommendation Engine Error:", err?.response?.data || err);
    next(err);
  }
});

router.post('/resources', [
  body('concept_name').optional().isLength({ min: 1 }).withMessage('Concept name required'),
  body('count').optional().isInt({ min: 1, max: 20 }),
  body('difficulty_filter').optional().isIn(['Beginner', 'Intermediate', 'Advanced'])
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });
    const { concept_name } = req.body;
    const { recommendations } = await fetchAdaptiveRecommendations(req, req.body || {});
    const filtered = concept_name
      ? recommendations.filter((rec) => rec.concept.toLowerCase().includes(concept_name.toLowerCase()))
      : recommendations;
    return res.json({ success: true, recommendations: filtered });
  } catch (error) {
    console.warn("⚠️ Resources AI offline:", error.message);
    res.status(503).json({ success: false, error: "Service unavailable. Try again later." });
  }
});


/* ----------------------------------------------------
 ✅ ORIGINAL ROUTE: Personalized Learning Path
---------------------------------------------------- */
router.get('/learning-path/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!req.user || userId !== req.user.userId)
      return res.status(403).json({ success: false, error: 'Access denied' });

    const progress = await query(`
      SELECT c.name, p.mastery_prob 
      FROM predictions p
      JOIN concepts c ON p.concept_id = c.id
      WHERE p.user_id = ?
    `, [userId]);

    return res.json({
      success: true,
      message: "AI path coming soon, using simple ordering",
      recommended_next: progress.sort((a, b) => a.mastery_prob - b.mastery_prob).slice(0, 3)
    });

  } catch (e) { next(e); }
});


/* ----------------------------------------------------
 ✅ ORIGINAL ROUTE: Related Concepts
---------------------------------------------------- */
router.get('/concepts/:conceptId/related', async (req, res, next) => {
  try {
    const conceptId = parseInt(req.params.conceptId);
    const { count = 5 } = req.query;

    const related = await query(`
      SELECT c.* FROM concepts c
      WHERE c.id != ? ORDER BY RAND() LIMIT ?
    `, [conceptId, parseInt(count)]);

    res.json({ success: true, related });

  } catch (e) { next(e); }
});

module.exports = router;
