const express = require('express');
const axios = require('axios');
const { query, queryOne } = require('../utils/database');
const { body, validationResult } = require('express-validator');

const router = express.Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';


router.post('/generate', [
  body('topic').isLength({ min: 1, max: 255 }).withMessage('Topic is required'),
  body('level').optional().isIn(['Beginner', 'Intermediate', 'Advanced']),
  body('count').optional().isInt({ min: 1, max: 10 })
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    if (!req.user || !req.user.userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized request' });
    }

    const { topic, level = 'Beginner', count = 3 } = req.body;
    const userId = req.user.userId;

  
    const concept = await queryOne(
      'SELECT id, name FROM concepts WHERE name LIKE ? OR description LIKE ?',
      [`%${topic}%`, `%${topic}%`]
    );

  
    let mlResponse;
    for (let i = 0; i < 2; i++) {
      try {
        mlResponse = await axios.post(
          `${ML_SERVICE_URL}/v1/generate/tasks`,
          { topic, level, count },
          { timeout: 35000 }
        );
        break;
      } catch (err) {
        console.warn(`⚠️ Task generation attempt ${i + 1} failed`);
        if (i === 1) throw err;
      }
    }

    if (!mlResponse?.data?.tasks) {
      throw new Error('Invalid AI response structure - no tasks');
    }

    const tasks = [];
    for (const task of mlResponse.data.tasks) {
      const safeExpectedOutput = task.expected_output || "User solution will be evaluated manually.";
      const safeHint = task.hint || `Think step-by-step for ${topic}.`;

      const result = await query(`
        INSERT INTO tasks (user_id, topic, concept_id, title, description, expected_output, hint, difficulty, task_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        userId,
        topic,
        concept?.id || null,
        task.title,
        task.description,
        safeExpectedOutput,
        safeHint,
        level,
        'coding'
      ]);

      tasks.push({
        id: result.insertId,
        ...task,
        expected_output: safeExpectedOutput,
        hint: safeHint,
        concept_id: concept?.id || null
      });
    }

    res.json({
      success: true,
      tasks,
      concept,
      source: 'local_llm (Ollama - Phi3)',
      generated_at: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ Task generation failed:', error);
    return res.status(503).json({
      success: false,
      error: 'Local AI task generator busy. Try again shortly.'
    });
  }
});



router.get('/user/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!req.user || userId !== req.user.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    const { topic, difficulty, limit = 20, offset = 0 } = req.query;
    let sql = `
      SELECT 
        t.id, t.topic, t.title, t.description, t.difficulty, t.task_type, t.created_at,
        COUNT(s.id) as submission_count, MAX(s.score) as best_score
      FROM tasks t
      LEFT JOIN submissions s ON t.id = s.task_id
      WHERE t.user_id = ?
    `;
    const params = [userId];

    if (topic) {
      sql += ' AND t.topic LIKE ?';
      params.push(`%${topic}%`);
    }

    if (difficulty) {
      sql += ' AND t.difficulty = ?';
      params.push(difficulty);
    }

    sql += ' GROUP BY t.id ORDER BY t.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const tasks = await query(sql, params);

    res.json({ success: true, tasks });

  } catch (error) {
    next(error);
  }
});

// ======================================
// 🔹 Get Task Details
// ======================================
router.get('/:taskId', async (req, res, next) => {
  try {
    const taskId = parseInt(req.params.taskId);
    const task = await queryOne(`
      SELECT t.*, c.name as concept_name
      FROM tasks t
      LEFT JOIN concepts c ON t.concept_id = c.id
      WHERE t.id = ?
    `, [taskId]);

    if (!task) {
      return res.status(404).json({ success: false, error: 'Task not found' });
    }

    if (task.test_cases) {
      try {
        task.test_cases = JSON.parse(task.test_cases);
      } catch {
        task.test_cases = [];
      }
    }

    res.json({ success: true, task });

  } catch (error) {
    next(error);
  }
});

module.exports = router;
