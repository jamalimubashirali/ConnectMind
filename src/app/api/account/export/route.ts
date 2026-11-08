import {endpoint,guard} from "@/lib/server/http";
import {exportAccount} from "@/lib/server/account";
export const runtime="nodejs";
export async function GET(request:Request){return endpoint(async()=>exportAccount(request,await guard(request)));}
