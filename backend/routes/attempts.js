const express = require('express');
const axios = require('axios');
const { query, queryOne } = require('../utils/database');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Submit a learning attempt (quiz answer, practice result, etc.)
router.post('/', [
  body('concept_id').isInt({ min: 1 }).withMessage('Valid concept ID required'),
  body('correct').isIn([0, 1, true, false]).withMessage('Correct must be 0, 1, true, or false'),
  body('response_time_ms').optional().isInt({ min: 0 }).withMessage('Response time must be non-negative'),
  body('hint_used').optional().isIn([0, 1, true, false]).withMessage('Hint used must be boolean'),
  body('question_type').optional().isIn(['quiz', 'coding', 'practice']).withMessage('Invalid question type'),
  body('raw_response').optional().isString().withMessage('Raw response must be string')
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      concept_id,
      correct,
      response_time_ms = 0,
      hint_used = 0,
      question_type = 'quiz',
      raw_response = ''
    } = req.body;

    const userId = req.user.userId;

    // Convert boolean to integer
    const isCorrect = correct === true || correct === 1 || correct === '1' ? 1 : 0;
    const usedHint = hint_used === true || hint_used === 1 || hint_used === '1' ? 1 : 0;

    // Check if concept exists
    const concept = await queryOne(
      'SELECT id, name FROM concepts WHERE id = ?',
      [concept_id]
    );

    if (!concept) {
      return res.status(404).json({ error: 'Concept not found' });
    }

    // Get the current attempt number for this user and concept
    const lastAttempt = await queryOne(
      'SELECT MAX(attempt_no) as max_attempt FROM attempts WHERE user_id = ? AND concept_id = ?',
      [userId, concept_id]
    );

    const attemptNo = (lastAttempt?.max_attempt || 0) + 1;

    // Insert the attempt
    const result = await query(`
      INSERT INTO attempts (user_id, concept_id, question_type, correct, response_time_ms, hint_used, attempt_no, raw_response)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [userId, concept_id, question_type, isCorrect, response_time_ms, usedHint, attemptNo, raw_response]);

    const attemptId = result.insertId;

    // Call ML service to update mastery prediction
    try {
      const mlResponse = await axios.post(`${process.env.ML_SERVICE_URL}/v1/predict/mastery`, {
        user_id: userId,
        concept_id: concept_id,
        correct: isCorrect,
        response_time_ms: response_time_ms,
        hint_used: usedHint,
        attempt_no: attemptNo
      }, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });

      if (mlResponse.data) {
        // Update or insert prediction
        await query(`
          INSERT INTO predictions (user_id, concept_id, mastery_prob, uncertainty)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
          mastery_prob = VALUES(mastery_prob),
          uncertainty = VALUES(uncertainty),
          last_updated = CURRENT_TIMESTAMP
        `, [
          userId,
          concept_id,
          mlResponse.data.mastery_prob || 0,
          mlResponse.data.uncertainty || 0
        ]);
      }
    } catch (mlError) {
      console.log('ML service call failed, using fallback prediction update');

      // Fallback: Simple BKT-like update
      const currentPrediction = await queryOne(
        'SELECT mastery_prob FROM predictions WHERE user_id = ? AND concept_id = ?',
        [userId, concept_id]
      );

      let newMastery = currentPrediction?.mastery_prob || 0.2; // Initial mastery

      // Simple update rule: increase if correct, decrease if incorrect
      if (isCorrect) {
        newMastery = Math.min(0.95, newMastery + (1 - newMastery) * 0.3);
      } else {
        newMastery = Math.max(0.05, newMastery * 0.7);
      }

      // Apply hint penalty
      if (usedHint) {
        newMastery *= 0.9;
      }

      await query(`
        INSERT INTO predictions (user_id, concept_id, mastery_prob, uncertainty)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        mastery_prob = VALUES(mastery_prob),
        uncertainty = VALUES(uncertainty),
        last_updated = CURRENT_TIMESTAMP
      `, [userId, concept_id, newMastery, 0.1]);
    }

    // Get updated prediction
    const updatedPrediction = await queryOne(
      'SELECT mastery_prob, uncertainty FROM predictions WHERE user_id = ? AND concept_id = ?',
      [userId, concept_id]
    );

    res.status(201).json({
      message: 'Attempt recorded successfully',
      attempt_id: attemptId,
      concept: concept.name,
      mastery_update: updatedPrediction
    });

  } catch (error) {
    next(error);
  }
});

// Get user's attempt history
router.get('/history/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    const { concept_id, limit = 50, offset = 0 } = req.query;

    if (userId !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    let sql = `
      SELECT 
        a.id,
        a.concept_id,
        c.name as concept_name,
        a.question_type,
        a.correct,
        a.response_time_ms,
        a.hint_used,
        a.attempt_no,
        a.created_at
      FROM attempts a
      JOIN concepts c ON a.concept_id = c.id
      WHERE a.user_id = ?
    `;

    let params = [userId];

    if (concept_id) {
      sql += ' AND a.concept_id = ?';
      params.push(concept_id);
    }

    sql += ' ORDER BY a.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const attempts = await query(sql, params);

    // Get summary statistics
    const stats = await queryOne(`
      SELECT 
        COUNT(*) as total_attempts,
        SUM(correct) as correct_attempts,
        AVG(correct) as accuracy,
        AVG(response_time_ms) as avg_response_time,
        COUNT(DISTINCT concept_id) as concepts_practiced
      FROM attempts 
      WHERE user_id = ?
      ${concept_id ? 'AND concept_id = ?' : ''}
    `, concept_id ? [userId, concept_id] : [userId]);

    res.json({
      attempts,
      stats,
      pagination: {
        limit: parseInt(limit),
        offset: parseInt(offset),
        total: stats.total_attempts
      }
    });

  } catch (error) {
    next(error);
  }
});

// Get attempt analytics for a specific concept
router.get('/analytics/:conceptId', async (req, res, next) => {
  try {
    const conceptId = parseInt(req.params.conceptId);
    const userId = req.user.userId;

    // Get concept info
    const concept = await queryOne(
      'SELECT id, name, description FROM concepts WHERE id = ?',
      [conceptId]
    );

    if (!concept) {
      return res.status(404).json({ error: 'Concept not found' });
    }

    // Get attempt pattern over time
    const attemptPattern = await query(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as total_attempts,
        SUM(correct) as correct_attempts,
        AVG(response_time_ms) as avg_response_time
      FROM attempts 
      WHERE user_id = ? AND concept_id = ?
      GROUP BY DATE(created_at)
      ORDER BY date DESC
      LIMIT 30
    `, [userId, conceptId]);

    // Get current mastery prediction
    const prediction = await queryOne(
      'SELECT mastery_prob, uncertainty, last_updated FROM predictions WHERE user_id = ? AND concept_id = ?',
      [userId, conceptId]
    );

    // Get difficulty progression
    const difficultyProgression = await query(`
      SELECT 
        attempt_no,
        correct,
        response_time_ms,
        hint_used,
        created_at
      FROM attempts 
      WHERE user_id = ? AND concept_id = ?
      ORDER BY attempt_no ASC
    `, [userId, conceptId]);

    res.json({
      concept,
      current_mastery: prediction,
      attempt_pattern: attemptPattern,
      difficulty_progression: difficultyProgression,
      total_attempts: difficultyProgression.length
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;
