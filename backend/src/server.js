require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { query } = require('./config/db');
const { assertJwtConfigured } = require('./utils/jwt');
const { checkEnv } = require('./config/checkEnv');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const memberRoutes = require('./routes/memberRoutes');
const contributionRoutes = require('./routes/contributionRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const loanRoutes = require('./routes/loanRoutes');
const cashRoutes = require('./routes/cashRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const reportRoutes = require('./routes/reportRoutes');
const auditRoutes = require('./routes/auditRoutes');
const receiptRoutes = require('./routes/receiptRoutes');
const statementRoutes = require('./routes/statementRoutes');
const cycleRoutes = require('./routes/cycleRoutes');
const systemRoutes = require('./routes/systemRoutes');
const aboutRoutes = require('./routes/aboutRoutes');
const paymentAccountRoutes = require('./routes/paymentAccountRoutes');
const { startContributionJob } = require('./jobs/contributionJob');
const { startLoanJob } = require('./jobs/loanJob');

// Stop immediately if the token secret is missing, or (in production) if any setting is unsafe
assertJwtConfigured();
checkEnv();

const app = express();
const PORT = process.env.PORT || 5000;

// Render sits behind a proxy
app.set('trust proxy', 1);

// FRONTEND_URL can hold several addresses separated by commas
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((url) => url.trim())
  .filter(Boolean);

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow listed websites, and tools without an origin (Postman, curl)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    // The website is on a different address, so the browser may only read the downloaded
    // file's name (Content-Disposition) when it is listed here.
    exposedHeaders: ['Content-Disposition'],
  })
);

// Financial data must never be kept by browser or proxy caches.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Before express.json(): these routes read their own, larger body (a QR image) after the Admin check.
app.use('/api/payment-accounts', paymentAccountRoutes);
app.use(express.json());

// Health checks
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', app: 'LoveBank API', time: new Date().toISOString() });
});

app.get('/api/health/db', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT NOW() AS server_time, current_database() AS database'
    );
    res.json({ status: 'ok', ...result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Feature routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/contributions', contributionRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/cash', cashRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/statements', statementRoutes);
app.use('/api/cycles', cycleRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/about', aboutRoutes);

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`LoveBank API running on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  startContributionJob();
  startLoanJob();
});
