import React, { useEffect, useMemo, useState } from "react";

const API_BASE = (import.meta.env?.VITE_API_BASE_URL || "").replace(/\/+$/, "");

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

function StatusBadge({ status }) {
  const s = status || "Pending Internal Review";
  const sl = s.toLowerCase();
  let cls = "bg-slate-100 text-slate-700 border-slate-200";
  if (sl.includes("submitted") || sl.includes("approved")) {
    cls = "bg-emerald-50 text-emerald-700 border-emerald-200";
  } else if (sl.includes("revised")) {
    cls = "bg-blue-50 text-blue-700 border-blue-200";
  } else if (sl.includes("pending")) {
    cls = "bg-rose-50 text-rose-700 border-rose-200";
  }
  return <span className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${cls}`}>{s}</span>;
}

export default function App() {
  const [sessionToken, setSessionToken] = useState("");
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [roleInput, setRoleInput] = useState("Contracts");
  const [pin, setPin] = useState("KOEL2026");

  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");

  const [modalType, setModalType] = useState(null);
  const [activeDoc, setActiveDoc] = useState(null);
  const [targetGroup, setTargetGroup] = useState("Engineering");
  const [remarks, setRemarks] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [vdocNo, setVdocNo] = useState("");
  const [file, setFile] = useState(null);

  async function apiFetch(path, options = {}) {
    if (!API_BASE) {
      throw new Error("VITE_API_BASE_URL is not configured. Set it to your deployed backend URL.");
    }
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (HTTP ${res.status})`);
    }
    return data;
  }

  async function loadPortalData(tok = sessionToken) {
    if (!tok) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await fetch(`${API_BASE}/api/portal-data`, {
        headers: { Authorization: `Bearer ${tok}` },
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      });
      setHeaders(data.headers || []);
      setRows(data.rows || []);
      setLogs(data.logs || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (sessionToken && user) {
      loadPortalData(sessionToken);
    }
  }, [sessionToken, user]);

  const docNoCol = useMemo(() => pickCol(headers, ["doc no", "document no", "doc_no"], headers[0] || "Doc No"), [headers]);
  const docNameCol = useMemo(() => pickCol(headers, ["document name", "doc name", "title", "description"], headers[1] || docNoCol), [headers, docNoCol]);
  const groupCol = useMemo(() => pickCol(headers, ["group", "ball in court", "department", "dept"]), [headers]);
  const statusCol = useMemo(() => pickCol(headers, ["status", "current status"]), [headers]);
  const remarksCol = useMemo(() => pickCol(headers, ["latest contracts remarks", "contracts remarks", "remarks"]), [headers]);
  const vdocCol = useMemo(() => pickCol(headers, ["v-doc no", "vdoc no", "npcil v-doc no"]), [headers]);

  async function handleLogin(e) {
    e.preventDefault();
    setErrorMsg("");
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role: roleInput, pin }),
      });
      setSessionToken(data.token);
      setUser(data.user);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  if (!user || !sessionToken) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
          <div className="bg-slate-900 text-white p-6 text-center">
            <h1 className="text-2xl font-bold">V-Doc Sync Portal</h1>
            <p className="text-slate-400 text-sm mt-1">KOEL — NPCIL Document Collaboration</p>
          </div>
          <form onSubmit={handleLogin} className="p-6 space-y-4">
            {errorMsg && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{errorMsg}</div>}
            <div>
              <label className="block text-sm font-medium mb-1">Kirloskar Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@kirloskar.com" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Select Your Role</label>
              <select value={roleInput} onChange={(e) => setRoleInput(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
                <option value="Contracts">Contracts Team (Admin/Client Interface)</option>
                <option value="Engineering">Engineering Team</option>
                <option value="SCM">SCM Team</option>
                <option value="QA">QA Team</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Portal Access Code</label>
              <input type="password" required value={pin} onChange={(e) => setPin(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 rounded-lg text-sm">
              Enter Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  const role = user.role;
  const visibleRows = rows.filter((r) => {
    const roleOk = role === "Contracts" || !groupCol || String(r[groupCol] || "").trim().toLowerCase() === role.toLowerCase();
    const q = search.trim().toLowerCase();
    const searchOk = !q || Object.values(r).some((v) => String(v || "").toLowerCase().includes(q));
    return roleOk && searchOk;
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">V-Doc Sync Portal</h1>
          <p className="text-xs text-slate-400">NPCIL Document Collaboration • {role} Team</p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-slate-300">{user.email}</span>
          <button onClick={() => loadPortalData()} className="bg-slate-700 hover:bg-slate-600 px-3 py-1.5 rounded-lg text-xs">
            Refresh
          </button>
          <button onClick={() => { setUser(null); setSessionToken(""); }} className="text-rose-300 hover:text-rose-200 text-xs font-medium">
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {errorMsg && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm whitespace-pre-line">{errorMsg}</div>}
        {noticeMsg && <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{noticeMsg}</div>}

        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {role === "Contracts" ? "Contracts Command Center" : `${role} Document Dashboard`}
            </h2>
            <p className="text-sm text-slate-500">
              {role === "Contracts" ? "Manage incoming NPCIL responses and outgoing submissions." : "Review remarks, upload revisions, and track history."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {role === "Contracts" && (
              <button
                onClick={() => { setActiveDoc(visibleRows[0] || rows[0] || null); setTargetGroup("Engineering"); setRemarks(""); setFile(null); setModalType("LOG_RESPONSE"); }}
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg"
              >
                + Log Client Response
              </button>
            )}
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..." className="border border-slate-300 bg-white rounded-lg px-3 py-2 text-sm w-60" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <table className="min
