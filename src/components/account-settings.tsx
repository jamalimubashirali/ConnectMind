"use client";
import {useState} from "react";
import {Download,Layers3,MessageSquare,ShieldCheck,Trash2} from "lucide-react";
import type {Workspace} from "@/lib/workspace-types";
type Changes={useMemory?:boolean;useSummaries?:boolean;onboardingDismissed?:boolean};
export function AccountSettings({workspace,onSave,onDelete,onShowGuide,deletingBlocked}:{workspace:Workspace;onSave:(changes:Changes)=>Promise<void>;onDelete:(password:string,confirmation:string)=>Promise<void>;onShowGuide:()=>void;deletingBlocked:boolean}) {
  const [saving,setSaving]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState(""),[pending,setPending]=useState<Changes|null>(null),[password,setPassword]=useState(""),[confirmation,setConfirmation]=useState("");
  async function save(changes:Changes){setPending(changes);setSaving(true);setError("");setStatus("");try{await onSave(changes);setStatus("Your settings are saved.");return true;}catch(e){setError(e instanceof Error?e.message:"Could not save settings.");return false;}finally{setPending(null);setSaving(false);}}
  return <main className="page-content settings-page">
    <div className="page-heading"><div><span className="eyebrow">YOUR SPACE, YOUR CHOICES</span><h1>Settings & data.</h1><p>Choose how context is used, and keep control of what you store.</p></div><ShieldCheck size={28}/></div>
    {error&&<p className="settings-error" role="alert">{error}</p>}{status&&<p className="settings-status" role="status">{status}</p>}
    <section className="settings-card"><div className="settings-card-heading"><Layers3 size={20}/><div><h2>Your saved memory</h2><p>Confirmed memories help across conversations. Sharing always requires a separate choice.</p></div></div>
      <label className="settings-toggle"><span><strong>Use saved memories</strong><small>Include your confirmed memories and approved shared context in answers.</small></span><input type="checkbox" checked={pending?.useMemory??workspace.preferences.useMemory} disabled={saving} onChange={e=>void save({useMemory:e.target.checked})}/></label>
      <p className="settings-note">When off, new answers use eligible conversation messages only. Memory-based history and summaries are excluded, and background memory preparation pauses. Your memories remain stored and can still be reviewed or edited. Manage sharing separately in People.</p>
    </section>
    <section className="settings-card"><div className="settings-card-heading"><MessageSquare size={20}/><div><h2>Long conversations</h2><p>Keep useful earlier context alongside recent messages.</p></div></div>
      <label className="settings-toggle"><span><strong>Use conversation summaries</strong><small>Preserve selected exact quotes from older messages in this chat.</small></span><input type="checkbox" checked={pending?.useSummaries??workspace.preferences.useSummaries} disabled={saving} onChange={e=>void save({useSummaries:e.target.checked})}/></label>
      <p className="settings-note">Summaries stay private, follow current context permissions, and may add one model request. They are separate from personal memory. Turning this off removes stored summaries and uses recent messages only.</p>
    </section>
    <section className="settings-card"><h2>Getting started</h2><p>Follow the first-chat, memory-review, and new-chat recall guide at your own pace.</p><button className="button outline" disabled={saving} onClick={async()=>{if(await save({onboardingDismissed:false}))onShowGuide();}}>Show getting-started guide</button></section>
    <section className="settings-card"><div className="settings-card-heading"><Download size={20}/><div><h2>A copy of your data</h2><p>Download your chats, memory versions, settings, and sharing records. Keep the file private.</p></div></div>
      <a className="button outline" href="/api/account/export" download>Download my data</a><p className="settings-note">Portable NDJSON format. Records are read in pages; changes made during the download may affect later records. Passwords, sessions, keys, and invitation tokens are excluded.</p>
    </section>
    <section className="settings-card settings-danger"><h2>Delete your account</h2><p>This permanently removes your account, chats, memories, shares, search vectors, and controlled derived copies in ConnectedMind. Other accounts keep their original questions. Earlier downloads, external disclosures, captured email, and backups are separate.</p>
      <details><summary><Trash2 size={14}/>Review account deletion</summary><form aria-label="Delete your account" onSubmit={async e=>{e.preventDefault();setSaving(true);setError("");setStatus("");try{await onDelete(password,confirmation);}catch(err){setError(err instanceof Error?err.message:"Could not delete your account.");}finally{setPassword("");setSaving(false);}}}>
        <label className="form-label" htmlFor="delete-password">Current password</label><input className="form-input" id="delete-password" type="password" autoComplete="current-password" value={password} maxLength={128} onChange={e=>setPassword(e.target.value)} required/>
        <label className="form-label" htmlFor="delete-confirmation">Type DELETE MY ACCOUNT</label><input className="form-input" id="delete-confirmation" value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" required/>
        {deletingBlocked&&<p className="settings-note">Wait for your current reply or memory preparation to finish before deleting.</p>}
        <button className="button danger" disabled={saving||deletingBlocked||!password||confirmation!=="DELETE MY ACCOUNT"} type="submit">Permanently delete my account</button>
      </form></details>
    </section>
  </main>;
}
