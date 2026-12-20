import { mkdir, copyFile } from "node:fs/promises";
await mkdir("web/dist", { recursive: true });
for (const name of [
  "konva",
  "jspdf",
  "lucide",
  "@fontsource/inter",
  "tailwindcss",
]) {
  await copyFile(
    "node_modules/" + name + "/LICENSE",
    "web/dist/" + name.split("/").pop() + "-LICENSE.txt",
  );
}
for (let file of [
  "konva/konva.min.js",
  "jspdf/dist/jspdf.umd.min.js",
  "lucide/dist/umd/lucide.min.js",
  ...[400, 500, 600, 700].map(
    (n) => "@fontsource/inter/files/inter-latin-" + n + "-normal.woff2",
  ),
]) {
  await copyFile("node_modules/" + file, "web/dist/" + file.split("/").pop());
}
