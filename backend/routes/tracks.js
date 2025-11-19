// backend/routes/tracks.js
const express = require('express');
const { query, queryOne } = require('../utils/database');
const { body, validationResult } = require('express-validator');
const router = express.Router();

/** ✅ Get Tracks List */
router.get('/list', async (req, res, next) => {
  try {
    const { domain } = req.query;
    let sql = 'SELECT id, name, description, domain, created_at FROM tracks';
    const params = [];

    if (domain) {
      sql += ' WHERE domain = ?';
      params.push(domain);
    }

    sql += ' ORDER BY created_at DESC';
    const tracks = await query(sql, params);

    // Count modules for each track
    for (const t of tracks) {
      const r = await queryOne(
        'SELECT COUNT(*) AS count FROM track_modules WHERE track_id = ?',
        [t.id]
      );
      t.moduleCount = r.count || 0;
    }

    res.json({ success: true, tracks });
  } catch (err) { next(err); }
});

/** ✅ Select / Enroll to Track */
router.post(
  '/select',
  [body('track_id').isInt({ min: 1 }).withMessage('Valid track ID required')],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { track_id } = req.body;
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      // Check track available
      const track = await queryOne('SELECT id, name FROM tracks WHERE id = ?', [track_id]);
      if (!track) return res.status(404).json({ error: 'Track not found' });

      // Already exists?
      const exist = await queryOne(
        'SELECT id FROM user_tracks WHERE user_id = ? AND track_id = ?',
        [userId, track_id]
      );

      if (exist) {
        await query('UPDATE user_tracks SET active = 1 WHERE user_id = ? AND track_id = ?', [userId, track_id]);
      } else {
        await query(
          `INSERT INTO user_tracks
            (user_id, track_id, active, start_date, current_day, completion_percentage)
           VALUES (?, ?, 1, CURDATE(), 1, 0)`,
          [userId, track_id]
        );
      }

      // ✅ Hook: Ask ML to generate schedule (Later)
      // await axios.post(`${process.env.ML_URL}/schedule/generate`, { userId, track_id });

      res.json({ success: true, message: 'Track selected successfully', track });
    } catch (err) { next(err); }
  }
);

/** ✅ Get Current Active Track */
router.get('/current/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (!req.user || req.user.userId !== userId) return res.status(403).json({ error: 'Unauthorized' });

    const track = await queryOne(
      `SELECT t.id, t.name, t.description, ut.current_day, ut.start_date, ut.completion_percentage
       FROM tracks t
       JOIN user_tracks ut ON t.id = ut.track_id
       WHERE ut.user_id = ? AND ut.active = 1
       LIMIT 1`,
      [userId]
    );

    if (!track) return res.status(404).json({ error: 'No active track found' });

    const day = track.current_day || 1;
    track.currentModule = await queryOne(
      'SELECT module_name, content_summary, concepts, difficulty_level FROM track_modules WHERE track_id = ? AND day_number = ?',
      [track.id, day]
    );

    res.json({ success: true, track });
  } catch (err) { next(err); }
});

/** ✅ Progress Dashboard */
router.get('/progress/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    if (!req.user || req.user.userId !== userId) return res.status(403).json({ error: 'Unauthorized' });

    const data = await query(
      `SELECT 
         t.id, t.name, ut.current_day, ut.completion_percentage, ut.start_date, ut.active,
         (SELECT COUNT(*) FROM track_modules WHERE track_id = t.id) AS total_modules
       FROM tracks t
       JOIN user_tracks ut ON t.id = ut.track_id
       WHERE ut.user_id = ?
       ORDER BY ut.start_date DESC`,
      [userId]
    );

    for (const row of data) {
      row.masteryStats = await queryOne(
        `SELECT 
           COUNT(*) AS total_concepts,
           SUM(CASE WHEN p.mastery_prob >= ? THEN 1 ELSE 0 END) AS mastered_concepts,
           AVG(p.mastery_prob) AS avg_mastery
         FROM concepts c
         LEFT JOIN predictions p ON c.id = p.concept_id AND p.user_id = ?
         WHERE c.domain = (SELECT domain FROM tracks WHERE id = ?)`,
        [process.env.MASTERY_THRESHOLD || 0.8, userId, row.id]
      ) || {};
    }

    res.json({ success: true, tracks: data });
  } catch (err) { next(err); }
});

/** ✅ Move to Next Day */
router.post('/progress/advance', 
  [body('track_id').isInt({ min: 1 })],
  async (req, res, next) => {
    try {
      const { track_id } = req.body;
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const curr = await queryOne(
        'SELECT current_day FROM user_tracks WHERE user_id = ? AND track_id = ? AND active = 1',
        [userId, track_id]
      );

      if (!curr) return res.status(404).json({ error: 'Track not enrolled' });

      const total = await queryOne('SELECT COUNT(*) AS count FROM track_modules WHERE track_id = ?', [track_id]);
      const nextDay = curr.current_day + 1;

      if (nextDay > total.count) {
        await query('UPDATE user_tracks SET active = 0, completion_percentage = 100 WHERE user_id = ? AND track_id = ?', [userId, track_id]);
        return res.json({ success: true, message: 'Track Completed 🎉', completed: true });
      }

      const progress = ((nextDay - 1) / total.count) * 100;
      await query(
        'UPDATE user_tracks SET current_day = ?, completion_percentage = ? WHERE user_id = ? AND track_id = ?',
        [nextDay, progress, userId, track_id]
      );

      res.json({ success: true, message: 'Progress updated', current_day: nextDay, completion: progress });
    } catch (err) { next(err); }
  }
);

module.exports = router;
