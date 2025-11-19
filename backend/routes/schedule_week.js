const express = require("express");
const axios = require("axios");
const { query } = require("../utils/database");
const ML_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";
const router = express.Router();

/**
 * POST /schedule/weekly
 * Adaptive weekly curriculum generator (domain-aware)
 */
router.post("/weekly", async (req, res) => {
  try {
    const userId = req.user?.userId;
    const domain = req.body?.domain || "webdev";

    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    // ✅ Domain → Valid concepts mapping
    const DOMAIN_MAP = {
      webdev: ["HTML", "CSS", "JavaScript", "React", "Node", "Express", "SQL"],
      java: ["Java", "OOP", "Spring"],
      python: ["Python", "Django", "Pandas", "Numpy"],
    };

    const SEED_CONCEPTS = {
      webdev: ["HTML Basics", "CSS Basics", "JavaScript Basics"],
      java: ["Java Basics", "OOP Concepts"],
      python: ["Python Basics", "Data Structures"],
    };

    const validKeywords = DOMAIN_MAP[domain] || [];

    // ✅ Request mastery map from ML service
    const masteryRes = await axios.post(`${ML_URL}/v1/bkt/mastery_map`, {
      user_id: userId,
      domain,
    });

    const mastery = masteryRes.data.mastery || {};

    // ✅ Filter mastery only for this domain
    const filtered = Object.entries(mastery).filter(([concept]) =>
      validKeywords.some(key => concept.toLowerCase().includes(key.toLowerCase()))
    );

    // ✅ If no mastery yet, seed domain defaults
    const domainConcepts = filtered.length
      ? filtered.sort((a, b) => a[1] - b[1]).map(([c]) => c).slice(0, 3)
      : SEED_CONCEPTS[domain];

    // ✅ Build 7-day adaptive weekly plan (2 days per concept)
    const weeklyPlan = [];
    let day = 1;

    for (const concept of domainConcepts) {
      for (let i = 0; i < 2 && day <= 7; i++) {
        weeklyPlan.push({
          day,
          concept,
          description: `Focus on ${concept}`,
          activities: [
            { type: "lesson", title: `Learn ${concept}` },
            { type: "quiz", title: "Adaptive quiz" },
            { type: "coding", title: "Hands-on practice" },
          ],
          note: "AI will auto-generate content daily",
        });
        day++;
      }
      if (day > 7) break;
    }

    // ✅ Day 7 reserved for reflection/assessment if less than 7 entries
    if (weeklyPlan.length < 7) {
      weeklyPlan.push({
        day: 7,
        concept: "Weekly Retrospective",
        description: "Review + Assessment",
        activities: [
          { type: "assessment", title: "Weekly evaluation quiz" },
          { type: "reflection", title: "Learning reflection" },
        ],
      });
    }

    // ✅ Save to DB
    await query(
      `INSERT INTO weekly_schedule (user_id, week_json)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE week_json = VALUES(week_json)`,
      [userId, JSON.stringify(weeklyPlan)]
    );

    return res.json({
      success: true,
      domain,
      week_start: new Date().toISOString(),
      plan: weeklyPlan,
      mode: "Domain-Aware Adaptive Week",
    });

  } catch (err) {
    console.error("Weekly generation error:", err);
    return res.status(500).json({ error: "Failed to generate weekly schedule" });
  }
});

module.exports = router;
