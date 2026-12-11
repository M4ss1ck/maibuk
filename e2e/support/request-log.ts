import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";

const OUTPUT_DIR = resolve(import.meta.dirname, "..", ".output");

export const REQUEST_LOG_URL_ENV = "E2E_REQUEST_LOG_URL";
export const REQUEST_LOG_FILE_ENV = "E2E_REQUEST_LOG_FILE";

export interface LoggedRequest {
  method: string;
  url: string;
  ts: number;
}

export interface RequestLogServer {
  origin: string;
  file: string;
  close(): Promise<void>;
}

export function startRequestLog(): Promise<RequestLogServer> {
  return new Promise((resolveServer, reject) => {
    let file = "";
    const record = (entry: LoggedRequest): void => {
      if (file !== "") appendFileSync(file, `${JSON.stringify(entry)}\n`);
    };
    const server = createServer((request, response) => {
      record({ method: request.method ?? "GET", url: request.url ?? "", ts: Date.now() });
      response.writeHead(200, { "content-type": "text/javascript" });
      response.end("// recorded\n");
    });
    server.on("upgrade", (request, socket) => {
      record({ method: request.method ?? "GET", url: request.url ?? "", ts: Date.now() });
      socket.destroy();
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      const origin = `http://127.0.0.1:${port}`;
      file = resolve(OUTPUT_DIR, `request-log-${port}.jsonl`);
      mkdirSync(OUTPUT_DIR, { recursive: true });
      writeFileSync(file, "");
      process.env[REQUEST_LOG_URL_ENV] = origin;
      process.env[REQUEST_LOG_FILE_ENV] = file;
      resolveServer({
        origin,
        file,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

export async function loggedRequests(): Promise<LoggedRequest[]> {
  const file = process.env[REQUEST_LOG_FILE_ENV];
  if (file === undefined || file === "") {
    throw new Error(`${REQUEST_LOG_FILE_ENV} is unset: the request recorder did not start`);
  }
  const text = await readFile(file, "utf8");
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as LoggedRequest);
}
