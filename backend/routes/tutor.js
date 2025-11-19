const express = require('express');
const axios = require('axios');
const { query } = require('../utils/database');
const { body, validationResult } = require('express-validator');

const router = express.Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

// ===============================
// 🔹 AI Explanation Endpoint
// ===============================
router.post('/explain', [
  body('topic').isString().isLength({ min: 1 }).withMessage('Topic required'),
  body('difficulty').optional().isIn(['Beginner', 'Intermediate', 'Advanced']),
  body('instruction').optional().isLength({ max: 500 })
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty())
      return res.status(400).json({ success: false, errors: errors.array() });

    if (!req.user || !req.user.userId)
      return res.status(401).json({ success: false, error: 'Unauthorized request' });

    const { topic, difficulty = 'Beginner', instruction } = req.body;

    // 🔹 Call ML tutor model
    const response = await axios.post(`${ML_SERVICE_URL}/v1/tutor/explain`, {
      topic,
      difficulty,
      instruction
    }, { timeout: 360000 });

    if (!response.data || !response.data.explanation)
      throw new Error('Invalid AI response');

    res.json({
      success: true,
      topic,
      difficulty,
      explanation: response.data.explanation,
      source: 'ai_tutor',
      generated_at: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ AI explanation failed:', error.message);
    res.status(503).json({
      success: false,
      error: 'AI tutor service unavailable. Please wait and retry.'
    });
  }
});

// ===============================
// 🔹 AI Learning Path
// ===============================
router.get('/learning-path/:conceptId', async (req, res, next) => {
  try {
    if (!req.user || !req.user.userId)
      return res.status(401).json({ success: false, error: 'Unauthorized' });

    const conceptId = parseInt(req.params.conceptId);
    const conceptData = await query(`
      SELECT c.*, 
             GROUP_CONCAT(DISTINCT pc.name) as prerequisites,
             GROUP_CONCAT(DISTINCT nc.name) as next_concepts
      FROM concepts c
      LEFT JOIN concept_prerequisites cp ON c.id = cp.concept_id
      LEFT JOIN concepts pc ON cp.prerequisite_id = pc.id
      LEFT JOIN concept_prerequisites cp2 ON c.id = cp2.prerequisite_id
      LEFT JOIN concepts nc ON cp2.concept_id = nc.id
      WHERE c.id = ?
      GROUP BY c.id
    `, [conceptId]);

    if (!conceptData.length)
      return res.status(404).json({ success: false, error: 'Concept not found' });

    // 🔹 Call ML Tutor service
    const mlResponse = await axios.post(`${ML_SERVICE_URL}/v1/tutor/learning-path`, {
      concept_id: conceptId,
      concept_name: conceptData[0].name,
      user_id: req.user.userId
    }, { timeout: 45000  });

    res.json({
      success: true,
      concept: conceptData[0],
      learning_path: mlResponse.data,
      source: 'ai_generated'
    });

  } catch (error) {
  console.error('❌ AI explanation failed:', error.message);
  res.json({
    success: true,
    topic: req.body.topic,
    difficulty: req.body.difficulty || 'Beginner',
    explanation: `⚠️ The AI tutor service is temporarily unavailable. Here’s a general overview of ${req.body.topic}:\n\n${req.body.topic} is a core concept that...`,
    source: 'fallback'
  });
  }
});

// ===============================
// 🔹 AI Study Suggestions
// ===============================
router.get('/study-suggestions/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!req.user || userId !== req.user.userId)
      return res.status(403).json({ success: false, error: 'Access denied' });

    const weakAreas = await query(`
      SELECT c.name, c.description, p.mastery_prob, p.uncertainty
      FROM predictions p
      JOIN concepts c ON p.concept_id = c.id
      WHERE p.user_id = ? AND p.mastery_prob < 0.6
      ORDER BY p.mastery_prob ASC
      LIMIT 5
    `, [userId]);

    // 🔹 Call ML Tutor service
    const response = await axios.post(`${ML_SERVICE_URL}/v1/tutor/study-suggestions`, {
      user_id: userId,
      weak_areas: weakAreas
    }, { timeout: 25000 });

    res.json({
      success: true,
      suggestions: response.data.suggestions,
      weak_areas: weakAreas,
      source: 'ai_generated',
      generated_at: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ Study suggestion fetch failed:', error.message);
    res.status(503).json({
      success: false,
      error: 'AI study suggestion service unavailable. Please retry.'
    });
  }
});

module.exports = router;
