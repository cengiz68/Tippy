import { importClubHistory, importNationalHistory } from "../src/lib/history";
import { getDb } from "../src/lib/db";
await importClubHistory();
await importNationalHistory();
const r = getDb().prepare("SELECT source, COUNT(*) n, MIN(date) a, MAX(date) b FROM history GROUP BY source").all();
console.table(r);
