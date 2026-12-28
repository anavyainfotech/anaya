import { createServerRunner } from "@aws-amplify/adapter-nextjs";
import { getCurrentUser } from "aws-amplify/auth/server";
import { cookies } from "next/headers";
import { getAmplifyConfig } from "./config";

let runner = null;

function getRunner() {
  if (runner) return runner;
  const config = getAmplifyConfig();
  if (!config) return null;
  runner = createServerRunner({ config });
  return runner;
}

export async function getServerUser() {
  const serverRunner = getRunner();
  if (!serverRunner) return null;

  try {
    const cookieStore = await cookies();
    const user = await serverRunner.runWithAmplifyServerContext({
      nextServerContext: { cookies: () => cookieStore },
      operation: (contextSpec) => getCurrentUser(contextSpec),
    });
    return user
      ? { id: user.userId, username: user.username, email: user.signInDetails?.loginId || null }
      : null;
  } catch {
    return null;
  }
}
