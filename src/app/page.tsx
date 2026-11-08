import ConnectedMindApp from "@/components/connectedmind-app";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifiedSession } from "@/lib/server/auth";
import { workspace } from "@/lib/server/workspace";
export default async function Page() {
  const session=await verifiedSession(new Headers(await headers()));
  if(!session)redirect("/sign-in");
  return <ConnectedMindApp initialWorkspace={await workspace(session.user)}/>;
}
