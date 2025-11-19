const express = require('express');
const axios = require('axios');
const { query, queryOne } = require('../utils/database');
const {
  normalizeDomain,
  normalizeLanguage,
  resolveLearningContext,
  deriveLearningContext
} = require('../utils/learningContext');
const router = express.Router();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

async function fetchScheduleSnapshot({
  userId,
  horizon,
  planDate,
  domain,
  programmingLanguage,
  maxAgeMinutes = 30
}) {
  if (!userId) return null;
  let sql = `
      SELECT payload, updated_at
      FROM user_schedule_snapshots
      WHERE user_id = ?
        AND horizon = ?
        AND domain = ?
        AND (
          (programming_language IS NULL AND ? IS NULL) OR programming_language = ?
        )
  `;
  const params = [userId, horizon, domain, programmingLanguage, programmingLanguage];
  if (planDate) {
    sql += " AND plan_date = ?";
    params.push(planDate);
  }
  sql += " ORDER BY updated_at DESC LIMIT 1";

  const row = await queryOne(sql, params);
  if (!row) return null;
  if (maxAgeMinutes) {
    const updatedAt = new Date(row.updated_at);
    if (Date.now() - updatedAt.getTime() > maxAgeMinutes * 60000) {
      return null;
    }
  }
  try {
    return JSON.parse(row.payload);
  } catch (err) {
    console.warn("Failed to parse cached snapshot", err);
    return null;
  }
}

async function persistScheduleSnapshot({
  userId,
  horizon,
  planDate,
  domain,
  programmingLanguage,
  plan
}) {
  if (!userId || !plan) return;
  await query(
    `
      INSERT INTO user_schedule_snapshots
      (user_id, horizon, plan_date, domain, programming_language, time_allocation, concept_focus, activities, mastery_snapshot, resources, payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        time_allocation = VALUES(time_allocation),
        concept_focus = VALUES(concept_focus),
        activities = VALUES(activities),
        mastery_snapshot = VALUES(mastery_snapshot),
        resources = VALUES(resources),
        payload = VALUES(payload),
        updated_at = CURRENT_TIMESTAMP
    `,
    [
      userId,
      horizon,
      planDate,
      domain,
      programmingLanguage,
      JSON.stringify(plan.meta?.time_allocation || null),
      JSON.stringify(plan.concepts || plan.meta?.concept_buckets || []),
      JSON.stringify(plan.activities || []),
      JSON.stringify(plan.meta?.mastery_snapshot || plan.meta?.concept_buckets || null),
      JSON.stringify(plan.resources || null),
      JSON.stringify(plan)
    ]
  );
}

async function persistRoadmap({
  userId,
  domain,
  programmingLanguage,
  roadmap
}) {
  if (!userId || !roadmap) return;
  await query(
    `
      INSERT INTO user_domain_roadmaps
      (user_id, domain, programming_language, roadmap, mastery_targets, time_allocations, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        roadmap = VALUES(roadmap),
        mastery_targets = VALUES(mastery_targets),
        time_allocations = VALUES(time_allocations),
        notes = VALUES(notes),
        updated_at = CURRENT_TIMESTAMP
    `,
    [
      userId,
      domain,
      programmingLanguage,
      JSON.stringify(roadmap.roadmap || []),
      JSON.stringify(roadmap.meta?.mastery_snapshot || null),
      JSON.stringify(roadmap.meta?.performance || null),
      JSON.stringify({ engine: roadmap.meta?.engine, generated_at: roadmap.generated_at })
    ]
  );
}

async function requestPlanFromML(horizon, payload) {
  const endpoints = {
    daily: "/v1/generate/schedule",
    weekly: "/v1/generate/weekly_plan",
    roadmap: "/v1/generate/domain_roadmap"
  };
  const endpoint = endpoints[horizon] || endpoints.daily;
  const resp = await axios.post(`${ML_SERVICE_URL}${endpoint}`, payload, {
    timeout: horizon === "roadmap" ? 90000 : 45000
  });
  if (horizon === "daily") return resp.data?.plan;
  return resp.data;
}

async function invalidateDailySnapshot(userId, domain, programmingLanguage) {
  if (!userId) return;
  await query(
    `
      DELETE FROM user_schedule_snapshots
      WHERE user_id = ?
        AND horizon = 'daily'
        AND plan_date = CURDATE()
        AND domain = ?
        AND (
          (programming_language IS NULL AND ? IS NULL)
          OR programming_language = ?
        )
    `,
    [userId, domain, programmingLanguage, programmingLanguage]
  );
}

async function upsertWeeklySchedule({ userId, domain, weeklyPlan, weekStart }) {
  if (!weeklyPlan?.length) return;
  for (const dayPlan of weeklyPlan) {
    await query(
      `INSERT INTO weekly_schedule (user_id, week_start, day_number, domain, topic, concepts, difficulty, activities)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE concepts=VALUES(concepts), activities=VALUES(activities), difficulty=VALUES(difficulty)`,
      [
        userId,
        weekStart,
        dayPlan.day,
        domain,
        dayPlan.concept,
        JSON.stringify(dayPlan.concepts || [dayPlan.concept]),
        dayPlan.difficulty,
        JSON.stringify(dayPlan.activities || [])
      ]
    );
  }
}

async function resolveWeeklyPlan({
  userId,
  learningPrefs,
  forceRefresh = false,
  weekStartOverride
}) {
  const weekStart = weekStartOverride || new Date().toISOString().split("T")[0];
  if (!forceRefresh) {
    const cachedWeekly = await fetchScheduleSnapshot({
      userId,
      horizon: "weekly",
      planDate: weekStart,
      domain: learningPrefs.domain,
      programmingLanguage: learningPrefs.programmingLanguage,
      maxAgeMinutes: 60 * 12
    });
    if (cachedWeekly) {
      return { plan: cachedWeekly, cached: true, weekStart };
    }
  }

  const weekly = await requestPlanFromML("weekly", {
    user_id: userId,
    domain: learningPrefs.domain,
    programming_language: learningPrefs.programmingLanguage,
    time_availability_minutes: learningPrefs.timeAvailabilityMinutes
  });
  const computedWeekStart = weekly.week_start || weekly.weekStart || weekStart;

  await persistScheduleSnapshot({
    userId,
    horizon: "weekly",
    planDate: computedWeekStart,
    domain: learningPrefs.domain,
    programmingLanguage: learningPrefs.programmingLanguage,
    plan: weekly
  });

  await upsertWeeklySchedule({
    userId,
    domain: learningPrefs.domain,
    weeklyPlan: weekly.weeklyPlan || weekly.plan || [],
    weekStart: computedWeekStart
  });

  return { plan: weekly, cached: false, weekStart: computedWeekStart };
}

router.get("/domains", async (req, res, next) => {
  try {
    const catalogResp = await axios.get(`${ML_SERVICE_URL}/v1/catalog/domains`, { timeout: 15000 });
    res.json({
      success: true,
      domains: catalogResp.data?.domains || []
    });
  } catch (err) {
    console.error("Domain catalog fetch error:", err?.message);
    next(err);
  }
});

/**
 * GET /schedule/today
 * - Decides the user's current module (from user_tracks + track_modules)
 * - Pulls mastery for its concepts
 * - Calls ML schedule engine
 * - Saves into user_schedule (upsert by user, track, day)
 * - Returns the plan JSON
 */
router.get("/today", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req);
    const planDate = new Date().toISOString().split("T")[0];
    const forceRefresh = req.query?.refresh === "true" || req.query?.forceRefresh === "true";

    if (!forceRefresh) {
      const cachedPlan = await fetchScheduleSnapshot({
        userId,
        horizon: "daily",
        planDate,
        domain: learningPrefs.domain,
        programmingLanguage: learningPrefs.programmingLanguage
      });
      if (cachedPlan) {
        return res.json({
          success: true,
          message: "Returning cached daily plan",
          cached: true,
          plan: cachedPlan
        });
      }
    }

    const plan = await requestPlanFromML("daily", {
      user_id: userId,
      domain: learningPrefs.domain,
      programming_language: learningPrefs.programmingLanguage,
      time_availability_minutes: learningPrefs.timeAvailabilityMinutes
    });
    if (!plan) return res.status(500).json({ success: false, error: "Schedule generation failed" });

    // Extract pieces from ML response
    const {
      day,
      topic,
      difficulty,
      lesson_markdown,
      resources,
      activities,
      meta
    } = plan;

    const concepts = meta?.concepts || [];

    await persistScheduleSnapshot({
      userId,
      horizon: "daily",
      planDate,
      domain: learningPrefs.domain,
      programmingLanguage: learningPrefs.programmingLanguage,
      plan
    });

    // ✅ Save into DB (Upsert for the day)
    await query(`
      INSERT INTO user_daily_plans 
      (user_id, plan_date, topic, difficulty, concepts, lesson_markdown, resources, activities, quiz, coding_tasks)
      VALUES (?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE 
        topic = VALUES(topic),
        difficulty = VALUES(difficulty),
        concepts = VALUES(concepts),
        lesson_markdown = VALUES(lesson_markdown),
        resources = VALUES(resources),
        activities = VALUES(activities),
        quiz = VALUES(quiz),
        coding_tasks = VALUES(coding_tasks),
        created_at = CURRENT_TIMESTAMP
    `, [
      userId,
      topic,
      difficulty,
      JSON.stringify(plan.concepts || concepts),
      lesson_markdown,
      JSON.stringify(resources),
      JSON.stringify(activities),
      JSON.stringify(plan.activities?.find(a => a.type === "quiz")?.payload || {}),
      JSON.stringify(plan.activities?.find(a => a.type === "coding")?.payload || {})
    ]);

    // ✅ Return plan to frontend
    return res.json({
      success: true,
      message: "Today's plan generated",
      plan
    });

  } catch (err) {
    console.error("Schedule /today error:", err?.response?.data || err);
    next(err);
  }
});

router.post("/today/submit", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const { quiz, coding } = req.body; 
    // quiz = [{question, correct: true/false}]
    // coding = [{passedTests, totalTests}]

    // ✅ Score quiz
    const quizCorrect = quiz.filter(q => q.correct).length;
    const quizTotal = quiz.length;

    // ✅ Score coding (simple % success)
    const codingScore = coding.reduce((acc, t) =>
      acc + (t.passedTests / (t.totalTests || 1)), 0
    ) / (coding.length || 1);

    const learningPrefs = await deriveLearningContext(req, req.body || {});

    // ✅ Build BKT events payload
    const bktEvents = [
      ...quiz.map(q => ({
        concept: q.concept || "General",
        correct: q.correct,
        response_time_ms: q.time || 0,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage
      })),
      ...coding.map(c => ({
        concept: c.concept || "General",
        correct: c.passedTests === c.totalTests,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage
      }))
    ];

    // ✅ Send mastery update to ML service
    const mlResp = await axios.post(
      `${ML_SERVICE_URL}/v1/bkt/update`,
      {
        user_id: userId,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage,
        events: bktEvents
      },
      { timeout: 20000 }
    );

    const masteryUpdates = mlResp.data?.updated || [];

    // ✅ Save assessment results in DB
    await query(`
      INSERT INTO user_daily_assessment (
        user_id, plan_date, quiz_correct, quiz_total, coding_score, mastery_updates
      )
      VALUES (?, CURDATE(), ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE 
        quiz_correct = VALUES(quiz_correct),
        quiz_total = VALUES(quiz_total),
        coding_score = VALUES(coding_score),
        mastery_updates = VALUES(mastery_updates)
    `, [
      userId,
      quizCorrect,
      quizTotal,
      codingScore,
      JSON.stringify(masteryUpdates)
    ]);

    await invalidateDailySnapshot(userId, learningPrefs.domain, learningPrefs.programmingLanguage);

    res.json({
      success: true,
      message: "Daily progress submitted",
      quiz: { quizCorrect, quizTotal },
      coding: codingScore,
      masteryUpdates
    });

  } catch (err) {
    console.error("Submit error:", err?.response?.data || err);
    next(err);
  }
});


router.get("/weekly/summary", async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    // ✅ Get weekly mastery history
    const masteryRows = await query(`
      SELECT concept, prior_prob, posterior_prob, created_at
      FROM user_mastery_history
      WHERE user_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
      ORDER BY created_at ASC
    `, [userId]);

    if (!masteryRows.length) {
      return res.json({ success: true, message: "No mastery data yet" });
    }

    // ✅ Analyze mastery improvements
    const conceptStats = {};
    masteryRows.forEach(r => {
      if (!conceptStats[r.concept]) {
        conceptStats[r.concept] = { start: r.prior_prob, end: r.posterior_prob };
      } else {
        conceptStats[r.concept].end = r.posterior_prob;
      }
    });

    const improvements = Object.keys(conceptStats).map(concept => {
      const { start, end } = conceptStats[concept];
      return { concept, start, end, gain: end - start };
    });

    // ✅ Sort by weakness (lowest mastery end)
    const weakConcepts = [...improvements].sort((a, b) => a.end - b.end).slice(0, 3);

    // ✅ Sort by improvement (who improved most)
    const strongImprovements = [...improvements].sort((a, b) => b.gain - a.gain).slice(0, 3);

    // ✅ Recommend next week focus
    const recommendation = {
      focus_topics: weakConcepts.map(w => w.concept),
      tips: [
        "Revise weak areas first 🧠",
        "Practice coding 30–45 min daily 💻",
        "Attempt past quizzes for revision ✅"
      ]
    };

    res.json({
      success: true,
      week_start: new Date(Date.now() - 7*24*3600*1000).toISOString().split("T")[0],
      week_end: new Date().toISOString().split("T")[0],
      mastery_summary: improvements,
      weakest_topics: weakConcepts,
      strongest_growth: strongImprovements,
      recommendation
    });

  } catch (e) {
    console.error("Weekly summary error:", e);
    res.status(500).json({ success: false, error: "Weekly summary failed" });
  }
});


// NEW AI-driven schedule generator (no static modules)
router.post("/generate", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req, req.body || {});
    const rawHorizon = (req.body?.horizon || "daily").toString().toLowerCase();
    const horizon = ["daily", "weekly", "roadmap"].includes(rawHorizon) ? rawHorizon : "daily";

    if (horizon === "roadmap") {
      const roadmap = await requestPlanFromML("roadmap", {
        user_id: userId,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage,
        weeks: req.body?.weeks || 6
      });
      await persistRoadmap({
        userId,
        domain: learningPrefs.domain,
        programmingLanguage: learningPrefs.programmingLanguage,
        roadmap
      });
      return res.json({
        success: true,
        message: "Domain roadmap generated",
        roadmap
      });
    }

    if (horizon === "weekly") {
      const weekly = await requestPlanFromML("weekly", {
        user_id: userId,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage,
        time_availability_minutes: learningPrefs.timeAvailabilityMinutes
      });
      await persistScheduleSnapshot({
        userId,
        horizon: "weekly",
        planDate: weekly.week_start || weekly.weekStart || new Date().toISOString().split("T")[0],
        domain: learningPrefs.domain,
        programmingLanguage: learningPrefs.programmingLanguage,
        plan: weekly
      });
      return res.json({
        success: true,
        message: "Weekly plan generated",
        weekly
      });
    }

    const plan = await requestPlanFromML("daily", {
      user_id: userId,
      domain: learningPrefs.domain,
      programming_language: learningPrefs.programmingLanguage,
      time_availability_minutes: learningPrefs.timeAvailabilityMinutes
    });
    if (!plan) return res.status(500).json({ success: false, error: "Schedule generation failed" });

    await persistScheduleSnapshot({
      userId,
      horizon: "daily",
      planDate: new Date().toISOString().split("T")[0],
      domain: learningPrefs.domain,
      programmingLanguage: learningPrefs.programmingLanguage,
      plan
    });

    const day = plan.day;
    const concepts = plan.concepts || plan.meta?.concepts || [];
    const activities = plan.activities || [];

    for (const a of activities) {
      await query(
        `INSERT INTO schedule (user_id, concept, task_type, task_title, payload, day)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
        [
          userId,
          concepts.join(", "),
          a.type,
          a.title || a.type,
          JSON.stringify(a.payload || a),
          day
        ]
      );
    }

    return res.json({
      success: true,
      message: "Daily schedule generated & saved",
      plan
    });

  } catch (err) {
    console.error("AI schedule error:", err);
    next(err);
  }
});

router.post("/end-day", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const { quiz, coding, reflection } = req.body;
    if (!quiz?.total || quiz.correct === undefined) {
      return res.status(400).json({ success: false, error: "Missing quiz data" });
    }

    const learningPrefs = await deriveLearningContext(req, req.body || {});

    const quizAccuracy = quiz.correct / quiz.total;  // Eg: 14/20 = 0.7
    
    // Average coding score (0 to 1)
    const codingScore = coding?.length 
      ? coding.map(c => c.score).reduce((a,b)=>a+b,0) / coding.length 
      : 0.5; // fallback

    // Calculate mastery update (simple formula)
    const dayMasteryGain = (quizAccuracy * 0.7) + (codingScore * 0.3);

    // Store day performance
    await query(
      `INSERT INTO learning_history 
       (user_id, quiz_total, quiz_correct, coding_score, confidence, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        quiz.total,
        quiz.correct,
        codingScore,
        reflection?.confidence || null,
        reflection?.notes || null,
      ]
    );

    // Send to BKT update API
    const aggEvents = [
      {
        concept: quiz.topic || "Daily Quiz",
        correct: quizAccuracy >= 0.6,
        response_time_ms: 0,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage
      }
    ];
    if (coding?.length) {
      aggEvents.push({
        concept: coding[0]?.concept || "Daily Coding",
        correct: codingScore >= 0.7,
        response_time_ms: 0,
        domain: learningPrefs.domain,
        programming_language: learningPrefs.programmingLanguage
      });
    }
    await axios.post(`${ML_SERVICE_URL}/v1/bkt/update`, {
      user_id: userId,
      domain: learningPrefs.domain,
      programming_language: learningPrefs.programmingLanguage,
      events: aggEvents
    });

    return res.json({
      success: true,
      mastery_gain: dayMasteryGain,
      new_mastery: `Updated in BKT`,
      message: "Progress recorded successfully"
    });

  } catch (err) {
    console.error("Error in /end-day:", err);
    next(err);
  }
});


router.post("/weekly", async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req, req.body || {});
    const forceRefresh = req.body?.refresh === true || req.body?.refresh === "true";
    const { plan, cached } = await resolveWeeklyPlan({
      userId,
      learningPrefs,
      forceRefresh,
      weekStartOverride: req.body?.weekStart
    });

    res.json({
      success: true,
      cached,
      message: cached ? "Weekly plan restored from cache" : "Weekly plan generated",
      weeklyPlan: plan.weeklyPlan || plan.plan || [],
      meta: plan.meta,
      week_start: plan.week_start || plan.weekStart
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Weekly planning failed" });
  }
});

router.get("/weekly", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req);
    const forceRefresh = req.query?.refresh === "true";
    const { plan, cached } = await resolveWeeklyPlan({
      userId,
      learningPrefs,
      forceRefresh,
      weekStartOverride: req.query?.weekStart
    });

    res.json({
      success: true,
      cached,
      weeklyPlan: plan.weeklyPlan || plan.plan || [],
      meta: plan.meta,
      week_start: plan.week_start || plan.weekStart
    });
  } catch (err) {
    next(err);
  }
});

router.get("/roadmap", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req);
    const forceRefresh = req.query?.refresh === "true";
    let roadmapRow = null;

    if (!forceRefresh) {
      roadmapRow = await queryOne(
        `
          SELECT roadmap, updated_at, mastery_targets, time_allocations, notes
          FROM user_domain_roadmaps
          WHERE user_id = ?
            AND domain = ?
            AND (
              (programming_language IS NULL AND ? IS NULL) OR programming_language = ?
            )
        `,
        [userId, learningPrefs.domain, learningPrefs.programmingLanguage, learningPrefs.programmingLanguage]
      );
      if (roadmapRow) {
        return res.json({
          success: true,
          cached: true,
          roadmap: roadmapRow.roadmap ? JSON.parse(roadmapRow.roadmap) : [],
          meta: {
            mastery_targets: roadmapRow.mastery_targets ? JSON.parse(roadmapRow.mastery_targets) : null,
            performance: roadmapRow.time_allocations ? JSON.parse(roadmapRow.time_allocations) : null,
            notes: roadmapRow.notes ? JSON.parse(roadmapRow.notes) : null,
            updated_at: roadmapRow.updated_at
          }
        });
      }
    }

    const roadmap = await requestPlanFromML("roadmap", {
      user_id: userId,
      domain: learningPrefs.domain,
      programming_language: learningPrefs.programmingLanguage,
      weeks: parseInt(req.query?.weeks, 10) || 6
    });
    await persistRoadmap({
      userId,
      domain: learningPrefs.domain,
      programmingLanguage: learningPrefs.programmingLanguage,
      roadmap
    });

    res.json({
      success: true,
      cached: false,
      roadmap: roadmap.roadmap || [],
      meta: roadmap.meta,
      generated_at: roadmap.generated_at
    });
  } catch (err) {
    next(err);
  }
});

router.post("/roadmap", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const learningPrefs = await deriveLearningContext(req, req.body || {});
    const roadmap = await requestPlanFromML("roadmap", {
      user_id: userId,
      domain: learningPrefs.domain,
      programming_language: learningPrefs.programmingLanguage,
      weeks: req.body?.weeks || 6
    });

    await persistRoadmap({
      userId,
      domain: learningPrefs.domain,
      programmingLanguage: learningPrefs.programmingLanguage,
      roadmap
    });

    res.json({
      success: true,
      message: "Roadmap regenerated",
      roadmap
    });
  } catch (err) {
    next(err);
  }
});


router.get("/preferences", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const rows = await query(
      `
        SELECT id, domain, programming_language, time_per_day, availability, goals, updated_at
        FROM user_learning_preferences
        WHERE user_id = ?
        ORDER BY updated_at DESC
      `,
      [userId]
    );

    res.json({
      success: true,
      preferences: rows.map((row) => ({
        id: row.id,
        domain: row.domain,
        programmingLanguage: row.programming_language,
        timePerDay: row.time_per_day,
        availability: row.availability ? JSON.parse(row.availability) : null,
        goals: row.goals ? JSON.parse(row.goals) : null,
        updated_at: row.updated_at
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post("/preferences", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const body = req.body || {};
    const normalizedDomain = normalizeDomain(body.domain || body.track);
    if (!normalizedDomain) {
      return res.status(400).json({ success: false, error: "Domain is required" });
    }
    const normalizedLanguage = normalizeLanguage(body.programmingLanguage || body.language, normalizedDomain);
    const timePerDayRaw = Number(body.timePerDay || body.time_per_day || body.timeAvailabilityMinutes || body.time);
    const safeTime = Number.isNaN(timePerDayRaw) || timePerDayRaw <= 0 ? 90 : timePerDayRaw;

    await query(
      `
        INSERT INTO user_learning_preferences (user_id, domain, programming_language, time_per_day, availability, goals)
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          time_per_day = VALUES(time_per_day),
          availability = VALUES(availability),
          goals = VALUES(goals),
          updated_at = CURRENT_TIMESTAMP
      `,
      [
        userId,
        normalizedDomain,
        normalizedLanguage,
        safeTime,
        body.availability ? JSON.stringify(body.availability) : null,
        body.goals ? JSON.stringify(body.goals) : null
      ]
    );

    const preference = await loadUserLearningPreference(userId, normalizedDomain);

    res.json({
      success: true,
      message: "Learning preference saved",
      preference
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
