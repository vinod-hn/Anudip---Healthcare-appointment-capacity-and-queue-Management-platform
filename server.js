const { createApp } = require("./backend/app");

const port = Number(process.env.PORT) || 3000;
const app = createApp();
const server = app.listen(port, "127.0.0.1", () => {
  console.log(`Healthcare+ is running at http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
