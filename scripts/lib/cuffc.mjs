// Runs a cuffc binary. Every script that asks the real engine something goes through here.
//
// A path that ends in .mjs or .js is a stand-in engine written in JavaScript, run with this Node:
// the tests use one, because a shell-script stand-in does not run on Windows.

import { spawnSync } from "node:child_process";

export function spawnCuffc(cuffc, args, options = {}) {
    if (/\.m?js$/i.test(cuffc)) return spawnSync(process.execPath, [cuffc, ...args], options);
    return spawnSync(cuffc, args, options);
}
