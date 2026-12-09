const fs = require("fs");
console.log("[" + fs.readFileSync("test.bin", "binary").split("").map(e => e.charCodeAt(0)).toString() + "]")