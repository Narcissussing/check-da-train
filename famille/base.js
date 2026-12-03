import pg from "pg";

const DEV = "ep-spring-truth-b9vjj7sz";

pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, Number);

export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL?.replace("sslmode=require", "sslmode=verify-full"),
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 2_500,
  query_timeout: 6_000,
  max: 2,
});
db.on("error", (err) => console.error("Connexion perdue :", err.message));

export function verifierBase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL manque");
  const base = new URL(process.env.DATABASE_URL).hostname.split(".")[0].replace(/-pooler$/, "");
  if (base !== DEV && !process.env.FLY_APP_NAME) throw new Error(`${base} n'est pas la base dev`);
  return base === DEV ? "dev" : "production";
}
