import "@sqlite.org/sqlite-wasm";

declare module "@sqlite.org/sqlite-wasm" {
  export interface Sqlite3InitModuleOptions {
    locateFile?: (path: string, scriptDirectory: string) => string;
  }

  export default function init(options?: Sqlite3InitModuleOptions): Promise<Sqlite3Static>;
}
