const express = require('express');
const axios = require('axios');
const { query, queryOne } = require('../utils/database');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Supported languages for Judge0
const SUPPORTED_LANGUAGES = {
  'python': { id: 71, name: 'Python (3.8.1)' },
  'javascript': { id: 63, name: 'JavaScript (Node.js 12.14.0)' },
  'java': { id: 62, name: 'Java (OpenJDK 13.0.1)' },
  'cpp': { id: 54, name: 'C++ (GCC 9.2.0)' },
  'c': { id: 50, name: 'C (GCC 9.2.0)' }
};

// Submit code for execution
router.post('/submit', [
  body('user_id').optional().isInt({ min: 1 }),
  body('task_id').isInt({ min: 1 }).withMessage('Valid task ID required'),
  body('language').isIn(Object.keys(SUPPORTED_LANGUAGES)).withMessage('Unsupported language'),
  body('source_code').isLength({ min: 1 }).withMessage('Source code is required'),
  body('stdin').optional().isString(),
  body('expected_output').optional().isString()
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      task_id,
      language,
      source_code,
      stdin = '',
      expected_output = ''
    } = req.body;

    const userId = req.body.user_id || req.user.userId;

    // Verify task exists
    const task = await queryOne('SELECT id, title FROM tasks WHERE id = ?', [task_id]);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Get language configuration
    const langConfig = SUPPORTED_LANGUAGES[language];

    try {
      // Submit to Judge0
      const judge0Response = await submitToJudge0(source_code, langConfig.id, stdin);

      if (!judge0Response.success) {
        return res.status(500).json({ 
          error: 'Code execution service unavailable',
          details: judge0Response.error 
        });
      }

      // Store submission
      const submissionId = await query(`
        INSERT INTO submissions (user_id, task_id, language, source_code, stdin, expected_output, judge0_token)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [userId, task_id, language, source_code, stdin, expected_output, judge0Response.token]);

      res.status(201).json({
        submission_id: submissionId,
        judge0_token: judge0Response.token,
        message: 'Code submitted for execution',
        status: 'processing'
      });

    } catch (error) {
      console.error('Judge0 submission error:', error);
      res.status(500).json({ error: 'Failed to submit code for execution' });
    }

  } catch (error) {
    next(error);
  }
});

// Get submission result
router.get('/result/:submissionId', async (req, res, next) => {
  try {
    const submissionId = parseInt(req.params.submissionId);

    // Get submission details
    const submission = await queryOne(`
      SELECT s.*, t.title as task_title, t.expected_output as task_expected_output
      FROM submissions s
      JOIN tasks t ON s.task_id = t.id
      WHERE s.id = ? AND s.user_id = ?
    `, [submissionId, req.user.userId]);

    if (!submission) {
      return res.status(404).json({ error: 'Submission not found' });
    }

    // If we don't have execution results yet, fetch from Judge0
    if (submission.judge0_token && !submission.actual_output) {
      try {
        const judge0Result = await getJudge0Result(submission.judge0_token);

        if (judge0Result.success) {
          // Update submission with results
          await query(`
            UPDATE submissions 
            SET actual_output = ?, exec_time = ?, exec_memory = ?, exec_status = ?, 
                compile_output = ?, exec_stderr = ?
            WHERE id = ?
          `, [
            judge0Result.stdout || '',
            judge0Result.time || 0,
            judge0Result.memory || 0,
            judge0Result.status?.description || '',
            judge0Result.compile_output || '',
            judge0Result.stderr || '',
            submissionId
          ]);

          // Evaluate the code if execution completed
          if (judge0Result.status?.id === 3) { // Accepted status
            const evaluation = await evaluateCode(
              submission.source_code,
              judge0Result.stdout || '',
              submission.expected_output || submission.task_expected_output
            );

            await query(`
              UPDATE submissions SET score = ?, feedback = ? WHERE id = ?
            `, [evaluation.score, evaluation.feedback, submissionId]);

            submission.score = evaluation.score;
            submission.feedback = evaluation.feedback;
            // After evaluation, update BKT mastery based on coding performance
            try {
              const correctnessPercent = submission.score; // score out of 100
              const correct = correctnessPercent >= 70; // threshold: 70% = mastered

              await axios.post(`${process.env.ML_SERVICE_URL || 'http://localhost:8000'}/v1/bkt/update`, {
                user_id: req.user.userId,
                events: [
                  {
                    concept: submission.task_title,      // You may want `concept_name` instead
                    correct,
                    response_time_ms: submission.exec_time * 1000 || 0,
                    hint_used: false,
                    attempt_no: 1,
                    params: {
                      p_learn: correct ? 0.2 : 0.1,  // faster learning if correct
                      slip: 0.08,
                      guess: 0.10
                    }
                  }
                ]
              });
            } catch (err) {
              console.error("BKT update failed after coding task:", err.message);
            }
          }

          // Update submission object
          Object.assign(submission, {
            actual_output: judge0Result.stdout || '',
            exec_time: judge0Result.time || 0,
            exec_memory: judge0Result.memory || 0,
            exec_status: judge0Result.status?.description || '',
            compile_output: judge0Result.compile_output || '',
            exec_stderr: judge0Result.stderr || ''
          });
        }
      } catch (judge0Error) {
        console.error('Error fetching Judge0 result:', judge0Error);
      }
    }

    res.json({ submission });

  } catch (error) {
    next(error);
  }
});

// Evaluate code submission
router.post('/evaluate', [
  body('language').isIn(Object.keys(SUPPORTED_LANGUAGES)).withMessage('Unsupported language'),
  body('source_code').isLength({ min: 1 }).withMessage('Source code is required'),
  body('expected_output').isString().withMessage('Expected output is required'),
  body('actual_output').isString().withMessage('Actual output is required')
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { language, source_code, expected_output, actual_output } = req.body;

    const evaluation = await evaluateCode(source_code, actual_output, expected_output);

    res.json({
      evaluation: evaluation,
      language: language
    });

  } catch (error) {
    next(error);
  }
});

// Get user's submission history
router.get('/submissions/:userId', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId);
    const { limit = 20, offset = 0, task_id } = req.query;

    if (userId !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    let sql = `
      SELECT 
        s.id,
        s.task_id,
        t.title as task_title,
        s.language,
        s.score,
        s.exec_status,
        s.created_at
      FROM submissions s
      JOIN tasks t ON s.task_id = t.id
      WHERE s.user_id = ?
    `;
    let params = [userId];

    if (task_id) {
      sql += ' AND s.task_id = ?';
      params.push(task_id);
    }

    sql += ' ORDER BY s.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const submissions = await query(sql, params);

    res.json({ submissions });

  } catch (error) {
    next(error);
  }
});

// Judge0 API functions
async function submitToJudge0(sourceCode, languageId, stdin = '') {
  try {
    const judge0Url = process.env.JUDGE0_RAPIDAPI_KEY 
      ? process.env.JUDGE0_API_URL 
      : process.env.JUDGE0_SELF_HOSTED_URL || 'http://localhost:2358';

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };

    if (process.env.JUDGE0_RAPIDAPI_KEY) {
      headers['X-RapidAPI-Host'] = process.env.JUDGE0_RAPIDAPI_HOST;
      headers['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY;
    }

    const response = await axios.post(`${judge0Url}/submissions?wait=false`, {
      source_code: Buffer.from(sourceCode).toString('base64'),
      language_id: languageId,
      stdin: stdin ? Buffer.from(stdin).toString('base64') : '',
      base64_encoded: true
    }, {
      headers,
      timeout: 30000
    });

    if (response.data && response.data.token) {
      return {
        success: true,
        token: response.data.token
      };
    } else {
      return {
        success: false,
        error: 'Invalid response from Judge0'
      };
    }

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function getJudge0Result(token) {
  try {
    const judge0Url = process.env.JUDGE0_RAPIDAPI_KEY 
      ? process.env.JUDGE0_API_URL 
      : process.env.JUDGE0_SELF_HOSTED_URL || 'http://localhost:2358';

    const headers = {
      'Accept': 'application/json'
    };

    if (process.env.JUDGE0_RAPIDAPI_KEY) {
      headers['X-RapidAPI-Host'] = process.env.JUDGE0_RAPIDAPI_HOST;
      headers['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY;
    }

    const response = await axios.get(`${judge0Url}/submissions/${token}?base64_encoded=true`, {
      headers,
      timeout: 10000
    });

    if (response.data) {
      // Decode base64 encoded outputs
      const result = {
        ...response.data,
        stdout: response.data.stdout ? Buffer.from(response.data.stdout, 'base64').toString('utf-8') : null,
        stderr: response.data.stderr ? Buffer.from(response.data.stderr, 'base64').toString('utf-8') : null,
        compile_output: response.data.compile_output ? Buffer.from(response.data.compile_output, 'base64').toString('utf-8') : null
      };

      return {
        success: true,
        ...result
      };
    }

    return {
      success: false,
      error: 'Invalid response from Judge0'
    };

  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function evaluateCode(sourceCode, actualOutput, expectedOutput) {
  // Simple evaluation logic (can be enhanced with ML service)
  const actual = (actualOutput || '').trim();
  const expected = (expectedOutput || '').trim();

  let correctness = 0;
  let efficiency = 0.7; // Default efficiency score
  let readability = 0.6; // Default readability score

  // Check correctness
  if (actual === expected) {
    correctness = 1.0;
  } else if (actual.toLowerCase() === expected.toLowerCase()) {
    correctness = 0.9; // Close match with case difference
  } else {
    // Partial match scoring
    const similarity = calculateStringSimilarity(actual, expected);
    correctness = Math.max(0, similarity - 0.3); // Some threshold
  }

  // Basic code quality checks
  const codeLength = sourceCode.length;
  if (codeLength < 50) {
    efficiency += 0.1; // Bonus for concise code
  } else if (codeLength > 500) {
    efficiency -= 0.1; // Penalty for very long code
  }

  // Check for good practices (basic)
  if (sourceCode.includes('//') || sourceCode.includes('#')) {
    readability += 0.1; // Bonus for comments
  }

  // Overall score
  const overallScore = Math.round((correctness * 0.6 + efficiency * 0.3 + readability * 0.1) * 100);

  // Generate feedback
  let feedback = '';
  if (correctness >= 0.9) {
    feedback = 'Excellent! Your solution produces the correct output.';
  } else if (correctness >= 0.7) {
    feedback = 'Good attempt! Your output is close but needs some adjustments.';
  } else if (correctness >= 0.4) {
    feedback = 'Your solution has the right idea but needs significant corrections.';
  } else {
    feedback = 'The output doesn\'t match expectations. Review the problem requirements.';
  }

  if (efficiency < 0.6) {
    feedback += ' Consider optimizing your code for better performance.';
  }

  if (readability < 0.6) {
    feedback += ' Adding comments and improving code structure would help readability.';
  }

  return {
    correctness: Math.round(correctness * 100) / 100,
    efficiency: Math.round(efficiency * 100) / 100,
    readability: Math.round(readability * 100) / 100,
    overall_score: overallScore,
    feedback: feedback
  };
}

function calculateStringSimilarity(str1, str2) {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix = Array(len1 + 1).fill().map(() => Array(len2 + 1).fill(0));

  for (let i = 0; i <= len1; i++) matrix[i][0] = i;
  for (let j = 0; j <= len2; j++) matrix[0][j] = j;

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  const maxLen = Math.max(len1, len2);
  return maxLen === 0 ? 1 : (maxLen - matrix[len1][len2]) / maxLen;
}

module.exports = router;
