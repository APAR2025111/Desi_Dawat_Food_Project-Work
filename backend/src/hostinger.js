// Hostinger imports the configured entry module, so process.argv[1] may not
// point at server.js. Start explicitly after all routes and middleware load.
import { app, getProductionConfigErrors } from "./server.js";

const configErrors = getProductionConfigErrors();
if (configErrors.length) {
  throw new Error(`Invalid production configuration:\n- ${configErrors.join("\n- ")}`);
}

const port = Number(process.env.PORT || 3001);
app.listen(port, "::", () => {
  console.log(`Desi Dawat API listening on port ${port}`);
});
