import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import accountsRoutes from './routes/accounts.js';
import locationsRoutes from './routes/locations.js';
import reviewsRoutes from './routes/reviews.js';
import performanceRoutes from './routes/performance.js';
import categoriesRoutes, { batchGetRouter as categoriesBatchGetRoutes } from './routes/categories.js';
import attributesRoutes from './routes/attributes.js';
import mediaRoutes from './routes/media.js';
import postsRoutes from './routes/posts.js';
import verificationRoutes from './routes/verification.js';
import { exchangeFixtureToken, requireFixtureToken, requireLocalFixtureClient } from './routes/fixture-auth.js';
import notificationsRoutes from './routes/notifications.js';

dotenv.config();

export function createMockApp({ fixtureCredentials = false } = {}) {
  if (fixtureCredentials && process.env.NODE_ENV === 'production') {
    throw new Error('Fixture credential mode is disabled in production.');
  }
  const app = express();

  if (fixtureCredentials) app.use(requireLocalFixtureClient);
  app.use(cors(fixtureCredentials ? { origin: true } : {}));
  app.use(express.json());

  // Request logging middleware
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });

  if (fixtureCredentials) {
    app.post('/token', express.urlencoded({ extended: false, limit: '4kb' }), exchangeFixtureToken);
    app.use('/v1', requireFixtureToken);
  }

  // Account Management API
  app.use('/v1/accounts', accountsRoutes);

  // Notifications API (nested under accounts)
  app.use('/v1/accounts', notificationsRoutes);

  // Business Performance API (must be before locationsRoutes so the :fetchMultiDailyMetricsTimeSeries
  // regex matches before the generic /locations/:locationId route)
  app.use('/v1', performanceRoutes);

  // Business Information API (locations, reviews, media, posts)
  app.use('/v1', locationsRoutes);
  app.use('/v1', reviewsRoutes);
  app.use('/v1', mediaRoutes);
  app.use('/v1', postsRoutes);

  // Categories API
  app.use('/v1/categories', categoriesRoutes);
  app.use('/v1', categoriesBatchGetRoutes);

  // Attributes API
  app.use('/v1', attributesRoutes);

  // Verification API
  app.use('/v1', verificationRoutes);

  // Catch-all for undefined routes
  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 404,
        message: "API endpoint not found on the mock server.",
        status: "NOT_FOUND"
      }
    });
  });
  return app;
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
const fixtureCredentials = Boolean(isMainModule && process.argv.slice(2).includes('--onboarding'));
export const app = createMockApp({ fixtureCredentials });

if (isMainModule) {
  const host = fixtureCredentials ? '127.0.0.1' : process.env.MOCK_BIND_HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 8080);
  const server = app.listen(port, host, () => {
    console.log(`Mock Google Business Profile API listening on ${host}:${server.address().port}`);
  });
}
