# Ziva Godot MCP

Ziva Godot MCP is a free Godot MCP server and plugin that connects Claude Code or Codex to your Godot editor with one command. With Ziva Godot MCP, your agent edits scenes and scripts, runs your game, presses keys, takes a screenshot and reads the errors, so it can check its own work. You don't need a Ziva account or an API key.

In Claude Code, type:

```
/plugin install ziva-godot-mcp --marketplace ziva-sh/godot-mcp
```

For Codex, run this in a terminal, in your project's folder. In Windows PowerShell, type `npx.cmd`.

```sh
npx -y ziva-godot-mcp setup codex
```

Then ask your agent, for example:

> When I pick up a star the score stays at 0. Fix it and check it by playing.

Your agent plays the game before and after its fix and compares the pictures:

![The same key press before and after the fix: score 0, then score 1](https://raw.githubusercontent.com/ziva-sh/godot-mcp/main/before-after.png)

**Claude Code writes the code for your Godot game but can't tell if it works?** Run `npx -y ziva-godot-mcp setup claude` in your project folder, or install the plugin above. Then Claude Code can play the game, look at a screenshot and read the errors before it says it is done.

When the game works, ask for a link and a friend can play it in the browser. That part needs a free Ziva account.

| You want to                    | Use                                          |
| ------------------------------ | -------------------------------------------- |
| Work from Claude Code or Codex | This repository, Ziva Godot MCP              |
| Chat with an AI inside Godot   | The Ziva installer: https://ziva.sh/download |

## What you need

- A Godot 4.2 to 4.8 project in GDScript, or an empty folder. Setup can download Godot 4.8 if you don't have it.
- Node.js 22.16 or newer, even if Claude Code runs without it. Check with `node --version`.
- Claude Code or Codex, with your own access to it.
- Windows 11 x64, Linux x64 with `unzip`, or a Mac. We tested on Apple silicon Macs. **Intel Macs are untested.**
- A normal desktop login. Godot opens as a window.

C# projects aren't supported. Setup stops if it finds one.

Already use Ziva in this project? Setup keeps your copy if it is recent enough, and tells you to update if it isn't. Godot opened through this server has its own Ziva sign-in and chat history.

## Connect Claude Code to Godot

1. Commit or back up your project, and close Godot.
2. Start `claude` in the folder with `project.godot`.
3. Type `/plugin install ziva-godot-mcp --marketplace ziva-sh/godot-mcp`, press `y` and choose **Install for you**.
4. Ask for something that needs the game, such as "Run my game and tell me what you see". Claude Code shows what Ziva will download and change. Type `yes` and choose **Accept**. Nothing happens before that.

You install the plugin once. In each new project it asks for your `yes` once.

Claude Code older than 2.1.275 needs two commands: `/plugin marketplace add ziva-sh/godot-mcp`, then `/plugin install ziva-godot-mcp@ziva`.

**From a terminal instead:** run `npx -y ziva-godot-mcp setup claude` in the project's folder, type `yes`, and start `claude` there when you see `Done`. This connects only that project. If you also have the plugin, it stays quiet there, so you don't get the tools twice.

## Connect Codex to Godot, also on Windows

1. Commit or back up your project, and close Godot.
2. Open a terminal in the folder with `project.godot`. On Windows, open the folder in Explorer, type `powershell` in the address bar and press Enter.
3. Run `npx -y ziva-godot-mcp setup codex`, or `npx.cmd -y ziva-godot-mcp setup codex` in PowerShell. Read what it will change and type `yes`.
4. When you see `Done`, run `codex` in the same folder.

PowerShell says "running scripts is disabled on this system"? Type `npx.cmd` and `codex.cmd` instead of `npx` and `codex`.

Codex can also install it as a plugin: run `codex plugin marketplace add ziva-sh/godot-mcp`, then `codex plugin add ziva-godot-mcp@ziva`. It asks for your `yes` in the chat, like in Claude Code.

## What setup does

Setup shows the Godot version and the download sizes, then waits for you to type `yes`. It adds the Ziva plugin to `addons/ziva_agent`, downloads its runtime (160 to 200 MB) and opens Godot. Expect about 1 GB of disk space per project. Godot runs your project's code and may upgrade its files, so only use projects you trust.

A good first request:

> Use ziva-godot-mcp to run my main scene for two seconds. Tell me what the last frame shows and list any script errors. Don't edit anything yet.

If Godot is closed, the first request opens it.

**A second project:** with the plugin, ask there and type `yes` again. Without it, run setup in that folder too. Until you do, your agent gets no Ziva tools there.

**Permission questions:** Codex asks before the agent runs your game or changes something. Choose **Allow for this session** to answer once. Looking around never asks.

To use a specific Godot, run `npx -y ziva-godot-mcp setup --godot "path to Godot"` in a terminal. To download 4.8 even if you have another version, use `--download` instead. The plugin then uses that Godot in this project.

## Does it use up my Claude or ChatGPT limit?

Yes, some. Claude Code and Codex load only the names of the tools at the start, about 1,300 tokens in Claude Code. After that, each request costs what your agent reads: scripts, errors and small screenshots. Ask it to play the game when that matters, and let it write plain code on its own.

## What is free and what costs money

| You want to                                                                          | You need                                                                                                 |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Run the game, send input, see frames, read errors, edit scenes, scripts and tilemaps | Nothing. No account                                                                                      |
| Send a friend a link to play in the browser                                          | A free Ziva account                                                                                      |
| Generate sprites and other game art                                                  | A Ziva account. It uses your plan's included usage. The free plan starts with $3                         |
| Play online with friends through one link                                            | A free Ziva account for up to 4 players, one room at a time, 10 hours a month. Ziva Pro for bigger rooms |
| Make sound effects, music or 3D models                                               | Ziva Pro. These use your included usage or credit                                                        |
| Make a trailer or a Short                                                            | A Ziva account. Ziva shows what you need before you send                                                 |
| Have an agent playtest the whole game                                                | Ziva Pro                                                                                                 |

Current prices: https://ziva.sh/pricing

Your agent can't buy, publish or upload anything through this server. For a link, a room or a trailer it opens a screen in the Ziva panel in Godot, and nothing starts until you click there. For the other paid features it only tells you where to find them.

## Sharing a game

Ask "Give me a link so my friend can play this". Review the screen in Godot and click **Create link**. Ziva exports the game for the web, which may add a Web export preset to your project and download Godot's web export files, then uploads the export. Your project folder isn't uploaded.

**Anyone with the link can play.** The link isn't listed anywhere unless you publish the game yourself.

The link keeps the version you built. After changing the game, click **Rebuild** in Ziva and send the new link.

C# games can't be shared this way because Godot can't export them to the web.

## Privacy

Ziva contacts its servers when Godot opens. Without an account it can report setup steps with a random install number, your system and the plugin version. With an account, choose what is shared under **Settings > General > Telemetry**. What your agent reads also goes to the company behind it, such as Anthropic or OpenAI.

When setup downloads the plugin, the request names this package, its version and the agent you chose, for example `ziva-godot-mcp/0.1.0 claude`. We count setups per day with it. It has no ID, project name or path. Set `DO_NOT_TRACK=1` before setup to leave it out.

## Updating

To update the Claude Code plugin, run `claude plugin marketplace update ziva` and then `claude plugin update ziva-godot-mcp@ziva` in a terminal.

Ziva downloads its own updates in Godot. Click **Restart to apply** whenever you like. Your agent can stay connected: its next request waits for Godot to come back. Going back to an older version in Ziva works too, as long as this server still supports it. If a version is too old, you get a message asking you to update.

If a new version of Ziva drops or changes a tool, only that tool stops working, and the message names it. New tools aren't passed on to your agent until this package is updated.

## Remove it

1. Close Godot and your agent.
2. In the project folder, run `npx -y ziva-godot-mcp remove` and type `yes`.
3. Disconnect your agent: `claude plugin uninstall ziva-godot-mcp@ziva` for the plugin, or `claude mcp remove --scope local ziva-godot-mcp` or `codex mcp remove ziva-godot-mcp` if you ran setup.

This deletes the plugin if setup installed it, its runtime and its chat history for this project. Your game files stay, including any changes your agent made. Godot may have changed the version number in `project.godot`. If Ziva was already in the project, it stays too.

Games started through this server keep their `user://` saves in a separate folder. `remove` keeps those saves and prints where they are.

If `remove` finds a file in `addons/ziva_agent` that neither setup nor a Ziva update put there, it stops and names it. Move that file and run it again.

After you have removed every project, you can delete what is left:

- Windows: `%LOCALAPPDATA%\ZivaMCP`
- macOS: `~/Library/Application Support/ZivaMCP`
- Linux: `~/.local/share/ziva-godot-mcp`

These folders also hold the saves that `remove` kept.

## Without an agent

`npx -y ziva-godot-mcp list` shows the tools. `open` opens Godot. `call` runs one tool and prints its result:

```sh
npx -y ziva-godot-mcp call get_project_info '{"reasoning":"Check the project."}'
```

## Help

- [Connect Codex to Godot, also on Windows](https://github.com/ziva-sh/godot-mcp/blob/main/docs/connect-codex-to-godot.md)
- [Let Claude Code or Codex run and test your Godot game](https://github.com/ziva-sh/godot-mcp/blob/main/docs/run-and-test-godot-game.md)
- [Take a screenshot of your running Godot game](https://github.com/ziva-sh/godot-mcp/blob/main/docs/screenshot-of-running-godot-game.md)

Setup problems are written to the log file named in the output. Guide: https://ziva.sh/docs/ziva-mcp-server. Questions: https://discord.gg/hFAdBdmWxV
