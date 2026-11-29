import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, Check, Database, FileClock, LockKeyhole, ShieldCheck } from "lucide-react";
import { verifyDatabaseIntegrity } from "./db";
import "./settings.css";

const startPages = ["Dashboard", "All People", "Recently Added", "Favorites"] as const;
type StartPage = typeof startPages[number];

export default function SettingsPage({ onNavigate, confirmDeletes, onConfirmDeletesChange, showWelcome, onShowWelcomeChange, showCompletion, onShowCompletionChange }: { onNavigate: (page: "Import" | "Export" | "Backup Management" | "Activity") => void; confirmDeletes: boolean; onConfirmDeletesChange: (value: boolean) => void; showWelcome: boolean; onShowWelcomeChange: (value: boolean) => void; showCompletion: boolean; onShowCompletionChange: (value: boolean) => void }) {
  const [startPage, setStartPage] = useState<StartPage>(() => {
    const saved = localStorage.getItem("voidmanager.startPage");
    return startPages.includes(saved as StartPage) ? saved as StartPage : "Dashboard";
  });
  const [saved, setSaved] = useState(false);
  const [integrity, setIntegrity] = useState<"idle" | "checking" | "ok" | "failed">("idle");
  useEffect(() => { localStorage.setItem("voidmanager.startPage", startPage); setSaved(true); const timer = window.setTimeout(() => setSaved(false), 1600); return () => window.clearTimeout(timer); }, [startPage]);

  return <div className="page-wrap settings-page">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> WORKSPACE PREFERENCES</div><h1>Settings<span className="heading-period">.</span></h1><p className="subheading">Control local workspace behavior and find your data tools.</p></div>{saved && <span className="settings-saved"><Check size={13}/> Preference saved</span>}</div>
    <div className="settings-grid">
      <section className="data-panel settings-panel"><div className="settings-panel-icon"><Database size={17}/></div><div className="settings-panel-title"><span className="section-kicker">WORKSPACE</span><h2>Startup & safety</h2><p>These preferences are stored on this Windows user account.</p></div>
        <label className="settings-row"><span><strong>Open this page at startup</strong><small>Choose where VoidManager begins on the next launch.</small></span><select value={startPage} onChange={(event) => setStartPage(event.target.value as StartPage)}>{startPages.map((page) => <option key={page}>{page}</option>)}</select></label>
        <label className="settings-row"><span><strong>Confirm permanent deletion</strong><small>Ask before permanently removing a profile from Trash.</small></span><input type="checkbox" checked={confirmDeletes} onChange={(event) => onConfirmDeletesChange(event.target.checked)}/></label>
        <label className="settings-row"><span><strong>Show dashboard welcome panel</strong><small>Show the private workspace introduction on the dashboard.</small></span><input type="checkbox" checked={showWelcome} onChange={(event) => onShowWelcomeChange(event.target.checked)}/></label>
        <label className="settings-row"><span><strong>Show profile completion widget</strong><small>Show the average completeness of active profiles.</small></span><input type="checkbox" checked={showCompletion} onChange={(event) => onShowCompletionChange(event.target.checked)}/></label>
      </section>
      <section className="data-panel settings-panel"><div className="settings-panel-icon"><LockKeyhole size={17}/></div><div className="settings-panel-title"><span className="section-kicker">LOCAL DATA & PRIVACY</span><h2>On this device</h2><p>VoidManager works offline. The current release does not encrypt the database or attachments.</p></div><div className="settings-facts"><div><span>DATABASE</span><strong>%LOCALAPPDATA%\VoidRoot\VoidManager</strong></div><div><span>ATTACHMENTS</span><strong>Stored in the local app data directory</strong></div><div><span>NETWORK</span><strong>No runtime account, sync, or telemetry</strong></div></div><div className="settings-actions"><button className="button button-secondary" onClick={() => onNavigate("Backup Management")}><ShieldCheck size={14}/> Manage backups</button><button className="button button-secondary" onClick={() => onNavigate("Activity")}><FileClock size={14}/> View activity</button><button className="button button-secondary" disabled={integrity === "checking"} onClick={() => { setIntegrity("checking"); void verifyDatabaseIntegrity().then((ok) => setIntegrity(ok ? "ok" : "failed")).catch(() => setIntegrity("failed")); }}><ShieldCheck size={14}/>{integrity === "checking" ? "Checking…" : "Check database"}</button></div>{integrity !== "idle" && integrity !== "checking" && <div className={`integrity-result ${integrity}`} role="status">{integrity === "ok" ? "Database integrity check passed." : "Integrity check failed or could not be completed."}</div>}</section>
      <section className="data-panel settings-panel settings-tools"><div className="settings-panel-title"><span className="section-kicker">DATA PORTABILITY</span><h2>Move your records</h2><p>Import supported profile files, export selected people, or create a full local workspace backup.</p></div><div className="settings-actions"><button className="button button-secondary" onClick={() => onNavigate("Import")}><ArrowDownToLine size={14}/> Import</button><button className="button button-secondary" onClick={() => onNavigate("Export")}><ArrowUpRight size={14}/> Export</button><button className="button button-secondary" onClick={() => onNavigate("Backup Management")}><ShieldCheck size={14}/> Backups</button></div></section>
      <div className="settings-version"><span>VOIDMANAGER</span><strong>Version 0.1.0</strong><small>© 2026 BehnoodShafiei (Behnooddev) (VoidRoot)</small></div>
    </div>
  </div>;
}
