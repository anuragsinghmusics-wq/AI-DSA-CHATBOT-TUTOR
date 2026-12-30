import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { ragService } from './services/rag.service.js';
import { errorHandler } from './middleware/errorHandler.js';
import { logger } from './utils/logger.js';
import authRoutes from './routes/auth.routes.js';
import chatRoutes from './routes/chat.routes.js';
import problemRoutes from './routes/problem.routes.js';
import runRoutes from './routes/run.routes.js';
import submissionRoutes from './routes/submission.routes.js';
import userRoutes from './routes/user.routes.js';

const app = express();

// ---- Security Headers ----
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  next();
});

// ---- CORS Allowlist (never reflect arbitrary origins with credentials) ----
const allowedOrigins = new Set(
  env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);
if (env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:3000');
  allowedOrigins.add('http://127.0.0.1:3000');
}

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser / same-origin requests without an Origin header
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/+$/, '');
    if (allowedOrigins.has(normalized)) {
      return callback(null, true);
    }
    logger.warn('Blocked CORS request from disallowed origin', { origin });
    return callback(null, false);
  },
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));

// ---- Home & Health Check ----
app.get('/', (_req, res) => {
  res.json({
    name: 'Deebug Chatbot API',
    status: 'online',
    health: '/health',
    endpoints: {
      auth: '/api/auth',
      chat: '/api/chat',
      problems: '/api/problems',
      run: '/api/run',
      submissions: '/api/submissions',
      user: '/api/user',
    },
  });
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ---- API Routes ----
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/problems', problemRoutes);
app.use('/api/run', runRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/user', userRoutes);

// ---- Error Handler ----
app.use(errorHandler);

// ---- Start Server ----
async function start() {
  try {
    // Start HTTP server immediately — don't block on HuggingFace/RAG model load
    app.listen(env.PORT, () => {
      logger.info(`🚀 Deebug API running on port ${env.PORT}`);
      logger.info(`📋 Environment: ${env.NODE_ENV}`);
      logger.info('🤖 AI Engine: Gemini 2.5 Flash (via Google GenAI)');
      logger.info('🔍 Safety: Regex filter + Heuristic detector + Judge LLM');
    });

    // Initialize RAG Service in the background (non-blocking)
    // HuggingFace transformer model load can take 3-10s — no reason to delay server startup
    ragService.init().then(() => {
      logger.info('✅ RAG Service initialized in background');
    }).catch((err) => {
      logger.warn('⚠️ RAG Service failed to initialize — chat will have reduced context', { error: err });
    });

  } catch (error) {
    logger.error('Failed to start server', { error });
    process.exit(1);
  }
}

start();
