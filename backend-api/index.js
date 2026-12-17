require('dotenv').config();
const { initObservability, shutdownObservability } = require('./src/instrumentation');
initObservability();
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const mongoose = require('mongoose');
const axios = require('axios');
const connectDB = require('./src/config/db');
const { connection } = require('./src/config/redis');
const upload = require('./src/config/upload');
const errorHandler = require('./src/middleware/errorHandler');

const authRoutes = require('./src/routes/auth');
const profileRoutes = require('./src/routes/profile');
const opportunityRoutes = require('./src/routes/opportunities');
const skillRoutes = require('./src/routes/skills');
const evidenceRoutes = require('./src/routes/evidence');
const dashboardRoutes = require('./src/routes/dashboard');
const githubRoutes = require('./src/routes/github');
const readinessRoutes = require('./src/routes/readiness');
const notificationRoutes = require('./src/routes/notifications');
const emailRoutes = require('./src/routes/email');
const assessmentRoutes = require('./src/routes/assessments');
const interviewRoutes = require('./src/routes/interviews');
const intelligenceRoutes = require('./src/routes/intelligence');
const auth = require('./src/middleware/auth');
const http = require('http');
const { initSocketServer } = require('./src/services/socketService');
const { attachGeminiLiveWebSocket } = require('./src/services/geminiLiveService');

const app = express();
const server = http.createServer(app);
const port = process.env.PORT || 3000;

initSocketServer(server);
attachGeminiLiveWebSocket(server);

// Connect to MongoDB
connectDB();

// Initialize Workers
require('./src/services/processingWorker');

// Middleware
app.use(cors());
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(morgan('dev'));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/opportunities', opportunityRoutes);
app.use('/api/skills', skillRoutes);
app.use('/api/evidence', evidenceRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/github', githubRoutes);
app.use('/api/readiness', readinessRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/interviews', interviewRoutes);
app.use('/api/intelligence', intelligenceRoutes);

app.get('/health', async (req, res) => {
  const mongoStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  const mongoStatus = mongoStates[mongoose.connection.readyState] || 'unknown';

  const mlBaseUrl = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');
  let mlServiceStatus = 'unreachable';
  try {
    const mlRes = await axios.get(`${mlBaseUrl}/health`, { timeout: 1500 });
    if (mlRes.status >= 200 && mlRes.status < 300) {
      mlServiceStatus = 'ok';
    }
  } catch {}

  res.json({
    status: 'ok',
    service: 'CareerLens API',
    mongoStatus,
    redisStatus: connection.status,
    mlServiceStatus,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Protected route example
app.get('/api/user/profile', auth, (req, res) => {
  res.json({ message: 'This is a protected route', user: req.user });
});

// Test upload route
app.post('/upload', upload.single('document'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  res.json({ message: 'File uploaded successfully', file: req.file });
});

// Structured Error Handler
app.use(errorHandler);

server.listen(port, () => {
  console.log(`Backend API running on port ${port}`);
});

let shuttingDown = false;
const handleShutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  await shutdownObservability();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};

process.once('SIGTERM', handleShutdown);
process.once('SIGINT', handleShutdown);
