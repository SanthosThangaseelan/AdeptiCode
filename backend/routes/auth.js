const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken'); // ✅ Added import
const { body, validationResult } = require('express-validator');
const { query, queryOne } = require('../utils/database');
const authenticateToken = require('../middleware/auth');

const router = express.Router();

// Validation middleware
const validateSignup = [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('domain').optional().isIn(['webdev', 'python', 'algorithms', 'ml']).withMessage('Invalid domain')
];

const validateLogin = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').notEmpty().withMessage('Password is required')
];

// ✅ Signup
router.post('/signup', validateSignup, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, email, password, domain = 'webdev' } = req.body;
    const existingUser = await queryOne('SELECT id FROM users WHERE email = ?', [email]);

    if (existingUser) return res.status(409).json({ error: 'Email already used' });

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await query(
      'INSERT INTO users (name, email, password_hash, domain) VALUES (?, ?, ?, ?)',
      [name, email, passwordHash, domain]
    );

    const userId = result.insertId;

    const token = jwt.sign(
      { userId, email, name, domain },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      message: 'Signup successful',
      token,
      user: { id: userId, name, email, domain }
    });

  } catch (error) {
    next(error);
  }
});

// ✅ Login
router.post('/login', validateLogin, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { email, password } = req.body;
    const user = await queryOne(
      'SELECT id, name, email, password_hash, domain FROM users WHERE email = ?',
      [email]
    );

    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { userId: user.id, email: user.email, name: user.name, domain: user.domain },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, name: user.name, email: user.email, domain: user.domain }
    });

  } catch (error) {
    next(error);
  }
});

// ✅ Profile
router.get('/profile', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.userId;

    const user = await queryOne(
      'SELECT id, name, email, domain, created_at FROM users WHERE id = ?', // ✅ Removed role
      [userId]
    );

    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    res.json({ success: true, user });

  } catch (error) {
    next(error);
  }
});

module.exports = router;
