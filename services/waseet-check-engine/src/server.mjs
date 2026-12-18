import http from "node:http";
import handler from "../api/index.mjs";

const port = Number(process.env.PORT ?? 8788);
const server = http.createServer((request, response) => {
  Promise.resolve(handler(request, response)).catch((error) => {
    if (!response.headersSent) response.writeHead(500, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "internal_error", message: error.message }));
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Waseet Check staging server listening on http://127.0.0.1:${port}`);
});
