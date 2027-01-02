import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { createApiApp } from './server/apiApp.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        },
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        },
      })
    );
    app.get('/assets/*', (_req: Request, res: Response) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(404).type('text/plain').send('Asset not found');
    });
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.disable('x-powered-by');
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusLedger server running on http://0.0.0.0:${PORT}`);
  });

  // Protect against Slowloris and idle connection exhaustion
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 65_000;
  server.maxHeadersCount = 60;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
