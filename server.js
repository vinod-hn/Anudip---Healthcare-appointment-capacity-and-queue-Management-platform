const { createApp } = require("./backend/app");

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const app = createApp({
  databasePath: process.env.DATABASE_PATH || undefined,
});

const server = app.listen(port, host, () => {
  console.log(`Healthcare+ is running at http://${host}:${port}`);
});

function shutdown() {
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
