import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, statSync, writeFileSync, copyFileSync } from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const read = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
const input = read(path.join(here, "release-inputs.json"))
const [sourceRoot, toolsRoot, outputDirectory, requestedArch = process.arch, only] = process.argv.slice(2)
const selected = input.plugins.filter(plugin => !only || plugin.id === only)
assert(selected.length, "Specify a listed plugin ID.")
if (sourceRoot === "--plan") {
  console.log(JSON.stringify(input, null, 2))
  process.exit(0)
}
assert(process.platform === "darwin", "Run the native build on Mac mini C.")
assert(sourceRoot && toolsRoot && outputDirectory, "Usage: node build-mac.mjs SOURCE_ROOT RELEASE_TOOLS OUTPUT [arm64|x64] [plugin]")
assert(["arm64", "x64"].includes(requestedArch), "Choose arm64 or x64.")
assert.equal(requestedArch, process.arch, "Use a Node and dependency environment matching the target architecture.")

const root = path.resolve(outputDirectory)
mkdirSync(root, { recursive: true })
const requireTool = createRequire(path.join(path.resolve(toolsRoot), "package.json"))
const { packager } = await import(pathToFileURL(requireTool.resolve("@electron/packager")).href)
const platform = "darwin-" + requestedArch
const nativeArch = requestedArch === "x64" ? "x86_64" : "arm64"

function run(executable, args, cwd, options = {}) {
  const result = spawnSync(executable, args, { cwd, stdio: "inherit", timeout: 20 * 60_000, killSignal: "SIGKILL", ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(`${executable} failed in ${cwd} (${result.status ?? result.signal})` +
    (result.stderr ? "\n" + String(result.stderr).slice(-5000) : ""))
  return result.stdout
}

const failed = []
for (const plugin of selected) {
  try {
    const source = path.resolve(sourceRoot, plugin.repository)
    assert.equal(run("git", ["rev-parse", "HEAD"], source, {encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim(), plugin.commit, "Unexpected source revision.")
    const config = read(path.join(source, "plugin-release.json"))
    assert.equal(config.id, plugin.id)
    assert.equal(read(path.join(source, "package.json")).version, plugin.version)
    const app = path.resolve(source, config.appDir || ".")
    assert(path.relative(source, app).split(path.sep)[0] !== "..")
    const stage = mkdtempSync(path.join(root, plugin.id + "-"))
    run("npm", ["ci", "--no-audit", "--no-fund"], app)
    if (plugin.id === "spreadx") {
      const python = process.env.SPREADX_BUILD_PYTHON || "python3"
      run(python, ["-c", "import PyInstaller, ironcalc, openpyxl, PIL"], source)
      run(python, ["scripts/export-standalone-templates.py"], source)
      run("npm", ["run", "build"], source)
      run(process.execPath, ["scripts/build-xlsx-bridge.mjs"], source)
      run("/usr/bin/lipo", ["-verify_arch", nativeArch, path.join(app, "electron/spreadx-xlsx-bridge")], app)
    } else {
      run("npm", config.buildCommand || ["run", "build"], path.resolve(source, config.buildCwd || "."))
    }
    assert(existsSync(path.join(app, "dist/index.html")), "Missing production renderer.")
    const electronVersion = read(path.join(app, "node_modules/electron/package.json")).version
    const filters = [
      /^[/\\](?:\.git|release-sks|source|scripts|release|tests|coverage|build|__pycache__)(?:[/\\]|$)/,
      /[/\\]node_modules[/\\]\.cache(?:[/\\]|$)/,
      /[/\\](?:\.env(?:\.[^/\\]+)?|\.npmrc|\.DS_Store|bridge-entry\.cjs|plugin-release\.json)$/,
      /\.(?:pem|p12|pfx|key|log|pyc|map)$/i,
      ...(plugin.id === "studiox" ? [] : (config.extraIgnore || []).map(pattern => new RegExp(pattern))),
    ]
    const [packaged] = await packager({
      dir: app,
      name: plugin.label,
      platform: "darwin",
      arch: requestedArch,
      out: stage,
      asar: true,
      prune: true,
      appVersion: plugin.version,
      appBundleId: "com.skstech." + plugin.id,
      electronVersion,
      ignore: plugin.id === "studiox" ? file => {
        if (!file || file === "/") return false
        if (!/^\/(?:dist|electron|assets|node_modules|package\.json)(?:\/|$)/.test(file)) return true
        return filters.some(pattern => pattern.test(file))
      } : filters,
    })
    const appDirectory = plugin.label + ".app"
    const bundle = path.join(packaged, appDirectory)
    const executable = run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleExecutable", path.join(bundle, "Contents/Info.plist")],
      stage, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim()
    assert(executable && path.basename(executable) === executable, "Invalid bundle executable.")
    const binary = path.join(bundle, "Contents/MacOS", executable)
    run("/usr/bin/lipo", ["-verify_arch", nativeArch, binary], stage)
    // Ad-hoc signing is for the managed ZIP. Only label a future build notarized
    // after checking its Developer ID and notarization receipt.
    run("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", bundle], stage)
    run("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle], stage)
    const home = mkdtempSync(path.join(os.tmpdir(), "sks-plugin-smoke-"))
    const smoke = run(binary, [`--user-data-dir=${home}`], stage, {
      timeout: 90_000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, JOY_PLUGIN_PROFILE: home,
        SKS_SMOKE_TEST: "1", SKS_SMOKE_STORAGE: path.join(home, "storage.json") },
    })
    assert(smoke.includes("APP_SMOKE_STATE"), "Packaged startup probe did not report the renderer.")
    const smokeState = JSON.parse(smoke.split("\n").find(line => line.startsWith("APP_SMOKE_STATE ")).slice("APP_SMOKE_STATE ".length))
    assert(smokeState.text && smokeState.rootChildren > 0, "Packaged renderer is empty.")
    writeFileSync(path.join(stage, "smoke.log"), smoke)
    const zipRoot = path.join(stage, "package")
    mkdirSync(zipRoot)
    renameSync(bundle, path.join(zipRoot, appDirectory))
    const manifest = path.join(source, "joy-plugin.json")
    if (existsSync(manifest)) copyFileSync(manifest, path.join(zipRoot, "joy-plugin.json"))
    const file = `${plugin.label.replace(/[^\w.-]+/g, "-")}-${plugin.version}-${platform}.zip`
    const archive = path.join(root, file)
    assert(!existsSync(archive), "Choose a new output directory to avoid replacing a prior candidate.")
    run("/usr/bin/ditto", ["-c", "-k", "--norsrc", zipRoot, archive], stage)
    run("/usr/bin/unzip", ["-tq", archive], stage)
    const hash = createHash("sha256")
    for await (const chunk of createReadStream(archive)) hash.update(chunk)
    const receipt = { id: plugin.id, version: plugin.version, source: `${input.sourceOwner}/${plugin.repository}`,
      baselineCommit: plugin.commit, platform, tag: plugin.releaseTag, file, sha256: hash.digest("hex"),
      size: statSync(archive).size, executable: `${appDirectory}/Contents/MacOS/${executable}`,
      signing: "ad-hoc", nativeSmoke: true }
    writeFileSync(archive + ".json", JSON.stringify(receipt, null, 2) + "\n")
    console.log(JSON.stringify(receipt))
  } catch (error) {
    failed.push(plugin.id)
    console.error(`${plugin.label}: ${error.message}`)
  }
}
if (failed.length) {
  console.error("Plugin candidates that did not pass: " + failed.join(", "))
  process.exitCode = 1
}
