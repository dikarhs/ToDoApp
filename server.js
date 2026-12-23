const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "todos.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, "[]", "utf8");
  }
}

function readTodos() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeTodos(todos) {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(todos, null, 2), "utf8");
}

function parseDueDate(value) {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { ok: false };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { ok: false };
  }
  return { ok: true, value: trimmed };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function serveStatic(res, reqPath) {
  const safePath = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
  const fullPath = path.resolve(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== PUBLIC_DIR) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname === "/api/todos" && req.method === "GET") {
    return sendJson(res, 200, readTodos());
  }

  if (pathname === "/api/todos" && req.method === "POST") {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || "{}");
      const title = typeof body.title === "string" ? body.title.trim() : "";

      if (!title) {
        return sendJson(res, 400, { error: "Task title is required." });
      }

      const parsedDueDate = parseDueDate(body.dueDate);
      if (!parsedDueDate.ok) {
        return sendJson(res, 400, { error: "Due date must be a valid YYYY-MM-DD date." });
      }
      if (!parsedDueDate.value) {
        return sendJson(res, 400, { error: "Due date is required." });
      }

      const todos = readTodos();
      const newTodo = {
        id: crypto.randomUUID(),
        title,
        dueDate: parsedDueDate.value,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      todos.unshift(newTodo);
      writeTodos(todos);
      return sendJson(res, 201, newTodo);
    } catch {
      return sendJson(res, 400, { error: "Invalid JSON payload." });
    }
  }

  const todoMatch = pathname.match(/^\/api\/todos\/([^/]+)$/);
  if (todoMatch) {
    const id = decodeURIComponent(todoMatch[1]);

    if (req.method === "PATCH") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw || "{}");
        const todos = readTodos();
        const todo = todos.find((item) => item.id === id);

        if (!todo) {
          return sendJson(res, 404, { error: "Task not found." });
        }

        if (typeof body.completed === "boolean") {
          todo.completed = body.completed;
        } else if (body.title === undefined && body.dueDate === undefined) {
          todo.completed = !todo.completed;
        }

        if (typeof body.title === "string" && body.title.trim()) {
          todo.title = body.title.trim();
        }

        if (body.dueDate !== undefined) {
          const parsedDueDate = parseDueDate(body.dueDate);
          if (!parsedDueDate.ok) {
            return sendJson(res, 400, { error: "Due date must be a valid YYYY-MM-DD date." });
          }
          if (!parsedDueDate.value) {
            return sendJson(res, 400, { error: "Due date is required." });
          }
          todo.dueDate = parsedDueDate.value;
        }

        writeTodos(todos);
        return sendJson(res, 200, todo);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON payload." });
      }
    }

    if (req.method === "DELETE") {
      const todos = readTodos();
      const nextTodos = todos.filter((item) => item.id !== id);

      if (nextTodos.length === todos.length) {
        return sendJson(res, 404, { error: "Task not found." });
      }

      writeTodos(nextTodos);
      res.writeHead(204);
      res.end();
      return;
    }
  }

  if (pathname.startsWith("/api/")) {
    return sendJson(res, 404, { error: "API route not found." });
  }

  if (req.method === "GET" || req.method === "HEAD") {
    return serveStatic(res, pathname);
  }

  res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Method Not Allowed");
});

server.listen(PORT, () => {
  console.log(`To-Do app running at http://localhost:${PORT}`);
});
