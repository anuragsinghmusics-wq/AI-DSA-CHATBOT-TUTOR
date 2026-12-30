import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const defaultDbUrl = process.env.DATA_DIR
  ? `file:${path.join(process.env.DATA_DIR, 'dev.db')}`
  : (process.env.DATABASE_URL || 'file:./dev.db');

const envSchema = z.object({
  PORT: z.string().default('3001').transform(Number),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().default(defaultDbUrl),

  // Gemini — primary LLM provider (set via backend/.env)
  GEMINI_API_KEY: z.string().default(''),
  OPENROUTER_API_KEY: z.string().optional(),

  // Legacy / unused keys — kept optional so the app doesn't crash if they're present
  GROQ_API_KEY: z.string().optional(),

  RATE_LIMIT_WINDOW_MS: z.string().default('60000').transform(Number),
  RATE_LIMIT_MAX_REQUESTS: z.string().default('30').transform(Number),

  // Demo login button — enabled by default in development/test, disabled in production
  ENABLE_DEMO_LOGIN: z.enum(['true', 'false']).optional(),

  // Self-hosted Docker Piston API
  PISTON_URL: z.string().default('http://localhost:2000'),
  PISTON_TIMEOUT_MS: z.string().default('20000').transform(Number),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
