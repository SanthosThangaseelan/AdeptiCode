const express = require('express');
const axios = require('axios');
const { query } = require('../utils/database');
const { body, validationResult } = require('express-validator');

const router = express.Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

// ===============================
// 🔹 Predict mastery (AI-only)
// ===============================
router.post(
  '/predict/mastery',
  [
    body('concept_id').isInt({ min: 1 }).withMessage('Valid concept ID required'),
    body('correct').isBoolean().withMessage('Correct must be boolean'),
    body('response_time_ms').optional().isInt({ min: 0 }),
    body('hint_used').optional().isBoolean(),
    body('attempt_no').optional().isInt({ min: 1 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty())
        return res.status(400).json({ success: false, errors: errors.array() });

      if (!req.user || !req.user.userId)
        return res.status(401).json({ success: false, error: 'Unauthorized' });

      const userId = req.user.userId;
      const { concept_id, correct, response_time_ms = 0, hint_used = false, attempt_no = 1 } = req.body;

      // 🔹 Call ML service
      const mlResponse = await axios.post(
        `${ML_SERVICE_URL}/v1/predict/mastery`,
        {
          user_id: userId,
          concept_id,
          correct,
          response_time_ms,
          hint_used,
          attempt_no
        },
        { timeout: 25000 }
      );

      if (!mlResponse.data)
        throw new Error('Invalid response from ML service');

      // 🔹 Update local DB
      await query(`
        INSERT INTO predictions (user_id, concept_id, mastery_prob, uncertainty)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        mastery_prob = VALUES(mastery_prob),
        uncertainty = VALUES(uncertainty),
        last_updated = CURRENT_TIMESTAMP
      `, [userId, concept_id, mlResponse.data.mastery_prob, mlResponse.data.uncertainty]);

      return res.json({
        success: true,
        prediction: mlResponse.data,
        source: 'ml_service'
      });

    } catch (error) {
      console.error('❌ ML prediction failed:', error.message);
      return res.status(503).json({
        success: false,
        error: 'ML service unavailable. Please wait while the AI model generates results.'
      });
    }
  }
);

// ===============================
// 🔹 Check ML service health
// ===============================
router.get('/health', async (req, res) => {
  try {
    const health = await axios.get(`${ML_SERVICE_URL}/health`, { timeout: 5000 });
    res.json({ ml_service: { status: 'healthy', response: health.data } });
  } catch (error) {
    res.json({ ml_service: { status: 'unhealthy', error: error.message } });
  }
});

// ===============================
// 🔹 Get AI analytics for user
// ===============================
router.get('/analytics/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!req.user || userId !== req.user.userId)
      return res.status(403).json({ success: false, error: 'Access denied' });

    const analytics = await axios.get(`${ML_SERVICE_URL}/v1/analytics/user/${userId}`, {
      timeout: 30000
    });

    res.json({
      success: true,
      analytics: analytics.data,
      source: 'ml_service'
    });

  } catch (error) {
    console.error('❌ Analytics fetch failed:', error.message);
    return res.status(503).json({
      success: false,
      error: 'AI analytics temporarily unavailable. Please retry.'
    });
  }
});

// ===============================
// 🔹 Get resource recommendations
// ===============================
router.post(
  '/recommend/resources',
  [
    body('concept_name').isString().notEmpty(),
    body('count').optional().isInt({ min: 1, max: 10 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty())
        return res.status(400).json({ success: false, errors: errors.array() });

      const userId = req.user.userId;
      const { concept_name, count = 5 } = req.body;

      const rec = await axios.post(`${ML_SERVICE_URL}/v1/recommend/resources`, {
        user_id: userId,
        concept_name,
        count
      }, { timeout: 25000 });

      res.json({
        success: true,
        recommendations: rec.data,
        source: 'ml_service'
      });

    } catch (error) {
      console.error('❌ Recommendation fetch failed:', error.message);
      return res.status(503).json({
        success: false,
        error: 'AI resource recommendations unavailable. Please retry later.'
      });
    }
  }
);

module.exports = router;
