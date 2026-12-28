import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

export async function handler() {
  const backendUrl = process.env.AMPLIFY_BACKEND_URL;
  if (!backendUrl) throw new Error("Amplify backend URL is required");
  const backend = createClient(backendUrl, {
    awsCredentialsProvider: fromNodeProviderChain(),
  });
  const { data, error } = await backend.rpc("purge_expired_conversations");
  if (error) throw new Error(`Conversation cleanup failed: ${error.message}`);
  const deleted = Number(data);
  console.log(JSON.stringify({ deleted, retentionDays: 7 }));
  return { deleted, retentionDays: 7 };
}
