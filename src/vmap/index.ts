/**
 * Node-side .vmap parsing utilities, exported as "cs_script-extended/vmap" for
 * project build scripts (codegen from map data, etc). Not usable in game scripts.
 */
export { analyzeMapsFolder, analyzeVmap, emptyAnalysis, type MapAnalysis } from "./analyze.js"
export { type DmxElement, type DmxFile, type DmxValue, parseDmx } from "./dmx.js"
