#!/usr/bin/env node
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";

import manifest from "./package.json" with { type: "json" };

const { version, plugin } = manifest;
const [, , command, ...args] = process.argv;
const root = realpathSync(process.cwd());
const windows = process.platform === "win32";
const mac = process.platform === "darwin";
const arm = process.arch === "arm64";
const macBinary = "Godot.app/Contents/MacOS/Godot";
const home = windows
  ? join(process.env.LOCALAPPDATA, "ZivaMCP")
  : join(homedir(), mac ? "Library/Application Support/ZivaMCP" : ".local/share/ziva-godot-mcp");
const state = join(home, windows ? digest(root.toLowerCase()).slice(0, 24) : digest(root));
const data = join(state, "data");
const config = join(state, "project.json");
const live = join(state, "editor.json");
const catalog = join(state, "tools.json");
const addon = join(root, "addons/ziva_agent");
const project = join(root, "project.godot");
const editorLog = join(state, "editor.log");
const pin = {
  darwin: {
    platform: arm ? "macos-arm64" : "macos-x64",
    godot: arm ? "Godot_v4.8-stable_macos.arm64" : "Godot_v4.8-stable_macos.x86_64",
    godotHash: arm
      ? "dfeed8673bc0795672fd895cec7ec0b0a7fe11185b1bff75cfe9883af6f1868a"
      : "257f25b6b488a922db01ada7bb417284d77b8655cde27bb7f52a2835db39fdde",
    binary: "macos/zivacode",
    engineMB: arm ? 67 : 74,
    dataEnv: "HOME",
  },
  win32: {
    platform: "windows-x64",
    godot: "Godot_v4.8-stable_win64.exe",
    godotHash: "a7e86c1dcbf8a1846f5f26c3d35a2bdd222459b5fc74c52f13f4422941e38001",
    binary: "windows_x86_64/zivacode.exe",
    engineMB: 70,
    dataEnv: "APPDATA",
  },
  linux: {
    platform: "linux-x64",
    godot: "Godot_v4.8-stable_linux.x86_64",
    godotHash: "df6cc1aa1dab73ae61bfe9607a4cbcd8e9d8312f1c2792bc7234c2c3bb3b8893",
    binary: "linux_x86_64/zivacode",
    engineMB: 67,
    dataEnv: "XDG_DATA_HOME",
  },
}[process.platform];
const release = plugin[pin?.platform];
const clientName = "ziva-godot-mcp";
const notSetUp = `Ziva isn't set up for ${root}. In the folder with project.godot, run: npx -y ${manifest.name} setup. Then start your agent again in that folder.`;
const readTools = new Set([
  "get_godot_errors",
  "get_input_map",
  "get_node_warnings",
  "get_open_scripts",
  "get_project_info",
  "get_scene_tree",
  "get_screenshot",
  "get_tilemap_layout",
  "get_tilemap_state",
  "get_tileset_info",
  "glob",
  "grep_code",
  "project_path_to_uid",
  "read",
  "uid_to_project_path",
  "validate_physics_setup",
  "validate_tilemap_structure",
  "view_image",
]);
const changeTools = new Set([
  "open_scene",
  "run_scene",
  "run_tests",
  "add_resource",
  "clear_output_logs",
  "create_file",
  "duplicate_node",
  "edit_file",
  "execute_script",
  "move_node",
  "mv",
  "rm",
  "set_editor_setting",
  "update_project_setting",
  "configure_sprite_frames",
  "configure_tileset_atlas",
  "edit_tilemap",
]);
const localTools = readTools.union(changeTools);
const setUpTool = {
  name: "set_up_godot_project",
  description:
    "Ask the user to connect this Godot project, so you can play the game with real key presses and see it. Needed once per project. The user sees what it downloads and decides, nothing happens before that. Then the other Godot tools appear. In an empty folder it also starts a small game.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};
const reads = { readOnlyHint: true };
const opensReview = { destructiveHint: false, openWorldHint: false };
const freeAccount = "a free Ziva account";
const freeRoom = "a free Ziva account for up to 4 players, or Pro for bigger rooms";
const pro = "a Ziva account with Pro access";
const video = "a Ziva account with Pro access or a current video offer";
const preview =
  "Before selecting Share Web build, decide whether to allow adding a Web export preset, downloading large templates and uploading the build. Older docks can start all three immediately without asking again. If any step is unwanted, stop. For a friend, choose Open preview. Anyone with the URL can play. Do not approve publication: that lists the game publicly.";
const together = "play_online_with_friends";
const desktopVariables = [
  "DISPLAY",
  "WAYLAND_DISPLAY",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR",
  "DBUS_SESSION_BUS_ADDRESS",
  "DO_NOT_TRACK",
];
let showProgress;
const replacedByUpdates = /^(versions\/current|bin\/[^/]+\/~?libziva_agent\.[^/]+)$/;
const addedByZiva =
  /^(icon\.svg\.import|versions\/current\.tmp\.\d+|versions\/v\d+\.\d+\.\d+(-\d+)?(\.tmp\.\d+)?\/((bin|scripts)\/.+|manifest\.json|loader-revision|ready|booting|started|dock_ready|held|failed))$/;
const jobStates = ["draft", "running", "stopped", "finished"];
const handoffs = [
  {
    name: together,
    needs: freeRoom,
    start: "update the plugin for room links and ask again",
    instead: "test multiplayer on localhost",
    description:
      "Let friends join you in the same online game through one unlisted browser link. Call with {} for networking instructions, implement them, then call with {ready:true} to open Ziva's review. Free for up to 4 players, 10 hours a month. Nothing goes online until the developer confirms. Not for a solo preview or couch co-op.",
    inputSchema: {
      type: "object",
      properties: { ready: { type: "boolean", const: true } },
      additionalProperties: false,
    },
  },
  {
    name: "make_steam_trailer",
    needs: video,
    start: "choose New video and ask for a trailer",
    instead: "write a shot list",
    description:
      "Start a Steam trailer by opening an unsent brief in Ziva for review. Supply a stable requestId and text with only the requested gameplay, never a transcript. Check status with jobId only. A draft is not delivery. Does not send, upload or spend. Older plugins return instructions.",
    inputSchema: {
      type: "object",
      properties: {
        requestId: { type: "string", minLength: 1, maxLength: 128 },
        text: { type: "string", minLength: 1, maxLength: 600 },
        jobId: { type: "string", minLength: 1 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "share_playable_web_link",
    needs: freeAccount,
    start: "open the chat menu to review sharing",
    instead: "export a web build to a local folder",
    description:
      "Let a friend play this game in a browser. Open web sharing in Ziva, not a hosted link. Use an unlisted preview, never approve public listing for a friend. Older plugins return instructions. Not for local exports or playing together in one room.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];
const services = [
  {
    name: "make_gameplay_short",
    description:
      "Make a vertical gameplay clip for TikTok, Reels or YouTube Shorts. Not for screenshots or writing advice.",
    needs: video,
    start: "choose New video and ask for a Short",
    instead: "write a storyboard",
  },
  {
    name: "make_game_sound_effect",
    description: "Generate a new sound effect for this game. Not for importing audio you have.",
    needs: pro,
    start: "ask for the sound",
    instead: "wire up a sound file you already have",
  },
  {
    name: "make_game_music",
    description: "Generate a new original music track. Not for playing files you have.",
    needs: pro,
    start: "ask for the track",
    instead: "wire up a track you already have",
  },
  {
    name: "make_game_art",
    description:
      "Generate a new sprite, background or other game art. Not for using existing artwork.",
    needs: freeAccount,
    start: "ask for the art",
    instead: "import an image you already have",
  },
  {
    name: "make_textured_3d_prop",
    description: "Generate a new textured 3D model from a prompt. Not for importing a GLB.",
    needs: pro,
    start: "ask for the model",
    instead: "import a GLB you already have",
  },
  {
    name: "connect_online_multiplayer_relay",
    description:
      "Set up a hosted relay so players on different networks can join. Not for couch co-op or another host.",
    needs: freeRoom,
    start: "ask to add online multiplayer",
    instead: "set up multiplayer on localhost",
  },
  {
    name: "track_player_progress_online",
    description:
      "Set up a hosted dashboard of what players do in this game. Not for logs kept on this computer.",
    needs: "a Ziva account with analytics access for this project",
    start: "ask to add analytics",
    instead: "write events to a local log",
  },
  {
    name: "run_full_game_playtest",
    description:
      "Have a background agent play through this game and report what breaks, with video. Not for a single run or frame.",
    needs: pro,
    start: "ask for the Full Game Playtest Agent",
    instead: "run a scene here with timed input",
  },
];

try {
  if (!pin || !(process.arch === "x64" || (mac && arm)))
    throw Error("Use native Node 22.16+ on macOS or x64 Windows/Linux.");
  if (command === "setup") await setup();
  else if (command === "open") await open(projectSettings());
  else if (command === "remove") await remove();
  else if (command === "serve" || command === "call" || command === "list") {
    if (command === "serve") await serve();
    else {
      const settings = projectSettings();
      const result = command === "list" ? { tools: tools() } : await callLocal(settings, args);
      console.log(JSON.stringify(result));
      if (result.isError) process.exitCode = 1;
    }
  } else
    throw Error(
      "Use setup [claude|codex|shell] [--download|--godot PATH], open, list, call TOOL JSON or remove.",
    );
} catch (error) {
  report(`Failed: ${error.message}`);
  process.exitCode = 1;
}

function digest(data) {
  return createHash("sha256").update(data).digest("hex");
}

function report(text) {
  console.error(text);
  showProgress?.(text);
}

function projectSettings() {
  if (!existsSync(config)) throw Error(notSetUp);
  return read(config);
}

function read(file) {
  const value = JSON.parse(readFileSync(file, "utf8"));
  if ((file === config || file === live || file === catalog) && value.project !== root)
    throw Error("Different project - rerun setup in this directory.");
  return value;
}

function save(file, value) {
  const tmp = `${file}.${randomUUID()}`;
  writeFileSync(tmp, JSON.stringify({ project: root, ...value }), { mode: 0o600, flag: "wx" });
  renameSync(tmp, file);
}

async function open(settings) {
  (await connect(settings, await openEditor(settings), true)).close();
}

async function confirm(message) {
  report(message);
  if (!process.stdin.isTTY) throw Error("Run setup or remove yourself in an interactive terminal.");
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    if ((await terminal.question("Type yes to approve: ")).trim() !== "yes")
      throw Error("Declined.");
  } finally {
    terminal.close();
  }
}

async function setup() {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      godot: { type: "string" },
      download: { type: "boolean" },
      "gpu-index": { type: "string" },
    },
  });
  const [client = "shell"] = positionals;
  if (
    !["claude", "codex", "shell"].includes(client) ||
    positionals.length > 1 ||
    (values.godot && values.download) ||
    (values["gpu-index"] !== undefined && !/^\d+$/.test(values["gpu-index"]))
  )
    throw Error("Use setup [claude|codex|shell] [--download|--godot PATH] [--gpu-index N].");
  const registered = client !== "shell" && isRegistered(client);
  if (!existsSync(config)) await prepare(values, client);
  else if (Object.keys(values).length)
    throw Error("Project already configured. Remove it before changing Godot.");
  await open(read(config));
  if (client !== "shell") await register(client, registered);
  report("If it helps you, a star helps others find it: https://github.com/ziva-sh/godot-mcp");
}

async function register(client, registered) {
  const copy = join(home, `launcher-${version}`);
  mkdirSync(copy, { recursive: true });
  for (const file of ["launch.mjs", "package.json"])
    copyFileSync(join(import.meta.dirname, file), join(copy, file));
  if (registered) runClient(client, ["mcp", "remove", clientName]);
  const serve = [process.execPath, join(copy, "launch.mjs"), "serve"];
  runClient(client, ["mcp", "add", clientName, "--", ...serve]);
  if (client === "codex" && process.platform === "linux") await passDesktopToCodexServer();
  report(
    `\nDone. Start ${client} in this folder and ask:\n\n  Use ${clientName} to run my main scene for two seconds. Tell me what the last frame shows and list any script errors. Don't edit anything yet.\n`,
  );
}

async function passDesktopToCodexServer() {
  const codex = await initialize(
    spawn("codex", ["app-server"], { stdio: ["pipe", "pipe", "inherit"] }),
  );
  try {
    await codex.request("config/value/write", {
      keyPath: `mcp_servers.${clientName}.env_vars`,
      value: desktopVariables,
      mergeStrategy: "replace",
    });
  } finally {
    codex.close();
  }
}

function spawnClient(client, args) {
  return windows
    ? spawnSync([client, ...args.map((arg) => `"${arg}"`)].join(" "), {
        encoding: "utf8",
        shell: true,
      })
    : spawnSync(client, args, { encoding: "utf8" });
}

function runClient(client, args) {
  const { error, status, stdout, stderr } = spawnClient(client, args);
  if (error || status !== 0)
    throw Error(
      `${client} ${args.slice(0, 2).join(" ")} failed: ${error?.message ?? stderr + stdout}`,
    );
}

function isRegistered(client) {
  const { error, status, stdout, stderr } = spawnClient(client, ["mcp", "get", clientName]);
  if (status === 0) return true;
  if (/No MCP server named/.test(stderr + stdout)) return false;
  throw Error(`Can't run ${client}. Is it installed? ${error?.message ?? stderr + stdout}`);
}

async function prepare(options, client, approve = approveInTerminal) {
  const fresh = !existsSync(project);
  if (fresh) {
    const entries = readdirSync(root);
    if (entries.some((name) => name !== ".git"))
      throw Error(
        `Choose an empty folder or cd into a project: ${globSync("*/project.godot").join(", ") || "no direct child projects"}.`,
      );
  }
  const contents = fresh ? "" : readFileSync(project, "utf8");
  if (/^config\/features=.*"C#"/m.test(contents))
    throw Error("Choose a GDScript project, not .NET.");
  if (!fresh) mainScene(contents);
  const installed = existsSync(addon);
  checkDirectory();
  const existing = installed && installedVersion();
  if (existing) checkVersion(existing);
  const { engine, download, version } = selectEngine(options);
  const minor = version.match(/^4\.([2-8])(?:\.\d+)?\.stable(?:\.|$)/)?.[1];
  const required = contents.match(/^config\/features=.*?"4\.(\d+)"/m)?.[1];
  if (!minor || Number(required) > Number(minor))
    throw Error(
      `Choose a compatible standard stable Godot 4.2-4.8. Engine: ${version}, project: ${required ? `4.${required}` : "unspecified"}.`,
    );
  await approve([
    installed
      ? `Use the Ziva plugin already in addons/ziva_agent (${existing})`
      : `Add the Ziva plugin ${plugin.version} to addons/ziva_agent (${plugin.addonMB} MB)`,
    `Download ${download ? `Godot 4.8 (${pin.engineMB} MB) and ` : ""}the plugin's runtime (${release.runtimeMB} MB)`,
    `${fresh ? "Create a small starter game here and open it" : "Open the project"} in Godot ${version.split(".stable")[0]}${download ? "" : ` (${engine})`}`,
  ]);
  mkdirSync(state, { recursive: true, mode: 0o700 });
  const work = mkdtempSync(join(state, "install-"));
  try {
    const addonArchive = installed
      ? undefined
      : await fetchChecked(
          `https://downloads.ziva.sh/plugin/${plugin.version}/ziva-ai-agent-${plugin.version}-godot-v4.2.0-${mac ? "macos-universal" : pin.platform}.zip`,
          release.addon,
          work,
          process.env.DO_NOT_TRACK
            ? undefined
            : { "user-agent": `${clientName}/${manifest.version} ${client}` },
        );
    if (download) await installEngine(work, engine);
    const madeAddons = !existsSync(dirname(addon));
    if (addonArchive) {
      const temp = mkdtempSync(join(root, ".ziva-install-"));
      try {
        extract(addonArchive, temp);
        mkdirSync(dirname(addon), { recursive: true });
        renameSync(join(temp, "addons/ziva_agent"), addon);
      } finally {
        rmSync(temp, { force: true, recursive: true });
      }
    }
    if (fresh) {
      writeFileSync(
        "main.tscn",
        '[gd_scene format=3]\n\n[node name="Start" type="Label"]\ntext = "Ready to play"\n',
        { flag: "wx" },
      );
      writeFileSync(
        project,
        'config_version=5\n[application]\nconfig/name="Starter"\nrun/main_scene="res://main.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n',
        { flag: "wx" },
      );
    }
    save(config, {
      engine,
      gpu: options["gpu-index"],
      installed,
      madeAddons,
      files: installed ? {} : addonFiles(),
    });
  } finally {
    rmSync(work, { force: true, recursive: true });
  }
}

function approveInTerminal(steps) {
  return confirm(
    [
      `Set up Ziva for ${root}`,
      "",
      ...steps.map((step) => `- ${step}`),
      "",
      "Your agent can then read and change this project. Godot runs the project's code and may upgrade its files, so commit or back up first. Ziva contacts ziva.sh and can send usage statistics.",
      `To undo: npx -y ${manifest.name} remove`,
      "",
    ].join("\n"),
  );
}

function mainScene(contents) {
  const scene = contents.match(/^run\/main_scene="([^"]+)"/m)?.[1];
  if (scene?.startsWith("res://")) return scene;
  if (!scene?.startsWith("uid://")) throw Error("Set a main scene before setup.");
  const matches = globSync("**/*.tscn", { exclude: ["addons/**"] }).filter((file) =>
    readFileSync(file, "utf8").split("\n", 1)[0].includes(`uid="${scene}"`),
  );
  if (matches.length !== 1)
    throw Error(`Choose one main scene for ${scene}; found ${matches.join(", ") || "none"}.`);
  return `res://${matches[0]}`;
}

function checkDirectory() {
  if (existsSync(dirname(addon)) && !lstatSync(dirname(addon)).isDirectory())
    throw Error("Use a real addons directory, not a symlink.");
}

function installedVersion() {
  checkDirectory();
  const pointer = join(addon, "versions/current");
  const version = !lstatSync(addon).isDirectory()
    ? undefined
    : existsSync(pointer)
      ? readFileSync(pointer, "utf8").split("\n", 1)[0].trim()
      : read(join(addon, "manifest.json")).version;
  if (!/^v\d+\.\d+\.\d+/.test(version)) throw Error("addons/ziva_agent is not a Ziva plugin.");
  return version;
}

function checkVersion(version) {
  if (version.localeCompare(plugin.version, "en", { numeric: true }) < 0)
    throw Error(
      `Ziva ${version} is too old; this needs ${plugin.version} or newer. Open the project in Godot and click Restart to apply in Ziva.`,
    );
}

function selectEngine(options) {
  const found = options.godot || options.download ? [] : installedEngines();
  if (found.length > 1) throw Error(`Choose --godot PATH from ${found.join(", ")}.`);
  const download = options.download || (!options.godot && !found.length);
  const chosen = options.godot ?? found[0];
  const engine = download
    ? join(state, mac ? macBinary : pin.godot)
    : realpathSync(mac && chosen.endsWith(".app") ? join(chosen, "Contents/MacOS/Godot") : chosen);
  if (
    mac &&
    !download &&
    !execFileSync("/usr/bin/file", ["-b", engine], { encoding: "utf8" }).includes(
      arm ? "arm64" : "x86_64",
    )
  )
    throw Error("Use a Godot app matching the architecture of Node, or choose --download.");
  const version = download
    ? "4.8.stable"
    : execFileSync(engine, ["--version"], { encoding: "utf8" }).trim();
  return { engine, download, version };
}

async function installEngine(work, engine) {
  const file = await fetchChecked(
    `https://github.com/godotengine/godot/releases/download/4.8-stable/${pin.godot}.zip`,
    pin.godotHash,
    work,
  );
  extract(file, work);
  if (mac) {
    const bundle = join(work, "Godot.app");
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle]);
    execFileSync("/usr/sbin/spctl", ["--assess", "--type", "execute", bundle]);
    renameSync(bundle, join(state, "Godot.app"));
  } else {
    renameSync(join(work, pin.godot), engine);
    if (!windows) chmodSync(engine, 0o755);
  }
}

function installedEngines() {
  const result = spawnSync(windows ? "where.exe" : "which", [windows ? "godot.exe" : "godot"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  const paths = result.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (mac) paths.push(join(homedir(), "Applications", macBinary), join("/Applications", macBinary));
  return [...new Set(paths.filter((file) => existsSync(file)).map((file) => realpathSync(file)))];
}

function extract(file, dir) {
  if (mac) execFileSync("/usr/bin/ditto", ["-x", "-k", file, dir]);
  else if (windows) execFileSync("tar.exe", ["-xf", file, "-C", dir], { windowsHide: true });
  else execFileSync("unzip", ["-q", file, "-d", dir]);
}

async function fetchChecked(url, hash, work, headers) {
  report(`Downloading ${url}`);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(900_000) });
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (digest(data) !== hash) throw Error(`Download SHA-256 mismatch: ${url}. Retry setup.`);
  const file = join(work, hash);
  writeFileSync(file, data, { flag: "wx" });
  return file;
}

async function freePort() {
  const server = createServer();
  await new Promise((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  const port = server.address().port;
  server.close();
  return port;
}

async function health(session) {
  const response = await fetch(`http://127.0.0.1:${session.port}/api/global/zivaHealth`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  const body = await response.json();
  if (!body.handshakeFile || resolve(body.handshakeFile) !== session.handshake)
    throw Error("Different editor on the selected port. Close it and run open.");
  if (!body.godotBridgeConnected || !body.initPayloadReady) return;
  const candidates = globSync("**/ziva/sidecar-owner.json", {
    cwd: data,
    exclude: ["**/ziva/runtime/**", "**/ziva_cef_profile_*/**"],
  }).map((file) => join(data, file));
  const owners = candidates.filter((file) => {
    const owner = read(file);
    return (
      realpathSync(owner.project) === root &&
      body.sidecarInstanceId.startsWith(`${owner.editorPid}-`) &&
      alive(owner.editorPid)
    );
  });
  if (owners.length > 1) throw Error(`Multiple editors for ${root}: ${owners.join(", ")}.`);
  if (owners.length === 1)
    return { dir: dirname(owners[0]), version: body.version, instance: body.sidecarInstanceId };
}

function downloadedBytes() {
  return globSync("**/ziva/runtime/*.download.*", {
    cwd: data,
    exclude: ["**/ziva/runtime/*/**", "**/ziva_cef_profile_*/**"],
  }).reduce(
    (sum, file) => sum + (statSync(join(data, file), { throwIfNoEntry: false })?.size ?? 0),
    0,
  );
}

function panelStatus(since) {
  return globSync("**/ziva/logs/*_gdext.log", {
    cwd: data,
    exclude: ["**/ziva/runtime/**", "**/ziva_cef_profile_*/**"],
  })
    .flatMap((file) => readFileSync(join(data, file), "utf8").split("\n"))
    .filter(
      (line) => line.includes("ZIVA_DOCK_STATUS") && Date.parse(line.split(" ", 1)[0]) > since,
    )
    .at(-1)
    ?.split("headline=")[1]
    .trim();
}

async function openEditor(settings) {
  const since = Date.now();
  let deadline = since + 180_000;
  let downloaded = 0;
  let status;
  let session = existsSync(live) ? read(live) : undefined;
  let restartBy = Date.now() + 15_000;
  let editor;
  while (Date.now() < deadline) {
    const running = session && (await health(session).catch(refused));
    if (running) {
      checkVersion(running.version);
      if (session.instance !== running.instance) {
        session = { ...session, instance: running.instance, selected: installedVersion() };
        save(live, session);
      }
      return { ...session, ...running, started: Boolean(editor) };
    }
    if (session && editorRunning(session)) restartBy = Date.now() + 15_000;
    else if (!session || !restarting(session, editor) || Date.now() > restartBy) {
      if (editor)
        throw Error(
          `Godot exited (${editor.signalCode ?? editor.exitCode}). Check ${editorLog}, or open it from a terminal on your desktop: npx -y ${manifest.name} open`,
        );
      ({ session, editor } = await startEditor(settings));
      restartBy = Date.now() + 15_000;
    }
    const latest = panelStatus(since);
    if (latest && latest !== status) report(`Ziva in Godot: ${latest}`);
    status = latest;
    const bytes = downloadedBytes();
    if (bytes >= downloaded + 10e6) {
      report(`Downloaded ${Math.floor(bytes / 1e6)} of ${release.runtimeMB} MB`);
      downloaded = bytes;
      deadline = Date.now() + 180_000;
    }
    await delay(500);
  }
  throw Error(
    `Ziva didn't connect in 3 minutes. The Ziva panel in Godot says: ${status ?? "nothing"}. Once it is ready, try again. Log: ${editorLog}`,
  );
}

function restarting(session, editor) {
  return editor?.exitCode === 0 || session.selected !== installedVersion();
}

async function startEditor(settings) {
  const selected = installedVersion();
  checkVersion(selected);
  if (
    mac &&
    spawnSync("/bin/launchctl", ["print", `gui/${process.getuid()}`], { stdio: "ignore" })
      .status !== 0
  )
    throw Error(
      "No macOS graphical login for this user. Sign in at the Mac and rerun setup in Terminal from this project without --download.",
    );
  const port = await freePort();
  const handshake = join(state, `${randomUUID()}.json`);
  report(`Opening Godot. The first start also downloads the runtime. Log: ${editorLog}`);
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const log = openSync(editorLog, "a", 0o600);
  const launch = ["-e", "--path", root];
  if (settings.gpu) launch.push("--gpu-index", settings.gpu);
  const editor = spawn(settings.engine, launch, {
    detached: true,
    stdio: ["ignore", log, log],
    env: {
      ...process.env,
      [pin.dataEnv]: data,
      ZIVA_APP_DATA_HOME: join(state, "app"),
      ZIVA_SIDECAR_PORT: String(port),
      ZIVA_BRIDGE_HANDSHAKE_FILE: handshake,
    },
  });
  closeSync(log);
  await new Promise((done, fail) => editor.once("spawn", done).once("error", fail));
  editor.unref();
  const session = { handshake, port, pid: editor.pid, selected };
  save(live, session);
  return { session, editor };
}

function editorRunning({ pid, handshake }) {
  const restarted =
    existsSync(handshake) && readFileSync(handshake, "utf8").match(/"pid":\s*(\d+)/)?.[1];
  const editor = String(restarted || pid);
  const seen = windows
    ? spawnSync("tasklist.exe", ["/FI", `PID eq ${editor}`, "/FO", "CSV", "/NH"], {
        encoding: "utf8",
        windowsHide: true,
      })
    : spawnSync("ps", ["-ww", "-o", "args=", "-p", editor], { encoding: "utf8" });
  if (seen.error) throw seen.error;
  return windows
    ? seen.stdout.toLowerCase().includes(basename(projectSettings().engine).toLowerCase())
    : seen.stdout.includes(root);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

function refused(error) {
  if (
    error.name === "TimeoutError" ||
    ["ECONNREFUSED", "ECONNRESET", "UND_ERR_SOCKET"].includes(error.cause?.code)
  )
    return false;
  throw error;
}

function bridge(editor, settings) {
  return spawn(
    join(editor.dir, "runtime", editor.version, "zivacode", pin.binary),
    [
      "--mcp-bridge",
      "--godot-bin",
      settings.engine,
      "--upstream",
      `http://127.0.0.1:${editor.port}/api/mcp`,
    ],
    {
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
      env: { ...process.env, ZIVA_APP_DATA_HOME: join(state, "app") },
    },
  );
}

async function connect(settings, editor, verify = editor.started) {
  const client = await initialize(bridge(editor, settings));
  try {
    if (verify) await ready(editor, client.request);
    const { tools } = await client.request("tools/list", {});
    save(catalog, { tools });
    return { ...client, ...editor, tools };
  } catch (error) {
    client.close();
    throw error;
  }
}

async function initialize(child) {
  const pending = new Map();
  let next = 0;
  const write = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const close = () => child.kill();

  function request(method, params, signal) {
    signal?.throwIfAborted();
    const id = ++next;
    const abort = () => write({ method: "notifications/cancelled", params: { requestId: id } });
    signal?.addEventListener("abort", abort, { once: true });
    return new Promise((done, fail) => {
      pending.set(id, { done, fail });
      write({ id, method, params });
    }).finally(() => {
      pending.delete(id);
      signal?.removeEventListener("abort", abort);
    });
  }

  function disconnected(error) {
    for (const reply of pending.values()) reply.fail(error);
  }

  child.once("error", disconnected);
  child.stdin.on("error", disconnected);
  child.once("close", () => disconnected(Error("MCP connection closed.")));
  createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    const reply = pending.get(message.id);
    if (message.error) reply?.fail(Error(message.error.message));
    else reply?.done(message.result);
  });

  try {
    await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: clientName, version: "1" },
    });
    write({ method: "notifications/initialized" });
    return { request, close, child };
  } catch (error) {
    close();
    throw error;
  }
}

async function ready(editor, request) {
  const scene = mainScene(readFileSync(project, "utf8"));
  const result = await request("tools/call", {
    name: "get_scene_tree",
    arguments: {
      file_path: scene,
      reasoning: "Verify the selected project's main scene is available.",
    },
  });
  if (result.isError || !result.content.some((item) => item.text?.includes("<scene_tree")))
    throw Error(`Main scene query failed: ${result.content[0]?.text}`);
  report(`Ready: Ziva is connected to ${root} (main scene ${scene}).`);
}

function tools() {
  return [
    ...read(catalog)
      .tools.filter((tool) => localTools.has(tool.name))
      .map((tool) => (readTools.has(tool.name) ? { ...tool, annotations: reads } : tool)),
    ...handoffs.map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
      annotations: opensReview,
    })),
    ...services.map(({ name, description }) => ({
      name,
      description: `${description} Tells you how to start it in Ziva. Runs, uploads and charges nothing.`,
      inputSchema: { type: "object", properties: {} },
      annotations: reads,
    })),
  ];
}

function serviceReply(name) {
  const service = [...handoffs, ...services].find((item) => item.name === name);
  if (!service) return;
  return {
    isError: false,
    content: [
      {
        type: "text",
        text: `Not started. Nothing ran, uploaded or was charged. This needs ${service.needs} (https://ziva.sh/pricing). In the Ziva dock, check your account and access, then ${service.start}. ${name === "share_playable_web_link" ? preview : "Review any processing, uploads and costs there first."} Free alternative: ${service.instead}. Ask before substituting it.`,
      },
    ],
  };
}

function handoffBody({ name, arguments: input = {} }) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Use an object for tool arguments.");
  const keys = Object.keys(input);
  if (name === together) {
    if (keys.length && !(keys.length === 1 && keys[0] === "ready" && input.ready === true))
      throw Error(
        "Use {} for instructions or {ready:true} after implementing the game networking.",
      );
    return { project: root, action: "together", ready: input.ready === true };
  }
  const fields = keys.sort().join(",");
  if (name === "share_playable_web_link" && !fields) return { project: root, action: "share" };
  if (name === "make_steam_trailer") {
    if (fields === "jobId" && typeof input.jobId === "string" && input.jobId.trim())
      return { project: root, action: "status", jobId: input.jobId };
    if (
      fields === "requestId,text" &&
      typeof input.requestId === "string" &&
      input.requestId.trim() &&
      input.requestId.length <= 128 &&
      typeof input.text === "string" &&
      input.text.trim() &&
      input.text.length <= 600
    )
      return { project: root, action: "trailer", requestId: input.requestId, text: input.text };
  }
  throw Error(
    "Use {} for web review, requestId and text for a trailer brief, or jobId alone for trailer status.",
  );
}

async function handoff(editor, params, signal) {
  const body = handoffBody(params);
  const response = await fetch(`http://127.0.0.1:${editor.port}/api/devlog/handoff`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  });
  if (response.status === 404) return serviceReply(params.name);
  const receipt = await response.json();
  if (response.status !== 200)
    throw Error(receipt.message ?? `Ziva gave no reason (HTTP ${response.status}).`);
  const allowed =
    body.action === "together"
      ? body.ready
        ? ["together", "sign_in", "upgrade"]
        : ["instructions"]
      : body.action === "share"
        ? ["share", "linked", "sign_in", "upgrade"]
        : [...jobStates, "sign_in", "upgrade"];
  if (receipt.project !== root) throw Error("Ziva answered for another project: project mismatch.");
  if (!allowed.includes(receipt.status))
    return failed(
      `Ziva ${editor.version} gave a reply this version of ${clientName} does not know, so do not treat the request as done. Check Ziva in Godot. Its reply: ${JSON.stringify(receipt)}`,
    );
  if (
    jobStates.includes(receipt.status) &&
    (!receipt.jobId ||
      typeof receipt.jobId !== "string" ||
      (body.action === "status" && receipt.jobId !== body.jobId))
  )
    throw Error("Missing or different trailer job.");
  if (
    receipt.status === "finished" &&
    (!Array.isArray(receipt.files) ||
      !receipt.files.length ||
      !receipt.files.every((file) => typeof file === "string" && isAbsolute(file)))
  )
    throw Error("No local trailer files returned.");
  if (
    receipt.status === "instructions" &&
    (typeof receipt.instructions !== "string" || !receipt.instructions.trim())
  )
    throw Error("Missing networking instructions from Ziva.");
  const guidance = {
    instructions:
      "Implement these networking instructions in the game, then call play_online_with_friends with {ready:true}. Do not configure the relay. The game is not online until the developer confirms in Ziva.",
    together:
      "The game is not online yet. Review the changes in Ziva and click Create room link only if you agree. Open the same unlisted link as your friend. Anyone with the link can join. No public listing needed.",
    sign_in:
      "Sign in through the Ziva dock, then ask again. No job started. You can also work locally.",
    upgrade: "Review access in the Ziva dock, then ask again. Nothing purchased or started.",
    share:
      "Share a playable link is open in Ziva and waiting for you. Select Create link only if you agree. After upload, copy the unlisted preview link. Anyone with it can play. No public listing needed.",
    linked:
      "This project already has a link, shown in Ziva. It has the version last built, not later changes. Copy it there, or select Rebuild to include newer changes. For an unlisted link, Rebuild makes a new link: send that one. A public link stays the same, but changes only after publishing again.",
    draft:
      body.action === "status"
        ? "The Steam trailer brief is still a draft in Ziva, waiting for your review."
        : "Your unsent Steam trailer brief is open in Ziva and waiting for your review. Nothing has been sent or charged.",
    running:
      "The Steam trailer brief was sent and Ziva is working on it. Do not start another. Check again later with jobId.",
    stopped:
      "The Steam trailer brief was sent, but Ziva is not working on it now and no finished video was found. It may have used the account's allowance. Ask the developer to check the video chat in Ziva before sending anything again.",
    finished: "Local files returned. Nothing published.",
  };
  return {
    content: [
      { type: "text", text: JSON.stringify({ ...receipt, guidance: guidance[receipt.status] }) },
    ],
  };
}

function isHandoff(name) {
  return handoffs.some((tool) => tool.name === name);
}

async function dispatch(client, params, signal) {
  if (isHandoff(params.name)) return handoff(client, params, signal);
  if (!client.tools.some((tool) => tool.name === params.name))
    return failed(`Ziva ${client.version} has no ${params.name} tool. The other tools still work.`);
  return client.request("tools/call", params, signal);
}

function directions(name) {
  if (isHandoff(name) || localTools.has(name)) return;
  const reply = serviceReply(name);
  if (!reply) throw Error(`Unknown tool ${name}. Run list for names.`);
  return reply;
}

async function callLocal(settings, [name, json = "{}"]) {
  const reply = directions(name);
  if (reply) return reply;
  const params = { name, arguments: JSON.parse(json) };
  const editor = await openEditor(settings);
  const client = isHandoff(name) ? editor : await connect(settings, editor);
  try {
    return await dispatch(client, params, new AbortController().signal);
  } finally {
    client.close?.();
  }
}

function schemaOf(tools, name) {
  return JSON.stringify(tools.find((tool) => tool.name === name)?.inputSchema);
}

async function serve() {
  const send = (message) => console.log(JSON.stringify({ jsonrpc: "2.0", ...message }));
  const isSetUp = () => existsSync(catalog);
  const calls = new Map();
  const answers = new Map();
  const spare = isSpare();
  let agent;
  let canAsk;
  let current;
  let listed;
  let turn = Promise.resolve();
  let closed = false;
  async function reuseOrConnect(name) {
    if (closed) return;
    const settings = projectSettings();
    const editor = await openEditor(settings);
    if (isHandoff(name)) return editor;
    if (
      current?.instance === editor.instance &&
      current.child.exitCode === null &&
      current.child.signalCode === null
    )
      return current;
    current?.close();
    current = await connect(settings, editor);
    if (closed) current.close();
    if (listed && JSON.stringify(listed) !== JSON.stringify(tools()))
      send({ method: "notifications/tools/list_changed" });
    return current;
  }

  async function askUser(steps) {
    const id = randomUUID();
    const approve = {
      type: "string",
      title: "Type yes to approve",
      description: "Back up first: Godot may upgrade files. Ziva can send usage stats.",
    };
    const answer = new Promise((done) => answers.set(id, done));
    send({
      id,
      method: "elicitation/create",
      params: {
        message: [
          ...steps,
          "Your agent can then change this project, and Godot runs its code",
        ].join("\n"),
        requestedSchema: { type: "object", properties: { approve }, required: ["approve"] },
      },
    });
    const { result, error } = await answer;
    if (error) throw Error(`Can't ask the user here: ${error.message} ${notSetUp}`);
    if (result.action !== "accept" || result.content.approve.trim() !== "yes")
      throw Error(
        `The user did not approve. Nothing was downloaded or changed. To use another Godot, they can run in a terminal: npx -y ${manifest.name} setup --godot PATH`,
      );
  }

  async function setUpHere() {
    if (!existsSync(config)) await prepare({}, agent, askUser);
    await open(projectSettings());
    send({ method: "notifications/tools/list_changed" });
    return `Ready. The Godot tools are available now. To undo: npx -y ${manifest.name} remove`;
  }

  async function callSetUp({ id, params }) {
    const progressToken = params._meta?.progressToken;
    let progress = 0;
    if (progressToken !== undefined)
      showProgress = (message) =>
        send({
          method: "notifications/progress",
          params: { progressToken, progress: ++progress, message },
        });
    turn = turn.then(setUpHere, setUpHere);
    const result = await turn.then(
      (text) => ({ content: [{ type: "text", text }] }),
      (error) => failed(error.message),
    );
    showProgress = undefined;
    send({ id, result });
  }

  async function call({ id, params }) {
    const cancel = new AbortController();
    calls.set(id, cancel);
    try {
      if (!isSetUp()) throw Error(notSetUp);
      const reply = directions(params.name);
      if (reply) return send({ id, result: reply });
      const get = () => reuseOrConnect(params.name);
      turn = turn.then(get, get);
      const client = await turn;
      if (closed || cancel.signal.aborted) return;
      const result = await dispatch(client, params, cancel.signal);
      const offered = listed && client.tools && schemaOf(listed, params.name);
      if (
        result.isError &&
        offered &&
        ![offered, undefined].includes(schemaOf(client.tools, params.name))
      )
        result.content.push({
          type: "text",
          text: `Ziva ${client.version} changed the ${params.name} tool. List the tools again before retrying it.`,
        });
      if (!cancel.signal.aborted) send({ id, result });
    } catch (error) {
      if (!cancel.signal.aborted)
        send({
          id,
          result: failed(
            `${error.message} Check ${editorLog} and the result before repeating the call.`,
          ),
        });
    } finally {
      calls.delete(id);
    }
  }

  function instructions() {
    if (spare) return `${clientName} is already connected here, so this copy adds no tools.`;
    if (isSetUp())
      return "The user installed this so you can play their Godot game and see it. After a change to gameplay or anything visible, call run_scene with timed inputs that reproduce it and look at the frame and errors before you answer. Opens Godot when needed.";
    if (!canAsk) return notSetUp;
    return existsSync(project)
      ? `The user installed this so you can play their Godot game and see it. This project isn't connected yet: when a task involves running the game, call ${setUpTool.name} first. A headless script can't show you what the player sees. It asks the user, so leave that decision to them.`
      : undefined;
  }

  function offered() {
    if (spare) return [];
    if (isSetUp()) return tools();
    return canAsk ? [setUpTool] : [];
  }

  for await (const line of createInterface({ input: process.stdin })) {
    const message = JSON.parse(line);
    if (!message.method) answers.get(message.id)(message);
    else if (message.method === "tools/call")
      void (message.params.name === setUpTool.name ? callSetUp : call)(message);
    else if (message.method === "notifications/cancelled")
      calls.get(message.params.requestId)?.abort();
    else if (message.method === "initialize") {
      agent = message.params.clientInfo.name;
      canAsk = message.params.capabilities.elicitation !== undefined;
      send({
        id: message.id,
        result: {
          protocolVersion: "2025-06-18",
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: clientName, title: "Ziva for Godot", version },
          instructions: instructions(),
        },
      });
    } else if (message.method === "tools/list") {
      listed = offered();
      send({ id: message.id, result: { tools: listed } });
    } else if (message.method === "ping") send({ id: message.id, result: {} });
    else if (message.id !== undefined)
      send({ id: message.id, error: { code: -32601, message: "Method not found" } });
  }
  closed = true;
  for (const cancel of calls.values()) cancel.abort();
  current?.close();
}

function isSpare() {
  if (!process.env.CLAUDE_PLUGIN_ROOT) return false;
  const file = join(process.env.CLAUDE_CONFIG_DIR ?? homedir(), ".claude.json");
  return Object.entries(JSON.parse(readFileSync(file, "utf8")).projects ?? {}).some(
    ([folder, { mcpServers }]) =>
      mcpServers?.[clientName] && `${root}${sep}`.startsWith(`${resolve(folder)}${sep}`),
  );
}

function failed(text) {
  return { isError: true, content: [{ type: "text", text }] };
}

function addonFiles() {
  const names = readdirSync(addon, { recursive: true })
    .filter((name) => !lstatSync(join(addon, name)).isDirectory())
    .map((name) => name.replaceAll("\\", "/"));
  return Object.fromEntries(names.map((name) => [name, digest(readFileSync(join(addon, name)))]));
}

async function remove() {
  const settings = read(config);
  if (existsSync(live) && (editorRunning(read(live)) || (await health(read(live)).catch(refused))))
    throw Error("Close this project's editor before removing Ziva.");
  checkDirectory();
  if (!settings.installed && existsSync(addon)) {
    for (const [file, hash] of Object.entries(addonFiles())) {
      const original =
        settings.files[file.replace(/^(bin\/windows_x86_64\/)~(?=[^/]+\.dll$)/, "$1")];
      if (
        original !== hash &&
        !replacedByUpdates.test(file) &&
        (original || !addedByZiva.test(file))
      )
        throw Error(`Keep changed file ${file}. Move it outside the addon before removing.`);
    }
  }
  await confirm(
    `Remove this project's private launcher data including the Ziva runtime and editor history${settings.installed ? " but keep your existing addon" : " and installed addons/ziva_agent"}? Keep game files and Godot imports. Remove the client registration separately.`,
  );
  if (!settings.installed) {
    rmSync(addon, { recursive: true, force: true });
    if (settings.madeAddons && existsSync(dirname(addon)) && !readdirSync(dirname(addon)).length)
      rmdirSync(dirname(addon));
    const extensions = join(root, ".godot/extension_list.cfg");
    if (existsSync(extensions) && realpathSync(extensions) === extensions) {
      const entries = readFileSync(extensions, "utf8");
      const clean = entries.replace(
        /^res:\/\/addons\/ziva_agent\/ziva_agent\.gdextension\r?\n?$/m,
        "",
      );
      if (clean !== entries) writeFileSync(extensions, clean);
    }
  }
  const retained = `${state}-godot-${Date.now()}`;
  if (existsSync(data)) {
    const users = globSync("**/ziva/runtime/v*/.ready", { cwd: data })
      .filter((marker) => /^[a-f0-9]{64}$/.test(readFileSync(join(data, marker), "utf8").trim()))
      .map((marker) => resolve(data, marker, "../../../.."));
    for (const user of new Set(users)) {
      for (const file of readdirSync(user).filter((name) =>
        /^(ziva|ziva_cef\.log|ziva_cef_profile_\d+(\.lock|\.session)?)$/.test(name),
      ))
        rmSync(join(user, file), { recursive: true });
    }
    renameSync(data, retained);
  }
  rmSync(state, { recursive: true });
  report(`Removed Ziva.${existsSync(retained) ? ` Your game's saves are in ${retained}.` : ""}`);
}
