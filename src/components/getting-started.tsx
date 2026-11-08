"use client";
import {Check,ChevronRight,X} from "lucide-react";
import type {Onboarding} from "@/lib/account-types";
export function GettingStarted({progress,memoryEnabled,hasPending,busy,onStep,onDismiss,onSettings}:{progress:Onboarding;memoryEnabled:boolean;hasPending:boolean;busy:boolean;onStep:(step:number)=>void;onDismiss:()=>void;onSettings:()=>void}) {
  const steps=[{title:"Have your first chat",text:"Try a fictional project or goal.",done:!!progress.firstChatAt},{title:"Review a memory",text:"Find memories in your own message, then review and confirm one.",done:!!progress.memoryReviewedAt},{title:"Recall it in a new chat",text:"Ask what you shared before. A cited memory completes this step.",done:!!progress.recallAt}];
  const active=steps.findIndex(s=>!s.done),complete=active===-1;
  return <section className="getting-started" aria-label="Getting started"><div className="getting-started-heading"><div><span className="eyebrow">MAKE THIS SPACE YOURS</span><h2>{complete?"Your first memory loop is complete.":"A little context. A useful first step."}</h2></div><button className="icon-button" aria-label="Dismiss getting-started guide" disabled={busy} onClick={onDismiss}><X size={16}/></button></div>
    <ol>{steps.map((step,i)=><li key={step.title} className={step.done?"complete":active===i?"current":""}><span className="getting-started-number">{step.done?<Check size={14}/>:i+1}</span><div><strong>{step.title}</strong><p>{step.text}</p></div></li>)}</ol>
    {!complete&&(memoryEnabled?<button className="text-button" disabled={busy} onClick={()=>onStep(active)}>{["Try a first message",hasPending?"Open memory review":"Find a memory to review","Start a recall chat"][active]}<ChevronRight size={14}/></button>:<p className="settings-note">Saved memory use is off. <button className="text-button" onClick={onSettings}>Open settings</button> to continue the memory steps.</p>)}
  </section>;
}
