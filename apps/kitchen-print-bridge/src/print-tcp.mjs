import net from "node:net";

/**
 * @param {string} host
 * @param {number} port
 * @param {Buffer} data
 * @param {number} [timeoutMs]
 */
export function sendRawToPrinter(host, port, data, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.write(data, (err) => {
        if (err) {
          socket.destroy();
          reject(err);
          return;
        }
        socket.end();
      });
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("printer_timeout"));
    }, timeoutMs);
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
