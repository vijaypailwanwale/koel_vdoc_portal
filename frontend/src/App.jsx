import React, { useEffect, useMemo, useState } from "react";

// Set VITE_API_BASE_URL in your hosting environment (e.g., https://your-backend.example.com)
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
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3 text-left">Document Details</th>
                {role === "Contracts" && <th className="px-5 py-3 text-left">Group</th>}
                <th className="px-5 py-3 text-left">Contracts Remarks / Info</th>
                <th className="px-5 py-3 text-left">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading ? (
                <tr><td colSpan={role === "Contracts" ? 5 : 4} className="px-5 py-8 text-center text-slate-500">Loading documents...</td></tr>
              ) : visibleRows.length === 0 ? (
                <tr><td colSpan={role === "Contracts" ? 5 : 4} className="px-5 py-8 text-center text-slate-500">No documents found.</td></tr>
              ) : (
                visibleRows.map((doc) => {
                  const dNo = doc[docNoCol] || "";
                  const dName = doc[docNameCol] || "";
                  const grp = groupCol ? doc[groupCol] : "";
                  const rmks = remarksCol ? (doc[remarksCol] || "No remarks provided.") : "No remarks provided.";
                  const stVal = statusCol ? (doc[statusCol] || "Pending Internal Review") : "Pending Internal Review";
                  const vdoc = vdocCol ? doc[vdocCol] : "";

                  return (
                    <tr key={`${dNo}_${doc._sheetRow}`} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-blue-600">{dNo}</div>
                        <div className="text-slate-700 font-medium">{dName}</div>
                        {vdoc && <div className="text-xs text-slate-400">V-Doc: {vdoc}</div>}
                      </td>
                      {role === "Contracts" && (
                        <td className="px-5 py-3.5">
                          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">{grp || "Unassigned"}</span>
                        </td>
                      )}
                      <td className="px-5 py-3.5 max-w-xs">
                        <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-md p-2 text-xs max-h-20 overflow-y-auto">{rmks}</div>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge status={stVal} />
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-right space-x-2">
                        {role !== "Contracts" && stVal.toLowerCase().includes("pending internal review") && (
                          <button
                            onClick={() => { setActiveDoc(doc); setInternalNotes(""); setFile(null); setModalType("UPLOAD_REV"); }}
                            className="px-3 py-1.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-xs font-semibold"
                          >
                            Upload Rev
                          </button>
                        )}
                        {role === "Contracts" && stVal.toLowerCase().includes("revised") && (
                          <button
                            onClick={() => { setActiveDoc(doc); setVdocNo(vdoc || ""); setModalType("MARK_SUBMITTED"); }}
                            className="px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold"
                          >
                            Submitted
                          </button>
                        )}
                        <button
                          onClick={() => { setActiveDoc(doc); setModalType("DETAILS"); }}
                          className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </main>

      {modalType === "LOG_RESPONSE" && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold">Log Client Response (NPCIL)</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Document No.</label>
              <select value={activeDoc?.[docNoCol] || ""} onChange={(e) => setActiveDoc(rows.find((r) => r[docNoCol] === e.target.value))} className="w-full border rounded-lg p-2 text-sm bg-white">
                {rows.map((r) => <option key={`${r[docNoCol]}_${r._sheetRow}`} value={r[docNoCol]}>{r[docNoCol]} — {r[docNameCol]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Target Group</label>
              <select value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)} className="w-full border rounded-lg p-2 text-sm bg-white">
                <option>Engineering</option>
                <option>SCM</option>
                <option>QA</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Remarks / Action Items</label>
              <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full border rounded-lg p-2 text-sm bg-amber-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">NPCIL Commented File (optional)</label>
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalType(null)} className="px-4 py-2 border rounded-lg text-sm">Cancel</button>
              <button
                onClick={async () => {
                  try {
                    setErrorMsg("");
                    const fd = new FormData();
                    fd.append("docNo", activeDoc[docNoCol]);
                    fd.append("targetGroup", targetGroup);
                    fd.append("remarks", remarks);
                    fd.append("expectedGroup", groupCol ? activeDoc[groupCol] : "");
                    fd.append("expectedStatus", statusCol ? activeDoc[statusCol] : "");
                    fd.append("expectedRemarks", remarksCol ? activeDoc[remarksCol] : "");
                    if (file) fd.append("file", file);
                    await apiFetch("/api/docs/client-response", { method: "POST", body: fd });
                    setModalType(null);
                    setNoticeMsg(`Logged response for ${activeDoc[docNoCol]} -> ${targetGroup}`);
                    await loadPortalData();
                  } catch (err) {
                    setErrorMsg(err.message);
                  }
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold"
              >
                Log & Notify Team
              </button>
            </div>
          </div>
        </div>
      )}

      {modalType === "UPLOAD_REV" && activeDoc && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold">Upload Revision — {activeDoc[docNoCol]}</h3>
            <div className="bg-amber-50 border-l-4 border-amber-500 p-3 rounded text-xs text-amber-950">{remarksCol ? activeDoc[remarksCol] : "No remarks."}</div>
            <div>
              <label className="block text-xs font-semibold mb-1">Internal Notes</label>
              <textarea rows={2} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} className="w-full border rounded-lg p-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Revised File</label>
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalType(null)} className="px-4 py-2 border rounded-lg text-sm">Cancel</button>
              <button
                onClick={async () => {
                  try {
                    setErrorMsg("");
                    const fd = new FormData();
                    fd.append("docNo", activeDoc[docNoCol]);
                    fd.append("sheetRow", String(activeDoc._sheetRow));
                    fd.append("internalNotes", internalNotes);
                    fd.append("expectedGroup", groupCol ? activeDoc[groupCol] : "");
                    fd.append("expectedStatus", statusCol ? activeDoc[statusCol] : "");
                    if (file) fd.append("file", file);
                    await apiFetch("/api/docs/revision", { method: "POST", body: fd });
                    setModalType(null);
                    setNoticeMsg(`Revision submitted for ${activeDoc[docNoCol]} -> Contracts`);
                    await loadPortalData();
                  } catch (err) {
                    setErrorMsg(err.message);
                  }
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold"
              >
                Submit Revision
              </button>
            </div>
          </div>
        </div>
      )}

      {modalType === "MARK_SUBMITTED" && activeDoc && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold">Mark Submitted — {activeDoc[docNoCol]}</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">NPCIL V-Doc Number</label>
              <input type="text" value={vdocNo} onChange={(e) => setVdocNo(e.target.value)} placeholder="VDOC-2026-102" className="w-full border rounded-lg p-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalType(null)} className="px-4 py-2 border rounded-lg text-sm">Cancel</button>
              <button
                onClick={async () => {
                  try {
                    setErrorMsg("");
                    await apiFetch("/api/docs/submit", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        docNo: activeDoc[docNoCol],
                        sheetRow: activeDoc._sheetRow,
                        vdocNo,
                        expectedStatus: statusCol ? activeDoc[statusCol] : "",
                        expectedVdoc: vdocCol ? activeDoc[vdocCol] : "",
                      }),
                    });
                    setModalType(null);
                    setNoticeMsg(`Marked ${activeDoc[docNoCol]} as Submitted to Client.`);
                    await loadPortalData();
                  } catch (err) {
                    setErrorMsg(err.message);
                  }
                }}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold"
              >
                Confirm Submission
              </button>
            </div>
          </div>
        </div>
      )}

      {modalType === "DETAILS" && activeDoc && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold">{activeDoc[docNoCol]} — {activeDoc[docNameCol]}</h3>
                <p className="text-xs text-slate-500">Group: {groupCol ? activeDoc[groupCol] : "N/A"}</p>
              </div>
              <button onClick={() => setModalType(null)} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
            </div>
            <div className="bg-amber-50 border-l-4 border-amber-500 p-3 rounded text-xs text-amber-950">
              <strong>Latest Remarks:</strong><br />{remarksCol ? (activeDoc[remarksCol] || "No remarks.") : "No remarks."}
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Activity Log History</h4>
              <div className="space-y-2 text-xs">
                {logs.slice(1).filter((r) => String(r[1] || "") === String(activeDoc[docNoCol] || "")).reverse().map((entry, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-2.5 bg-slate-50">
                    <div className="font-semibold text-slate-800">{entry[6] || "Activity"} — <span className="text-slate-500 font-normal">{entry[0]}</span></div>
                    <div className="text-slate-600 mt-0.5">By: {entry[4]} → To: {entry[5]}</div>
                    {entry[7] && <div className="text-slate-700 mt-1">Notes: {entry[7]}</div>}
                    {entry[10] && <a href={entry[10]} target="_blank" rel="noreferrer" className="text-blue-600 underline mt-1 inline-block">Open Drive File ({entry[9] || "Link"})</a>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
