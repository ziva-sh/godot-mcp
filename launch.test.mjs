import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { promisify } from "node:util";

import manifest from "./package.json" with { type: "json" };

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "ziva-mcp-activation-test-"));
  t.after(() => rmSync(home, { recursive: true }));
  const cwd = join(home, "game");
  mkdirSync(cwd);
  const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home };
  const windows = process.platform === "win32";
  const key = createHash("sha256")
    .update(windows ? cwd.toLowerCase() : cwd)
    .digest("hex");
  const state = windows
    ? join(home, "ZivaMCP", key.slice(0, 24))
    : join(
        home,
        process.platform === "darwin"
          ? "Library/Application Support/ZivaMCP"
          : ".local/share/ziva-godot-mcp",
        key,
      );
  function launch(...args) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, "launch.mjs"), ...args], {
      cwd,
      env,
      encoding: "utf8",
      input: "yes\n",
    });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(existsSync(state), args[0] === "remove");
    return result.stderr;
  }
  return { cwd, home, state, env, launch };
}

test("piped approval cannot download Godot or install into a blank project", (t) => {
  const { cwd, launch } = fixture(t);
  const output = launch("setup", "shell", "--download");
  assert.match(
    output,
    /Create a small starter game[^]*Download Godot 4\.8[^]*Failed: .*interactive terminal/,
  );
  assert.deepEqual(readdirSync(cwd), []);
});

test("a parent with two projects cannot silently choose either", (t) => {
  const { cwd, launch } = fixture(t);
  for (const name of ["first", "second"]) {
    mkdirSync(join(cwd, name));
    writeFileSync(join(cwd, name, "project.godot"), "");
  }
  const output = launch("setup");
  assert.match(output, /first[\\/]project.godot/);
  assert.match(output, /second[\\/]project.godot/);
});

test("newer project features cannot be opened with an older engine", (t) => {
  const { cwd, launch } = fixture(t);
  writeFileSync(
    join(cwd, "project.godot"),
    'config/features=PackedStringArray("4.9")\nrun/main_scene="res://game.tscn"',
  );
  assert.match(launch("setup", "shell", "--download"), /project: 4\.9/);
  assert.deepEqual(readdirSync(cwd), ["project.godot"]);
});

test("a closed editor offers local tools and directions but cannot dispatch metered work", (t) => {
  const { cwd, env, state } = fixture(t);
  const denied = [
    "generate_music",
    "api_request",
    "future_tool",
    "asset_library",
    "search_docs",
    "setup_multiplayer",
  ];
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "project.json"), JSON.stringify({ project: cwd }));
  writeFileSync(
    join(state, "tools.json"),
    JSON.stringify({
      project: cwd,
      tools: ["read", "run_scene", "edit_file", ...denied].map((name) => ({ name })),
    }),
  );
  const input =
    [
      { id: 1, method: "tools/list" },
      { id: 2, method: "tools/call", params: { name: "make_gameplay_short" } },
      ...denied.map((name, i) => ({ id: i + 3, method: "tools/call", params: { name } })),
    ]
      .map((message) => JSON.stringify({ jsonrpc: "2.0", ...message }))
      .join("\n") + "\n";
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "launch.mjs"), "serve"], {
    cwd,
    env,
    encoding: "utf8",
    input,
  });
  assert.equal(result.status, 0, result.stderr);
  const [list, guide, ...blocked] = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).result);
  const { read, run_scene, edit_file } = Object.fromEntries(
    list.tools.map((tool) => [tool.name, tool]),
  );
  assert.deepEqual(
    [read.annotations, run_scene.annotations, edit_file.annotations],
    [{ readOnlyHint: true }, undefined, undefined],
  );
  assert.ok(!list.tools.some((tool) => denied.includes(tool.name)));
  assert.match(guide.content[0].text, /Not started/);
  assert.match(guide.content[0].text, /video offer/);
  assert.equal(blocked.length, denied.length);
  for (const reply of blocked) {
    assert.equal(reply.isError, true);
    assert.match(reply.content[0].text, /Unknown tool/);
  }
  assert.equal(existsSync(join(state, "editor.json")), false);
});

test("a folder that was never set up connects with no tools and says what to run", (t) => {
  const { cwd, env, launch } = fixture(t);
  const input = ["initialize", "tools/list"]
    .map((method, id) => `${JSON.stringify({ jsonrpc: "2.0", id, method })}\n`)
    .join("");
  const { status, stdout } = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "launch.mjs"), "serve"],
    { cwd, env, encoding: "utf8", input },
  );
  const [hello, list] = stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).result);
  assert.equal(status, 0);
  assert.match(hello.instructions, /isn't set up.*godot-mcp setup/);
  assert.deepEqual(list.tools, []);
  assert.match(launch("open"), /isn't set up/);
});

async function dock(t, respond, version = manifest.plugin.version) {
  const { home, cwd, state, env } = fixture(t);
  const owner = join(state, "data", "Studio", "nested game", "ziva");
  const write = (path, value) => writeFileSync(path, JSON.stringify(value));
  mkdirSync(owner, { recursive: true });
  write(join(state, "project.json"), { project: cwd });
  write(join(state, "tools.json"), { project: cwd, tools: [] });
  mkdirSync(join(cwd, "addons/ziva_agent/versions"), { recursive: true });
  writeFileSync(join(cwd, "addons/ziva_agent/versions/current"), version);
  const handshake = join(state, "test.json");
  write(join(owner, "sidecar-owner.json"), { project: cwd, editorPid: process.pid });
  const calls = [];
  const server = createServer(async (req, res) => {
    if (req.url === "/api/global/zivaHealth")
      return res.end(
        JSON.stringify({
          handshakeFile: handshake,
          version,
          sidecarInstanceId: process.pid + "-1",
          godotBridgeConnected: true,
          initPayloadReady: true,
        }),
      );
    assert.equal(req.url, "/api/devlog/handoff");
    let input = "";
    for await (const part of req) input += part;
    calls.push(JSON.parse(input));
    const reply = respond(calls.length, home);
    res.statusCode = reply.code ?? 200;
    res.end(JSON.stringify({ project: cwd, ...reply }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  write(join(state, "editor.json"), {
    project: cwd,
    pid: process.pid,
    port: server.address().port,
    handshake,
  });
  const call = (arg, name = "share_playable_web_link") =>
    promisify(execFile)(
      process.execPath,
      [join(import.meta.dirname, "launch.mjs"), "call", name, JSON.stringify(arg)],
      { cwd, env },
    );
  return { call, calls, cwd, home };
}

test("only a confirmed old dock gets directions; failed or mismatched calls are not retried", async (t) => {
  const { call, calls, cwd, home } = await dock(
    t,
    (n, other) =>
      [
        { code: 404 },
        { code: 500, message: "A web build is running. Try again when it finishes." },
        { code: 503 },
        { project: other, status: "share" },
        { status: "share" },
        { status: "draft", jobId: "unsent" },
        { status: "linked" },
        { status: "running", jobId: "unsent" },
        { status: "stopped", jobId: "unsent" },
        { status: "stopped", jobId: "another" },
      ][n - 1],
  );
  await assert.rejects(call({ project: home }), /Use .*web review/);
  const { stdout } = await call({});
  assert.match(stdout, /Open preview/);
  assert.match(stdout, /without asking again/);
  assert.match(stdout, /Do not approve publication/);
  await assert.rejects(call({}), (error) => {
    assert.match(error.stderr, /A web build is running\. Try again when it finishes\./);
    assert.doesNotMatch(error.stderr, /HTTP 500/);
    return true;
  });
  await assert.rejects(call({}), /HTTP 503/);
  await assert.rejects(call({}), /project mismatch/);
  const review = await call({});
  assert.match(review.stdout, /Share a playable link is open in Ziva/);
  assert.match(review.stdout, /Create link only if you agree/);
  assert.doesNotMatch(review.stdout, /Older docks|Not started/);
  assert.deepEqual(calls, Array(5).fill({ project: cwd, action: "share" }));
  const brief = { requestId: "one", text: "Show the pickup." };
  const draft = await call(brief, "make_steam_trailer");
  assert.match(draft.stdout, /unsent Steam trailer brief is open in Ziva/);
  assert.deepEqual(calls[5], { project: cwd, action: "trailer", ...brief });
  assert.match((await call({})).stdout, /already has a link.*version last built/);
  const job = { jobId: "unsent" };
  for (const state of [/working on it/, /may have used/]) {
    const { stdout } = await call(job, "make_steam_trailer");
    assert.match(stdout, state);
    assert.doesNotMatch(stdout, /Nothing has been sent/);
  }
  await assert.rejects(call(job, "make_steam_trailer"), /different trailer job/);
});

test("a newer plugin's unknown reply is passed on, never as success", async (t) => {
  const reply = { status: "queued", note: "Your link is waiting for a slot." };
  const { call } = await dock(t, () => reply, "v99.0.0");
  await assert.rejects(call({}), (error) => {
    const result = JSON.parse(error.stdout);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Your link is waiting for a slot/);
    return true;
  });
});

test("a running plugin older than the minimum is refused with the way to update", async (t) => {
  const { call, calls } = await dock(t, () => ({ status: "share" }), "v3.4.3");
  await assert.rejects(call({}), /v3\.4\.3 is too old.*Restart to apply/);
  assert.equal(calls.length, 0);
});

test("play together passes instructions then opens review only for this project", async (t) => {
  const instructions = "Synchronize the host's score and pickups.";
  const { call, calls, cwd } = await dock(
    t,
    (n, other) =>
      [
        { status: "instructions", instructions },
        { project: other, status: "together" },
        { status: "together" },
        { status: "instructions", instructions: "" },
        { code: 404 },
      ][n - 1],
  );
  const file = join(cwd, "project.godot");
  const original = "config_version=5\n";
  writeFileSync(file, original);
  const play = async (args) =>
    JSON.parse((await call(args, "play_online_with_friends")).stdout).content[0].text;
  for (const arg of [
    { ready: false },
    { room: "guest" },
    { account: "a" },
    { relay: "other" },
    { project: cwd },
  ])
    await assert.rejects(play(arg), /ready/);
  const brief = JSON.parse(await play({}));
  assert.equal(brief.instructions, instructions);
  assert.match(brief.guidance, /ready/);
  await assert.rejects(play({ ready: true }), /project mismatch/);
  const review = JSON.parse(await play({ ready: true }));
  assert.match(review.guidance, /Create room link/);
  assert.match(review.guidance, /not online/);
  await assert.rejects(play({}), /instructions/);
  assert.match(await play({}), /update/i);
  assert.deepEqual(
    calls,
    [false, true, true, false, false].map((ready) => ({ project: cwd, action: "together", ready })),
  );
  assert.equal(readFileSync(file, "utf8"), original);
});

const fakeGodot = `#!${process.execPath}
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const env = process.env;
const project = process.argv.at(-1);
const owner = join(env[{ darwin: "HOME", linux: "XDG_DATA_HOME" }[process.platform]], "ziva");
const version = readFileSync(join(project, "addons/ziva_agent/versions/current"), "utf8").trim();
const folder = { darwin: "macos", linux: "linux_x86_64" }[process.platform];
const bin = join(owner, "runtime", version, "zivacode", folder);
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "zivacode"), readFileSync(join(project, "bridge.cjs")));
chmodSync(join(bin, "zivacode"), 0o755);
writeFileSync(env.ZIVA_BRIDGE_HANDSHAKE_FILE, JSON.stringify({ pid: process.pid }));
writeFileSync(join(owner, "sidecar-owner.json"), JSON.stringify({ project, editorPid: process.pid }));
writeFileSync(join(project, "starts"), version + "\\n", { flag: "a" });
const server = createServer((req, res) => {
  if (req.url === "/restart") {
    res.end();
    rmSync(env.ZIVA_BRIDGE_HANDSHAKE_FILE);
    server.close(() => {
      const next = "setTimeout(() => require('node:child_process').spawn(process.argv[1], ['-e', '--path', process.argv[2]], { detached: true, stdio: 'ignore' }).unref(), 1500)";
      spawn(process.execPath, ["-e", next, process.argv[1], project], { detached: true, stdio: "ignore" }).unref();
      process.exit(0);
    });
    return server.closeAllConnections();
  }
  const health = {
    handshakeFile: env.ZIVA_BRIDGE_HANDSHAKE_FILE,
    version,
    sidecarInstanceId: process.pid + "-1",
    godotBridgeConnected: true,
    initPayloadReady: true,
  };
  const room = { project, status: "together" };
  res.end(JSON.stringify(req.url === "/api/global/zivaHealth" ? health : room));
}).listen(Number(env.ZIVA_SIDECAR_PORT), "127.0.0.1");
`;

const fakeBridge = `#!${process.execPath}
const version = __dirname.split("/").find((part) => /^v\\d/.test(part));
const { tools } = JSON.parse(require("node:fs").readFileSync(process.cwd() + "/tools-" + version + ".json", "utf8"));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  const text = params?.name === "get_scene_tree" ? "<scene_tree>" : params?.arguments?.old ? "Unknown argument old." : version + " ran " + params?.name;
  const result = method === "tools/list" ? { tools } : { content: [{ type: "text", text }], isError: text.startsWith("Unknown") };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
});
`;

function installed(t, version) {
  const { cwd, env, state, launch } = fixture(t);
  const engine = join(state, "godot");
  const versions = join(cwd, "addons/ziva_agent/versions");
  const select = (next) => writeFileSync(join(versions, "current"), `${next}\n`);
  const toolsOf = (next, tools) =>
    writeFileSync(join(cwd, `tools-${next}.json`), JSON.stringify({ tools }));
  mkdirSync(versions, { recursive: true });
  mkdirSync(state, { recursive: true });
  select(version);
  toolsOf(version, []);
  writeFileSync(join(cwd, "project.godot"), 'run/main_scene="res://main.tscn"');
  writeFileSync(join(cwd, "bridge.cjs"), fakeBridge);
  writeFileSync(engine, fakeGodot);
  chmodSync(engine, 0o755);
  writeFileSync(join(state, "project.json"), JSON.stringify({ project: cwd, engine }));
  writeFileSync(join(state, "tools.json"), JSON.stringify({ project: cwd, tools: [] }));
  const editor = () => {
    const session = JSON.parse(readFileSync(join(state, "editor.json"), "utf8"));
    const { pid } = JSON.parse(readFileSync(session.handshake, "utf8"));
    return { ...session, pid };
  };
  const stop = async () => {
    const { pid, port } = editor();
    process.kill(pid);
    while (await fetch(`http://127.0.0.1:${port}`).catch(() => false));
    return pid;
  };
  const starts = () => readFileSync(join(cwd, "starts"), "utf8").trim().split("\n");
  return { cwd, env, launch, select, toolsOf, editor, stop, starts };
}

const posix = { skip: process.platform === "win32" };

test("a room request opens Godot when it was never opened or has been closed", posix, async (t) => {
  const { cwd, env, stop } = installed(t, manifest.plugin.version);
  const opened = [];
  for (const _ of ["never opened", "closed"]) {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        join(import.meta.dirname, "launch.mjs"),
        "call",
        "play_online_with_friends",
        '{"ready":true}',
      ],
      { cwd, env },
    );
    opened.push(await stop());
    assert.match(stdout, /Create room link/);
  }
  assert.notEqual(opened[0], opened[1]);
});

test(
  "a connected client survives an update, then a rollback, without a second editor",
  posix,
  async (t) => {
    const pinned = manifest.plugin.version;
    const tool = (name, properties = {}) => ({ name, inputSchema: { type: "object", properties } });
    const { cwd, env, select, toolsOf, editor, stop, starts } = installed(t, pinned);
    toolsOf(pinned, [tool("glob"), tool("grep_code"), tool("read", { old: {} })]);
    toolsOf("v99.0.0", [tool("glob"), tool("read", { path: {} }), tool("publish_game")]);
    const server = spawn(process.execPath, [join(import.meta.dirname, "launch.mjs"), "serve"], {
      cwd,
      env,
      stdio: ["pipe", "pipe", "ignore"],
    });
    t.after(() => server.kill());
    const waiting = new Map();
    const notices = [];
    createInterface({ input: server.stdout }).on("line", (line) => {
      const message = JSON.parse(line);
      if (message.id === undefined) notices.push(message.method);
      else waiting.get(message.id)(message.result);
    });
    const ask = (method, params) =>
      new Promise((done) => {
        const id = waiting.size;
        waiting.set(id, done);
        server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });
    const call = async (name, args = {}) => {
      const { content, isError } = await ask("tools/call", { name, arguments: args });
      return { text: content.map((item) => item.text).join(" "), isError: isError === true };
    };
    const names = async () => (await ask("tools/list")).tools.map((item) => item.name);
    const update = async (version) => {
      select(version);
      await fetch(`http://127.0.0.1:${editor().port}/restart`);
    };

    assert.deepEqual(await call("glob"), { text: `${pinned} ran glob`, isError: false });
    assert.ok((await names()).includes("grep_code"));
    await update("v99.0.0");
    assert.deepEqual(await call("glob"), { text: "v99.0.0 ran glob", isError: false });
    assert.deepEqual(notices, ["notifications/tools/list_changed"]);
    const missing = await call("grep_code");
    assert.equal(missing.isError, true);
    assert.match(missing.text, /^Ziva v99\.0\.0 has no grep_code tool\. .*other tools/);
    const changed = await call("read", { old: 1 });
    assert.equal(changed.isError, true);
    assert.match(changed.text, /Unknown argument old\. Ziva v99\.0\.0 changed the read tool/);
    assert.match((await call("publish_game")).text, /Unknown tool/);
    const listed = await names();
    assert.ok(listed.includes("read") && !listed.includes("grep_code"));
    assert.ok(!listed.includes("publish_game"));
    await update(pinned);
    assert.deepEqual(await call("grep_code"), { text: `${pinned} ran grep_code`, isError: false });
    assert.deepEqual(starts(), [pinned, "v99.0.0", pinned]);
    await stop();
  },
);

test("an installed plugin older than the minimum is refused, a newer one is not", (t) => {
  const { cwd, launch } = fixture(t);
  const versions = join(cwd, "addons/ziva_agent/versions");
  mkdirSync(versions, { recursive: true });
  writeFileSync(join(cwd, "project.godot"), 'run/main_scene="res://main.tscn"');
  const setup = (version) => {
    writeFileSync(join(versions, "current"), `${version}\n`);
    return launch("setup", "shell", "--download");
  };
  assert.match(setup("v3.4.3"), /v3\.4\.3 is too old.*Restart to apply/);
  assert.match(setup("not-ziva"), /not a Ziva plugin/);
  assert.match(setup("v3.10.0-1"), /already in addons\/ziva_agent \(v3\.10\.0-1\)/);
});

test("removal covers what updates added and refuses anything else", (t) => {
  const { cwd, state, launch } = fixture(t);
  const addon = join(cwd, "addons/ziva_agent");
  const folder = "bin/windows_x86_64";
  const mirror = join(addon, folder, "~plugin.dll");
  const hash = (text) => createHash("sha256").update(text).digest("hex");
  mkdirSync(join(addon, folder), { recursive: true });
  mkdirSync(state, { recursive: true });
  writeFileSync(join(addon, folder, "plugin.dll"), "installed");
  writeFileSync(
    join(state, "project.json"),
    JSON.stringify({
      project: cwd,
      installed: false,
      files: {
        [`${folder}/plugin.dll`]: hash("installed"),
        "versions/current": hash("v3.4.4"),
        "versions/v3.4.4/scripts/capture.gd": hash("installed"),
      },
    }),
  );
  writeFileSync(mirror, "installed");
  assert.match(launch("remove"), /interactive terminal/);
  const kept = (file) => assert.match(launch("remove"), new RegExp(`Keep changed file ${file}`));
  writeFileSync(mirror, "user data");
  kept(`${folder}/~plugin.dll`);
  rmSync(mirror);
  const put = (file, text = "") => {
    mkdirSync(join(addon, file, ".."), { recursive: true });
    writeFileSync(join(addon, file), text);
  };
  put("versions/v3.4.4/scripts/capture.gd", "installed");
  put("versions/current", "v3.4.5");
  put("versions/v3.4.5/bin/windows_x86_64/ziva_core.dll");
  put("versions/v3.4.5/scripts/capture.gd");
  put("versions/v3.4.5/dock_ready");
  put("versions/v3.4.6.tmp.42/manifest.json");
  put(`${folder}/libziva_agent.windows.release.x86_64.dll`);
  assert.match(launch("remove"), /interactive terminal/);
  for (const file of ["versions/v3.4.5/notes.txt", "my_tool.gd"]) {
    put(file);
    kept(file);
    rmSync(join(addon, file));
  }
  put("versions/v3.4.4/scripts/capture.gd", "edited by the user");
  kept("versions/v3.4.4/scripts/capture.gd");
});

test("a UID main scene must resolve to exactly one file", (t) => {
  const { cwd, launch } = fixture(t);
  writeFileSync(join(cwd, "project.godot"), 'run/main_scene="uid://game"');
  writeFileSync(join(cwd, "main.tscn"), '[gd_scene format=3 uid="uid://game"]');
  assert.match(launch("setup", "shell", "--download"), /interactive terminal/);
  writeFileSync(join(cwd, "copy.tscn"), '[gd_scene format=3 uid="uid://game"]');
  assert.match(launch("setup", "shell", "--download"), /Choose one main scene/);
});
