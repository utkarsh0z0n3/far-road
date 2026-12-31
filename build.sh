#!/bin/sh
# Rebuilds index.html (the whole game in one file) from src/. Needs Node.
set -e
npm install --no-save three@0.180.0 esbuild
npx esbuild src/js/main.js --bundle --format=iife --minify --outfile=/tmp/far-road.js
node -e '
const fs = require("fs"); let h = fs.readFileSync("src/index.html", "utf8").replace(/<script>window.CARS_AT[^<]*<\/script>\n/, ""); const j = fs.readFileSync("/tmp/far-road.js", "utf8").replace(/<\/script/g, "<\\/script");
h = h.replace(/<script type="importmap">[\s\S]*?<\/script>\n/, "").replace("<script type=\"module\" src=\"js/main.js\"></script>", () => "<script>" + j + "</script>");
fs.writeFileSync("index.html", h);'
