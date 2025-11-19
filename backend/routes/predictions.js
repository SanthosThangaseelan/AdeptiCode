const express = require('express');
const { query, queryOne } = require('../utils/database');
const router = express.Router();

// Get all mastery predictions for a user
router.get('/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!userId) return res.status(400).json({ success: false, error: 'Invalid userId' });
    if (!req.user || !req.user.userId) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (userId !== req.user.userId) return res.status(403).json({ success: false, error: 'Access denied' });

    const predictions = await query(`
      SELECT 
        p.concept_id,
        c.name AS concept_name,
        c.description AS concept_description,
        p.mastery_prob,
        p.uncertainty,
        p.last_updated
      FROM predictions p
      JOIN concepts c ON p.concept_id = c.id
      WHERE p.user_id = ?
      ORDER BY p.mastery_prob DESC
    `, [userId]);

    if (!predictions.length) {
      return res.json({
        success: true,
        message: 'No mastery data available yet',
        predictions: []
      });
    }

    res.json({
      success: true,
      message: 'Mastery predictions fetched successfully',
      predictions
    });

  } catch (error) {
    next(error);
  }
});

// Get a single mastery prediction
router.get('/:userId/:conceptId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    const conceptId = parseInt(req.params.conceptId);

    if (!userId || !conceptId) return res.status(400).json({ success: false, error: 'Invalid userId/conceptId' });
    if (!req.user || !req.user.userId) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (userId !== req.user.userId) return res.status(403).json({ success: false, error: 'Access denied' });

    const prediction = await queryOne(`
      SELECT 
        p.concept_id,
        c.name AS concept_name,
        p.mastery_prob,
        p.uncertainty,
        p.last_updated
      FROM predictions p
      JOIN concepts c ON p.concept_id = c.id
      WHERE p.user_id = ? AND p.concept_id = ?
    `, [userId, conceptId]);

    if (!prediction) {
      return res.status(404).json({ success: false, message: 'No prediction found' });
    }

    res.json({
      success: true,
      message: 'Mastery prediction fetched successfully',
      prediction
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;
