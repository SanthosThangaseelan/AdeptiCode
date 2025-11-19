const { queryOne } = require('./database');

const DOMAIN_FALLBACK = 'web_development';
const DOMAIN_ALIASES = {
  webdev: 'web_development',
  'web-development': 'web_development',
  web: 'web_development',
  datasci: 'data_science',
  'data-science': 'data_science',
  data_science: 'data_science',
  network: 'network_engineering',
  'network-engineering': 'network_engineering',
  ai: 'ai_ml',
  'ai-ml': 'ai_ml',
  aiml: 'ai_ml',
  cs: 'cs_fundamentals',
  fundamentals: 'cs_fundamentals'
};

const SUPPORTED_LANGUAGES = ['python', 'java', 'c', 'c++'];

function normalizeDomain(value) {
  if (!value) return DOMAIN_FALLBACK;
  const slug = value.toString().trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (DOMAIN_ALIASES[slug]) return DOMAIN_ALIASES[slug];
  if (slug.includes('data')) return 'data_science';
  if (slug.includes('network')) return 'network_engineering';
  if (slug.includes('ai')) return 'ai_ml';
  if (slug.includes('fundamental') || slug.includes('cs')) return 'cs_fundamentals';
  return DOMAIN_FALLBACK;
}

function normalizeLanguage(value, domain = DOMAIN_FALLBACK) {
  if (!value) {
    return domain === 'web_development' ? 'Python' : 'Python';
  }
  const slug = value.toString().trim().toLowerCase();
  if (slug.includes('c++')) return 'C++';
  if (slug === 'c' || slug.includes(' c')) return 'C';
  if (slug.includes('java')) return 'Java';
  if (slug.includes('python') || slug === 'py') return 'Python';
  return 'Python';
}

function resolveLearningContext(req, overrides = {}) {
  const source = { ...(req.query || {}), ...(req.body || {}), ...overrides };
  const domain = normalizeDomain(
    source.domain || source.track || req.user?.preferred_domain
  );
  const requestedLanguage = normalizeLanguage(
    source.programmingLanguage || source.language || req.user?.preferred_language,
    domain
  );
  const programmingLanguage = SUPPORTED_LANGUAGES.includes(requestedLanguage.toLowerCase())
    ? requestedLanguage
    : 'Python';
  const timeInput = source.timeAvailabilityMinutes || source.time || req.user?.time_per_day;
  const timeAvailabilityMinutes = Number(timeInput) > 0 ? Number(timeInput) : 90;
  return { domain, programmingLanguage, timeAvailabilityMinutes };
}

async function loadUserLearningPreference(userId, domainHint) {
  if (!userId) return null;
  const params = [userId];
  let sql = `
    SELECT domain, programming_language, time_per_day
    FROM user_learning_preferences
    WHERE user_id = ?
  `;
  if (domainHint) {
    sql += " AND domain = ?";
    params.push(normalizeDomain(domainHint));
  }
  sql += " ORDER BY updated_at DESC LIMIT 1";
  return queryOne(sql, params);
}

function hasInputForKeys(req, keys) {
  const body = req.body || {};
  const query = req.query || {};
  return keys.some((key) => body[key] !== undefined && body[key] !== null)
    || keys.some((key) => query[key] !== undefined && query[key] !== null);
}

function buildPreferenceOverrides(req, preferenceRow) {
  if (!preferenceRow) return {};
  const overrides = {};
  if (!hasInputForKeys(req, ["domain", "track"])) {
    overrides.domain = preferenceRow.domain;
  }
  if (!hasInputForKeys(req, ["programmingLanguage", "language"])) {
    overrides.programmingLanguage = preferenceRow.programming_language;
  }
  if (!hasInputForKeys(req, ["timeAvailabilityMinutes", "time"])) {
    overrides.timeAvailabilityMinutes = preferenceRow.time_per_day;
  }
  return overrides;
}

async function deriveLearningContext(req, overrides = {}) {
  const userId = req.user?.userId;
  const body = req.body || {};
  const domainHint = overrides.domain || body.domain || body.track || req.query?.domain || req.query?.track;
  const storedPref = userId ? await loadUserLearningPreference(userId, domainHint) : null;
  const fallback = buildPreferenceOverrides(req, storedPref);
  return resolveLearningContext(req, { ...fallback, ...overrides });
}

module.exports = {
  DOMAIN_FALLBACK,
  DOMAIN_ALIASES,
  SUPPORTED_LANGUAGES,
  normalizeDomain,
  normalizeLanguage,
  resolveLearningContext,
  deriveLearningContext,
};

