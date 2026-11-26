// Entry file for hosts that start the API from this folder (e.g. Hostinger: "npm start" or entry file
// "server.js"). The API itself is an ES module that awaits at the top level, so it is loaded with
// import(), which works whether the host runs this file with node or require()s it.
// Settings come from the host's environment variables. Build first with "npm run build".
import('./api/dist/server.js').catch((err) => {
  console.error('FLP API failed to start:', err);
  process.exit(1);
});
