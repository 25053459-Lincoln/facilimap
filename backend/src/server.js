import { createApp } from './app.js';
import { loadEnvironment } from './config.js';
import { openDatabase } from './database.js';

let database;

try {
  const config = loadEnvironment();
  try { database = openDatabase(config.databasePath); }
  catch { throw new Error('Cannot open seeded database. Check DB_PATH and run the T13 seed command first.'); }
  const server = createApp(config, { database }).listen(config.port, () => {
    console.log(`FaciliMap API listening on port ${config.port}`);
    console.log(`Health check: http://localhost:${config.port}/api/health`);
  });

  server.on('error', (error) => {
    console.error(`Unable to start API (${error.code ?? 'unknown error'}). Check PORT and try again.`);
    database.close();
    process.exitCode = 1;
  });

  function shutdown() {
    server.close(() => { database.close(); process.exit(0); });
    setTimeout(() => process.exit(1), 5000).unref();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  database?.close();
  console.error(`Configuration error: ${error.message}`);
  process.exitCode = 1;
}
