import AuthForm from "./auth-form";
import type { AuthMode } from "./auth-form";
import { safeNext } from "@/lib/navigation";
export default async function AuthPage({
  mode,
  searchParams,
}: {
  mode: AuthMode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode={mode}
      next={safeNext(typeof params.next === "string" ? params.next : undefined)}
      token={typeof params.token === "string" ? params.token : undefined}
      localEmail={process.env.LOCAL_EMAIL === "true"}
    />
  );
}
