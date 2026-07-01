import dotenv from 'dotenv';

dotenv.config();

const { createApp } = require('./app') as typeof import('./app');
const db = require('./utils/db').default as typeof import('./utils/db').default;
const {
  startWebGLProcessingWorker,
  stopWebGLProcessingWorker,
} = require('./utils/webglProcessor') as typeof import('./utils/webglProcessor');

const app = createApp();
const PORT = process.env.PORT || 3001;

const server = app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  startWebGLProcessingWorker();
});

let shuttingDown = false;

const closeServer = () =>
  new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (err) {
        reject(err);
        return;
      }

      resolve();
    });
  });

const shutdown = async (signal: NodeJS.Signals) => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully`);

  try {
    await closeServer();
    stopWebGLProcessingWorker();
    await db.close();
    process.exit(0);
  } catch (err) {
    console.error('Graceful shutdown failed:', err);
    try {
      await db.close();
    } catch (dbCloseError) {
      console.error('Failed to close database pool:', dbCloseError);
    }
    process.exit(1);
  }
};

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
