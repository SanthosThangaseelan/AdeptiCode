// backend/utils/database.js
const mysql = require('mysql2/promise');

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'adaptive_learning_platform',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4_general_ci',
};

// Create connection pool
const pool = mysql.createPool(dbConfig);

// Test database connection with retry logic
async function testConnection(retries = 5, delay = 3000) {
  for (let i = 0; i < retries; i++) {
    try {
      const connection = await pool.getConnection();
      console.log('✅ Database connected successfully');
      connection.release();
      return;
    } catch (error) {
      console.error(`⚠️ Database connection failed (Attempt ${i + 1}/${retries}): ${error.message}`);
      if (i < retries - 1) await new Promise(res => setTimeout(res, delay));
    }
  }
  console.error('❌ Could not connect to the database after multiple attempts. Exiting...');
  process.exit(1);
}

// Execute query
async function query(sql, params = []) {
  try {
    const [rows] = await pool.execute(sql, params);
    return rows;
  } catch (error) {
    console.error(`❌ SQL Error: ${error.code || error.message}\nQuery: ${sql}\nParams: ${JSON.stringify(params)}`);
    throw error;
  }
}

// Fetch single record
async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('🛑 Closing MySQL pool...');
  await pool.end();
  process.exit(0);
});

module.exports = {
  pool,
  query,
  queryOne,
  testConnection,
};
