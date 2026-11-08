import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/server/auth";
import { body, endpoint, HttpError } from "@/lib/server/http";
import { applicationOrigin } from "@/lib/auth-config";
export const runtime = "nodejs";
function localRequest(request: Request, payload?: unknown) {
  const headers=new Headers(request.headers);
  // This server binds directly to loopback. Do not trust client-supplied proxy/IP headers.
  for(const name of ["x-forwarded-for","x-real-ip","forwarded","x-connectedmind-client-ip"]) headers.delete(name);
  headers.set("x-connectedmind-client-ip","127.0.0.1");
  headers.delete("content-length");
  return new Request(request.url,{method:request.method,headers,...(payload===undefined?{}:{body:JSON.stringify(payload)})});
}
export async function GET(request: Request) {
  return endpoint(async()=>{
    const response=await toNextJsHandler(getAuth()).GET(localRequest(request));
    response.headers.set("Cache-Control","private, no-store");
    return response;
  });
}
export async function POST(request: Request) {
  return endpoint(async()=>{
    if(request.headers.get("origin")!==applicationOrigin()) throw new HttpError(403,"This request must come from your workspace.");
    const payload=await body(request);
    const response=await toNextJsHandler(getAuth()).POST(localRequest(request,payload));
    response.headers.set("Cache-Control","private, no-store");
    return response;
  });
}
