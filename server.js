import http from "node:http";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = process.env.SPORTNA_DATA_DIR || path.join(__dirname, "data");
const statePath = path.join(dataDir, "state.json");
const authPath = path.join(dataDir, "auth.json");
const port = Number(process.env.PORT || 3000);

const sseClients = new Set();

const initialState = {
  meta: {
    project: "Sportna",
    revision: 1,
    updatedAt: new Date().toISOString(),
  },
  tasks: [
    task("T-001", "عبدالله", "الإدارة", "تجهيز قائمة بأول 20 مدرب لإضافتهم على المنصة", "شراكات", "عالية"),
    task("T-002", "عبدالله", "الإدارة", "تجهيز قائمة بأول 20 ملعب أو أكاديمية للتعاقد معهم", "شراكات", "عالية"),
    task("T-003", "عبدالله", "الإدارة", "تحديد سعر الخدمات المستقبلية وطريقة الربح", "نموذج الربح", "عالية"),
    task("T-004", "حسام", "الشؤون القانونية", "إعداد مسودة عقد المدربين", "قانوني", "عالية"),
    task("T-005", "حسام", "الشؤون القانونية", "إعداد مسودة عقد الأكاديميات والملاعب", "قانوني", "عالية"),
    task("T-006", "حسام", "الشؤون القانونية", "جمع متطلبات الرخصة القانونية للشركة في الإمارات", "ترخيص", "عالية"),
    task("T-007", "حسام", "الشؤون القانونية", "تحديد أفضل شكل قانوني للشركة في البداية", "ترخيص", "عالية"),
    task("T-008", "أحمد همام", "التقنية", "مراجعة الموقع بالكامل", "المنصة", "عالية"),
    task("T-009", "أحمد همام", "التقنية", "إعداد قائمة بالمشاكل الحالية والأفكار المطلوبة", "المنصة", "عالية"),
    task("T-010", "أحمد همام", "التقنية", "تجهيز لوحة تحكم بسيطة لإضافة المدربين والملاعب", "المنصة", "عالية"),
    task("T-011", "أحمد همام", "التقنية", "تجهيز نموذج تسجيل للمدربين", "المنصة", "عالية"),
    task("T-012", "ياسر", "التسويق", "فتح وتجهيز حسابات السوشيال ميديا بالكامل", "تجهيز التسويق", "عالية"),
    task("T-013", "ياسر", "التسويق", "تصميم أول 10 منشورات", "محتوى", "متوسطة"),
    task("T-014", "ياسر", "التسويق", "إعداد خطة محتوى لمدة شهر", "محتوى", "عالية"),
    task("T-015", "ياسر", "التسويق", "تجهيز هوية بصرية موحدة", "هوية بصرية", "عالية"),
    task("T-016", "محمد جمال", "العمليات", "إنشاء Google Drive للشركة", "إدارة", "عالية"),
    task("T-017", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر العقود", "إدارة", "متوسطة"),
    task("T-018", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر المصروفات", "إدارة", "متوسطة"),
    task("T-019", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر الإيرادات", "إدارة", "متوسطة"),
    task("T-020", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر المدربين", "إدارة", "متوسطة"),
    task("T-021", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر الملاعب", "إدارة", "متوسطة"),
    task("T-022", "محمد جمال", "العمليات", "إنشاء ملف أو فولدر العملاء", "إدارة", "متوسطة"),
    task("T-023", "محمد جمال", "العمليات", "عمل Excel أو Google Sheet لتسجيل كل شيء من أول يوم", "إدارة", "عالية"),
  ],
  updates: [],
};

function task(id, owner, department, title, category, priority) {
  const now = new Date().toISOString();
  return {
    id,
    owner,
    department,
    title,
    category,
    priority,
    status: "لم يبدأ",
    startDate: "",
    dueDate: "",
    blocker: "",
    decision: "",
    notes: "",
    lastUpdate: "",
    createdAt: now,
    updatedAt: now,
  };
}

async function ensureState() {
  await mkdir(dataDir, { recursive: true });
  try {
    await stat(statePath);
  } catch {
    await saveState(initialState);
  }
}

async function ensureAuth() {
  await mkdir(dataDir, { recursive: true });
  if (process.env.DASHBOARD_PIN) return { pin: process.env.DASHBOARD_PIN };

  try {
    return JSON.parse(await readFile(authPath, "utf8"));
  } catch {
    const auth = { pin: String(crypto.randomInt(100000, 999999)) };
    await writeFile(authPath, `${JSON.stringify(auth, null, 2)}\n`, "utf8");
    return auth;
  }
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim().split("="))
      .filter(([key, value]) => key && value)
      .map(([key, value]) => [key, decodeURIComponent(value)]),
  );
}

async function isAuthorized(req, url) {
  if (url.pathname === "/api/session") return true;
  const { pin } = await ensureAuth();
  const cookies = parseCookies(req.headers.cookie);
  return req.headers["x-dashboard-pin"] === pin || cookies.sportna_pin === pin || url.searchParams.get("pin") === pin;
}

async function loadState() {
  await ensureState();
  const text = await readFile(statePath, "utf8");
  const state = JSON.parse(text);
  state.tasks ||= [];
  state.updates ||= [];
  state.meta ||= {};
  return state;
}

async function saveState(state) {
  state.meta ||= {};
  state.meta.revision = Number(state.meta.revision || 0) + 1;
  state.meta.updatedAt = new Date().toISOString();
  const tmp = `${statePath}.tmp`;
  await mkdir(dataDir, { recursive: true });
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await rename(tmp, statePath);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function notFound(res) {
  sendJson(res, 404, { error: "Not found" });
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!body.trim()) return {};
  return JSON.parse(body);
}

function nextTaskId(tasks) {
  const max = tasks.reduce((acc, item) => {
    const number = Number(String(item.id || "").replace(/\D/g, ""));
    return Number.isFinite(number) ? Math.max(acc, number) : acc;
  }, 0);
  return `T-${String(max + 1).padStart(3, "0")}`;
}

function cleanTask(input, existing = {}) {
  return {
    ...existing,
    id: existing.id || input.id,
    owner: String(input.owner || existing.owner || "").trim(),
    department: String(input.department || existing.department || "").trim(),
    title: String(input.title || existing.title || "").trim(),
    category: String(input.category || existing.category || "").trim(),
    priority: String(input.priority || existing.priority || "متوسطة").trim(),
    status: String(input.status || existing.status || "لم يبدأ").trim(),
    startDate: String(input.startDate || existing.startDate || "").trim(),
    dueDate: String(input.dueDate || existing.dueDate || "").trim(),
    blocker: String(input.blocker ?? existing.blocker ?? "").trim(),
    decision: String(input.decision ?? existing.decision ?? "").trim(),
    notes: String(input.notes ?? existing.notes ?? "").trim(),
    lastUpdate: existing.lastUpdate || "",
    createdAt: existing.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function broadcastStateChange(state) {
  const event = `data: ${JSON.stringify({ type: "state-change", revision: state.meta.revision, updatedAt: state.meta.updatedAt })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(event);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function handleApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/session") {
    const { pin } = await ensureAuth();
    const input = await readBody(req);
    if (String(input.pin || "") !== pin) return sendJson(res, 401, { error: "كلمة المرور غير صحيحة" });
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": `sportna_pin=${encodeURIComponent(pin)}; Path=/; Max-Age=2592000; SameSite=Lax`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (!(await isAuthorized(req, url))) {
    return sendJson(res, 401, { error: "محتاج كلمة المرور" });
  }

  if (req.method === "GET" && url.pathname === "/api/state") {
    return sendJson(res, 200, await loadState());
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.write("event: ready\ndata: {}\n\n");
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/tasks") {
    const state = await loadState();
    const input = await readBody(req);
    const newTask = cleanTask({ ...input, id: nextTaskId(state.tasks) });
    if (!newTask.owner || !newTask.title) return sendJson(res, 400, { error: "Owner and task title are required" });
    state.tasks.push(newTask);
    await saveState(state);
    broadcastStateChange(state);
    return sendJson(res, 201, newTask);
  }

  const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch && req.method === "PUT") {
    const state = await loadState();
    const id = decodeURIComponent(taskMatch[1]);
    const index = state.tasks.findIndex((item) => item.id === id);
    if (index === -1) return notFound(res);
    state.tasks[index] = cleanTask(await readBody(req), state.tasks[index]);
    await saveState(state);
    broadcastStateChange(state);
    return sendJson(res, 200, state.tasks[index]);
  }

  if (taskMatch && req.method === "DELETE") {
    const state = await loadState();
    const id = decodeURIComponent(taskMatch[1]);
    const before = state.tasks.length;
    state.tasks = state.tasks.filter((item) => item.id !== id);
    if (state.tasks.length === before) return notFound(res);
    await saveState(state);
    broadcastStateChange(state);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/api/updates") {
    const state = await loadState();
    const input = await readBody(req);
    const update = {
      id: `U-${Date.now()}`,
      date: String(input.date || new Date().toISOString().slice(0, 10)),
      owner: String(input.owner || "").trim(),
      taskId: String(input.taskId || "").trim(),
      status: String(input.status || "").trim(),
      done: String(input.done || "").trim(),
      workingOn: String(input.workingOn || "").trim(),
      blocker: String(input.blocker || "").trim(),
      needsDecision: Boolean(input.needsDecision),
      decision: String(input.decision || "").trim(),
      dueDate: String(input.dueDate || "").trim(),
      notes: String(input.notes || "").trim(),
      createdAt: new Date().toISOString(),
    };
    if (!update.owner || !update.taskId) return sendJson(res, 400, { error: "Owner and task are required" });
    state.updates.unshift(update);

    const taskItem = state.tasks.find((item) => item.id === update.taskId);
    if (taskItem) {
      taskItem.status = update.status || taskItem.status;
      taskItem.blocker = update.blocker || taskItem.blocker;
      taskItem.decision = update.decision || taskItem.decision;
      taskItem.dueDate = update.dueDate || taskItem.dueDate;
      taskItem.lastUpdate = update.date;
      taskItem.updatedAt = new Date().toISOString();
    }

    await saveState(state);
    broadcastStateChange(state);
    return sendJson(res, 201, update);
  }

  notFound(res);
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

async function serveStatic(req, res, url) {
  const requestPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const normalized = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(publicDir, normalized);
  if (!filePath.startsWith(publicDir)) return notFound(res);

  try {
    await stat(filePath);
    res.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    createReadStream(filePath).pipe(res);
  } catch {
    notFound(res);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    await serveStatic(req, res, url);
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "Server error" });
  }
});

await ensureState();
const auth = await ensureAuth();
server.listen(port, "0.0.0.0", () => {
  console.log(`Sportna dashboard is running on http://localhost:${port}`);
  console.log(`Dashboard password: ${auth.pin}`);
});
