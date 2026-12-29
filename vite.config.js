// The port is fixed because browser storage belongs to the exact address:
// a different port would look like an empty app.
const server = { port: 5180, strictPort: true };
export default { base: './', server, preview: server };
