import crypto from "crypto";
import cors from "cors";
import express from "express";
import multer from "multer";

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const PORT = process.env.PORT || 8080;
const SHEET_ID = process.env.SHEET_ID || "1JlWaUHwUnsKG03cvZlJy-2iQef2WttvobVRYhDRKMNk";
const FOLDER_ID = process.env.FOLDER_ID || "1OMGdH1gSfT1VZChOwLSbypOmyjxEFyBX";
const MASTER_TAB = process.env.MASTER_TAB || "Master_List";
const LOG_TAB = process.env.LOG_TAB || "Activity_Log";
const PORTAL_PIN = process.env.PORTAL_PIN || "KOEL2026";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const GOOGLE_REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN || "";

app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",") }));
app.use(express.json({ limit: "2mb" }));

const sessions = new Map();
let cachedToken = { value: "", expiresAt: 0 };

function createSession(email, role) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { email, role, expiresAt: Date.now() + 1000 * 60 * 60 * 12 });
  return token;
}

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const sess = sessions.get(token);
  if (!sess || Date.now() > sess.expiresAt) {
    return res.status(401).json({ error: "Unauthorized: Please sign in again." });
  }
  req.user = sess;
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: ${req.user.role} role cannot perform this action.` });
    }
    next();
  };
}

async function getGoogleAccessToken() {
  if (cachedToken.value && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error("Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN in backend env.");
  }
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    client_secret: GOOGLE_CLIENT_SECRET,
    refresh_token: GOOGLE_REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(`Google token refresh failed (${resp.status}): ${data.error_description || JSON.stringify(data)}`);
  }
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 3500) * 1000,
  };
  return cachedToken.value;
}

async function googleJson(url, options = {}) {
  const token = await getGoogleAccessToken();
  const resp = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    let detail = "";
    try {
      const err = await resp.json();
      detail = err.error?.message || JSON.stringify(err);
    } catch {
      detail = await resp.text();
    }
    throw new Error(`Google API error (${resp.status}): ${detail}`);
  }
  return resp.json();
}

function colToLetter(col1Based) {
  let n = col1Based;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function pickCol(headers, candidates, fallback = null) {
  const lowerMap = {};
  headers.forEach((h) => { lowerMap[h.toLowerCase().trim()] = h; });
  for (const c of candidates) {
    if (lowerMap[c.toLowerCase().trim()]) return lowerMap[c.toLowerCase().trim()];
  }
  for (const h of headers) {
    if (candidates.some((c) => h.toLowerCase().includes(c.toLowerCase()))) return h;
  }
  return fallback;
}

async function readSheet(tabName, range = "A:ZZ") {
  const data = await googleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(`${tabName}!${range}`)}`
  );
  return data.values || [];
}

async function updateCell(tabName, row1Based, colName, headers, value) {
  if (!colName || !headers.includes(colName)) return;
  const colIdx = headers.indexOf(colName) + 1;
  const ref = `${tabName}!${colToLetter(colIdx)}${row1Based}`;
  await googleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(ref)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: [[value]] }),
    }
  );
}

async function appendLog(values) {
  await googleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(`${LOG_TAB}!A:Z`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: [values] }),
    }
  );
}

async function getOrCreateFolder(parentId, folderName) {
  const escaped = String(folderName).replace(/'/g, "\\'");
  const q = `name = '${escaped}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const found = await googleJson(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`
  );
  if (found.files && found.files.length > 0) return found.files[0].id;

  const created = await googleJson(
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: folderName, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
    }
  );
  return created.id;
}

async function uploadToDrive(docNo, revLabel, file) {
  if (!file) return { fileName: "", fileLink: "" };
  const token = await getGoogleAccessToken();
  const docFolderId = await getOrCreateFolder(FOLDER_ID, String(docNo));
  const revFolderId = await getOrCreateFolder(docFolderId, `Rev_${revLabel}`);

  const boundary = "KOEL_VDOC_BOUNDARY_2026";
  const metaJson = JSON.stringify({ name: file.originalname, parents: [revFolderId] });
  const prefix = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaJson}\r\n` +
      `--${boundary}\r\nContent-Type: ${file.mimetype || "application/octet-stream"}\r\n\r\n`,
    "utf8"
  );
  const suffix = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const body = Buffer.concat([prefix, file.buffer, suffix]);

  const resp = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const uploaded = await resp.json();
  if (!resp.ok) {
    throw new Error(`Drive upload failed (${resp.status}): ${uploaded.error?.message || JSON.stringify(uploaded)}`);
  }
  return { fileName: file.originalname, fileLink: uploaded.webViewLink || "" };
}

function checkConflict(headers, liveRowVals, expectedValues = {}) {
  const liveMap = {};
  headers.forEach((h, i) => { liveMap[h] = liveRowVals[i] !== undefined ? String(liveRowVals[i]) : ""; });
  const diffs = [];
  for (const [col, expectedVal] of Object.entries(expectedValues)) {
    if (!col || !headers.includes(col)) continue;
    const actual = String(liveMap[col] || "").trim();
    const expected = String(expectedVal || "").trim();
    if (actual !== expected) {
      diffs.push(`${col}: expected "${expected || "(empty)"}" but live sheet has "${actual || "(empty)"}"`);
    }
  }
  if (diffs.length > 0) {
    const err = new Error(`Overwrite conflict detected: ${diffs.join(" | ")}. Refresh data before saving.`);
    err.statusCode = 409;
    throw err;
  }
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "koel-vdoc-backend" });
});

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const role = String(req.body?.role || "").trim();
  const pin = String(req.body?.pin || "");

  if (!email.endsWith("@kirloskar.com")) {
    return res.status(400).json({ error: "Only @kirloskar.com email addresses are allowed." });
  }
  if (!["Contracts", "Engineering", "SCM", "QA"].includes(role)) {
    return res.status(400).json({ error: "Invalid role selected." });
  }
  if (pin !== PORTAL_PIN) {
    return res.status(401).json({ error: "Invalid portal access code." });
  }

  const sessionToken = createSession(email, role);
  res.json({ token: sessionToken, user: { email, role } });
});

app.get("/api/portal-data", requireAuth, async (req, res) => {
  try {
    const [masterRaw, logRaw] = await Promise.all([readSheet(MASTER_TAB), readSheet(LOG_TAB)]);
    if (!masterRaw.length) {
      return res.json({ headers: [], rows: [], logs: [] });
    }
    const headers = masterRaw[0].map((h) => String(h).trim());
    const rows = [];
    for (let i = 1; i < masterRaw.length; i++) {
      const r = masterRaw[i];
      if (!r.some((c) => String(c || "").trim() !== "")) continue;
      const item = { _sheetRow: i + 1 };
      headers.forEach((h, idx) => { item[h] = r[idx] !== undefined ? String(r[idx]) : ""; });
      rows.push(item);
    }
    res.json({ headers, rows, logs: logRaw });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/docs/client-response", requireAuth, requireRole("Contracts"), upload.single("file"), async (req, res) => {
  try {
    const { docNo, targetGroup, remarks, expectedGroup, expectedStatus, expectedRemarks } = req.body;
    const masterRaw = await readSheet(MASTER_TAB);
    const headers = (masterRaw[0] || []).map((h) => String(h).trim());
    const docNoCol = pickCol(headers, ["doc no", "document no", "doc_no"], headers[0]);
    const groupCol = pickCol(headers, ["group", "ball in court", "department", "dept"]);
    const statusCol = pickCol(headers, ["status", "current status"]);
    const remarksCol = pickCol(headers, ["latest contracts remarks", "contracts remarks", "remarks"]);
    const vdocCol = pickCol(headers, ["v-doc no", "vdoc no", "npcil v-doc no"]);

    const rowIdx = masterRaw.findIndex((r, idx) => idx > 0 && String(r[headers.indexOf(docNoCol)] || "").trim() === String(docNo).trim());
    if (rowIdx === -1) return res.status(404).json({ error: `Document ${docNo} not found in ${MASTER_TAB}.` });

    const row1Based = rowIdx + 1;
    checkConflict(headers, masterRaw[rowIdx], {
      [groupCol]: expectedGroup,
      [statusCol]: expectedStatus,
      [remarksCol]: expectedRemarks,
    });

    const { fileName, fileLink } = await uploadToDrive(docNo, "NPCIL_Comments", req.file);
    await updateCell(MASTER_TAB, row1Based, groupCol, headers, targetGroup);
    await updateCell(MASTER_TAB, row1Based, statusCol, headers, "Pending Internal Review");
    if (remarks) await updateCell(MASTER_TAB, row1Based, remarksCol, headers, remarks);

    const vdocVal = vdocCol ? String(masterRaw[rowIdx][headers.indexOf(vdocCol)] || "") : "";
    await appendLog([
      new Date().toISOString().replace("T", " ").slice(0, 19),
      docNo,
      "NPCIL_Comments",
      "",
      `Contracts Team (${req.user.email})`,
      targetGroup,
      "Client Comments Logged",
      remarks || "",
      remarks || "",
      fileName,
      fileLink,
      vdocVal,
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post("/api/docs/revision", requireAuth, requireRole("Engineering", "SCM", "QA"), upload.single("file"), async (req, res) => {
  try {
    const { docNo, sheetRow, internalNotes, expectedGroup, expectedStatus } = req.body;
    const masterRaw = await readSheet(MASTER_TAB);
    const headers = (masterRaw[0] || []).map((h) => String(h).trim());
    const groupCol = pickCol(headers, ["group", "ball in court", "department", "dept"]);
    const statusCol = pickCol(headers, ["status", "current status"]);
    const vdocCol = pickCol(headers, ["v-doc no", "vdoc no", "npcil v-doc no"]);

    const row1Based = Number(sheetRow);
    const liveRow = masterRaw[row1Based - 1] || [];
    checkConflict(headers, liveRow, { [groupCol]: expectedGroup, [statusCol]: expectedStatus });

    const { fileName, fileLink } = await uploadToDrive(docNo, "Revision", req.file);
    await updateCell(MASTER_TAB, row1Based, statusCol, headers, "Revised - Pending Submission");
    await updateCell(MASTER_TAB, row1Based, groupCol, headers, "Contracts");

    const vdocVal = vdocCol ? String(liveRow[headers.indexOf(vdocCol)] || "") : "";
    await appendLog([
      new Date().toISOString().replace("T", " ").slice(0, 19),
      docNo,
      "Revision",
      "",
      `${req.user.role} Team (${req.user.email})`,
      "Contracts",
      "Revision Uploaded",
      internalNotes || "",
      "",
      fileName,
      fileLink,
      vdocVal,
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post("/api/docs/submit", requireAuth, requireRole("Contracts"), async (req, res) => {
  try {
    const { docNo, sheetRow, vdocNo, expectedStatus, expectedVdoc } = req.body;
    const masterRaw = await readSheet(MASTER_TAB);
    const headers = (masterRaw[0] || []).map((h) => String(h).trim());
    const statusCol = pickCol(headers, ["status", "current status"]);
    const vdocCol = pickCol(headers, ["v-doc no", "vdoc no", "npcil v-doc no"]);
    const linkCol = pickCol(headers, ["approved file link", "file link"]);

    const row1Based = Number(sheetRow);
    const liveRow = masterRaw[row1Based - 1] || [];
    checkConflict(headers, liveRow, { [statusCol]: expectedStatus, [vdocCol]: expectedVdoc });

    await updateCell(MASTER_TAB, row1Based, statusCol, headers, "Submitted to Client");
    if (vdocNo) await updateCell(MASTER_TAB, row1Based, vdocCol, headers, vdocNo);

    const linkVal = linkCol ? String(liveRow[headers.indexOf(linkCol)] || "") : "";
    await appendLog([
      new Date().toISOString().replace("T", " ").slice(0, 19),
      docNo,
      "Submitted",
      "",
      `Contracts Team (${req.user.email})`,
      "NPCIL",
      `Submitted to Client (V-Doc: ${vdocNo || ""})`,
      "",
      "",
      "",
      linkVal,
      vdocNo || "",
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`KOEL V-Doc backend running on port ${PORT}`);
});
