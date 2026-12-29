import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
export function revision(cwd) {
  if (!cwd) return "";
  try {
    return (
      execFileSync(
        "git",
        ["-C", cwd, "describe", "--always", "--dirty", "--tags"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim() +
      " · " +
      execFileSync("git", ["-C", cwd, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim()
    );
  } catch {
    return "";
  }
}
export function attach(db, project, base64) {
  const buf = Buffer.from(base64, "base64");
  if (
    buf.length > 8000000 ||
    !(
      buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ||
      buf.subarray(0, 3).toString("hex") === "ffd8ff"
    )
  )
    throw Error("PNG lub JPEG do 8 MB");
  const id = randomUUID();
  db.prepare("INSERT INTO media VALUES (?,?,?)").run(id, project, buf);
  return id;
}
