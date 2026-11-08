import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifiedSession } from "@/lib/server/auth";
import { previewInvitation } from "@/lib/server/workspace";
import { HttpError } from "@/lib/server/http";
import AcceptInvitation from "@/components/accept-invitation";
export default async function Page({searchParams}:{searchParams:Promise<{token?:string}>}) {
  const {token=""}=await searchParams;
  const session=await verifiedSession(new Headers(await headers()));
  if(!session) redirect("/sign-in?next="+encodeURIComponent("/connections/accept?token="+encodeURIComponent(token)));
  let invitation;
  try{invitation=await previewInvitation(session.user,token);}catch(error){if(!(error instanceof HttpError))throw error;return <main className="invitation-shell"><div className="auth-card"><span className="eyebrow">CHECK YOUR INVITATION</span><h1>This invitation is unavailable.</h1><p className="dialog-lead">Use the invited, verified email address. The link may also have expired or been used. Ask your connection for a new invitation.</p><a className="button outline" href="/">Back to your workspace</a></div></main>;}
  return <AcceptInvitation token={token} name={invitation.name} email={session.user.email}/>;
}
