export function allowed(server) {
  return server?.builtin === false && server.local === false &&
    server.connected === true && server.compatible === true
}
