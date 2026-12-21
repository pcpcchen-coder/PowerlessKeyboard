// Build an offline copy that can be moved without its web/ directory.
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const html = read("index.html")
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => "<style>" + read(name) + "</style>")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, name) => "<script>" + read(name) + "</script>");
fs.writeFileSync(process.argv[2] || "PowerlessKeyboard.html", html);
