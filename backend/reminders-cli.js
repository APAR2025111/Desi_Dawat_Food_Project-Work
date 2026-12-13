// Local check without sending email. Google handles the deployed daily schedule.
import "dotenv/config";
import { pool } from "./src/db.js";
import { getExpiryDigest } from "./src/reminders/expiryReminders.js";
try {
  if(process.argv[2]!=="preview")throw new Error("Usage: node reminders-cli.js preview (does not send email)");
  console.log(JSON.stringify(await getExpiryDigest(pool),null,2));
}catch(error){console.error("Reminder preview failed:",error.code || error.message);process.exitCode=1;}
finally{await pool.end();}
