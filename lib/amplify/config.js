import { Amplify } from "aws-amplify";

export function getAmplifyConfig() {
  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || "";
  const userPoolClientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || "";

  if (!userPoolId || !userPoolClientId) {
    return null;
  }

  return {
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
      },
    },
  };
}

let configured = false;

export function ensureAmplifyConfigured() {
  if (configured) return true;
  const config = getAmplifyConfig();
  if (!config) return false;
  Amplify.configure(config, { ssr: true });
  configured = true;
  return true;
}
