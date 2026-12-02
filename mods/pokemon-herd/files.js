// Writing files safely where Herdr's fs is shaky. On Windows (herdr-app 0.1.18) fs.writeFile with
// bytes (a Uint8Array) wrote 0-byte files: an update emptied the mod, art came out empty. So text
// goes as text, every write is read back, and bytes have a second way in: curl copying a file://
// URL. Pure: the fs (`io`) and exec (`run`) are passed in, so it's tested in Node.

// Files read and written as text (strings write fine everywhere), by extension, and LICENSE,
// NOTICE, README (no extension, capitals); anything else is bytes.
const TEXT = /\.(js|mjs|json|md|patch|txt|svg|css|html|ts)$/i;
export const isText = (path) => TEXT.test(path) || /(^|[\\/])[A-Z]+$/.test(path);

// A file's length, bytes or text.
export const sizeOf = (data) => (data == null ? -1 : typeof data === "string" ? data.length : data.length ?? data.byteLength ?? -1);

// A local path as a file:/// URL: forward slashes (a Windows path's too: file:///C:/Users/…),
// what a URL can't hold escaped.
export function fileUrl(path) {
  const p = String(path).replace(/\\/g, "/");
  return `file://${p.startsWith("/") ? "" : "/"}${encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F")}`;
}

// What every curl the mod runs adds on Windows: Schannel behind a TLS-inspecting proxy can't check
// a certificate's revocation (exit 35, CRYPT_E_NO_REVOCATION_CHECK) and refuses the connection.
export const curlFlags = (windows) => (windows ? ["--ssl-no-revoke"] : []);

// Copies a file by curl (file:// in, -o out): bytes that never pass through fs.writeFile. True
// when curl says it worked (the caller still reads it back).
export async function copyByCurl(run, from, to) {
  try {
    return (await run("curl", ["-s", "-o", to, fileUrl(from)], { timeout: 30000 }))?.code === 0;
  } catch {
    return false;
  }
}

// The length the file at `path` reads back as (text or bytes), or -1 when it can't be read.
export const readBack = async (io, path, text = false) => sizeOf(await (text ? io.readFile(path, "utf8") : io.readFile(path)).catch(() => null));

// Removes a file if it's there; never throws (not even synchronously).
export async function unlinkQuiet(io, path) {
  try { await io.unlink(path); } catch {}
}

// Moves a part file (`tmp`) to `dest` (fs has no rename): its bytes written and read back; wrong
// or empty, by curl instead; then the part file removed. Nothing worked: neither file is left (an
// empty final file would pass for art), and it throws.
export async function moveFile(io, run, tmp, dest) {
  const data = await io.readFile(tmp);
  const n = sizeOf(data);
  const ok = async () => n > 0 && (await readBack(io, dest)) === n;
  let done = false;
  if (n > 0) {
    try { await io.writeFile(dest, data); done = await ok(); } catch {}
    if (!done && (await copyByCurl(run, tmp, dest))) done = await ok();
  }
  await unlinkQuiet(io, tmp);
  if (!done) {
    await unlinkQuiet(io, dest);
    throw new Error(`couldn't write ${dest}`);
  }
}

// Adds a line to a log file, keeping its last `keep` lines. Text only (that writes everywhere).
export async function appendLog(io, file, line, keep = 50) {
  const old = await io.readFile(file, "utf8").catch(() => "");
  const lines = [...String(old ?? "").split("\n").filter(Boolean), String(line).replace(/\n/g, " ")].slice(-keep);
  await io.writeFile(file, `${lines.join("\n")}\n`);
}
