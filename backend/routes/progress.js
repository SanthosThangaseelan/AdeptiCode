const express = require('express');
const { query } = require('../utils/database');
const router = express.Router();

router.get("/summary", async (req, res) => {
  if (!req.user?.userId)
    return res.status(401).json({ success: false, error: "Unauthorized" });

  const userId = req.user.userId;

  const mastery = await query(`
    SELECT concept, mastery_prob 
    FROM user_mastery 
    WHERE user_id = ? ORDER BY mastery_prob DESC
  `, [userId]);

  const daily = await query(`
    SELECT date, avg(score) as avg_score 
    FROM user_daily_summary 
    WHERE user_id = ?
    GROUP BY date ORDER BY date ASC
  `, [userId]);

  res.json({
    success: true,
    mastery,
    performance: daily
  });
});

module.exports = router;
