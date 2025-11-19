const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const rateLimit = require('express-rate-limit');
const cron = require("node-cron");
const axios = require("axios");
require('dotenv').config();

// ✅ Import DB
const { query } = require("./utils/database");

// Import middleware
const authenticateToken = require('./middleware/auth');
const errorHandler = require('./middleware/errorHandler');

// Import routes
const authRoutes = require('./routes/auth');
const trackRoutes = require('./routes/tracks');
const quizRoutes = require('./routes/quiz');
const attemptRoutes = require('./routes/attempts');
const predictionRoutes = require('./routes/predictions');
const scheduleRoutes = require('./routes/schedule');
const taskRoutes = require('./routes/tasks');
const tutorRoutes = require('./routes/tutor');
const codeRoutes = require('./routes/code');
const mlRoutes = require('./routes/ml');
const recommendationRoutes = require('./routes/recommendations');

const app = express();
const PORT = process.env.PORT || 3000;

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false
});


app.use(helmet());
app.use(cors({
  origin:  ' http://localhost:8080',
  credentials: true
}));
app.use(morgan('dev'));
app.use(limiter);
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});


app.use('/auth', authRoutes);


app.use(authenticateToken);


app.use('/tracks', trackRoutes);
app.use('/quiz', quizRoutes);
app.use('/attempts', attemptRoutes);
app.use('/predictions', predictionRoutes);
app.use('/schedule', scheduleRoutes);
app.use('/tasks', taskRoutes);
app.use('/tutor', tutorRoutes);
app.use('/code', codeRoutes);
app.use('/ml', mlRoutes);
app.use('/recommendations', recommendationRoutes);
const scheduleWeekRoutes = require("./routes/schedule_week");
app.use("/schedule-week", scheduleWeekRoutes);
const assessmentRoutes = require('./routes/assessments');
app.use('/assessments', assessmentRoutes);
app.use('/progress', require('./routes/progress'));




app.use(errorHandler);
app.use('*', (_, res) => res.status(404).json({ error: "Route not found" }));

// Server start
app.listen(PORT, () => {
  console.log(`✅ Backend running on port ${PORT}`);
});

// Daily Cron (Midnight)
cron.schedule("0 0 * * *", async () => {
  console.log("⏰ Auto schedule cron started...");

  try {
    const users = await query(
      `SELECT user_id FROM user_tracks WHERE active = 1 GROUP BY user_id`
    );

    for (const u of users) {
      await axios.get(`${process.env.BACKEND_URL || "http://localhost:3000"}/schedule/today`, {
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET_TOKEN}` }
      });
      console.log(`✅ Plan generated for user ${u.user_id}`);
    }
  } catch (err) {
    console.error("❌ Cron error:", err);
  }
});

module.exports = app;
