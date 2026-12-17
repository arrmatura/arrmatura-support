#!/usr/bin/env bun

// `arrmatura-support <script> [args]` runs `ops/<script>.ts` or `ops/<script>.sh`: see `runScripts.ts`.

import { runScripts } from "./runScripts.ts";

runScripts(new URL("../ops/", import.meta.url), "arrmatura-support");
