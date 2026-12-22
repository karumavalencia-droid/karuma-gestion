import { createHmac } from "node:crypto";

export function surveyToken(id: string, expiry = Date.now()+1800000) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return undefined;
  const data = id+"."+expiry;
  return data+"."+createHmac("sha256", key).update("discovery:"+data).digest("hex");
}
