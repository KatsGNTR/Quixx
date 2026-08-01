import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export function getDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is unavailable in the server runtime.");
  }
  return databaseUrl;
}

export function getSql() {
  return neon(getDatabaseUrl());
}

export function getDb() {
  return drizzle(getSql(), { schema });
}
