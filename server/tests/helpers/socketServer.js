const http = require('http');
const { initSocket } = require('../../src/sockets/socketServer');

async function startSocketTestServer() {
  const server = http.createServer((_req, res) => {
    res.statusCode = 404;
    res.end();
  });
  const io = initSocket(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;

  const close = async () => {
    for (const socket of io.sockets.sockets.values()) {
      socket.disconnect(true);
    }
    // io.close() also closes the HTTP server when it was passed in.
    await new Promise((resolve) => {
      io.close(() => resolve());
    });
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
  };

  return { url, io, close };
}

module.exports = { startSocketTestServer };
