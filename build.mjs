import { readdirSync, writeFileSync, readFileSync } from "node:fs";
const assets = [
  "/",
  "/192.png",
  "/512.png",
  "/app.webmanifest",
  ...readdirSync("dist/assets").map((x) => "/assets/" + x),
];
writeFileSync(
  "dist/sw.js",
  "const files=" + JSON.stringify(assets) + ";\n" + readFileSync("worker.js"),
);
