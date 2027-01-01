# Connect Codex to Godot, also on Windows

To connect Codex to Godot, run `npx -y ziva-godot-mcp setup codex` in your project folder. To set up Godot MCP with ChatGPT Codex on Windows, run `npx.cmd -y ziva-godot-mcp setup codex` in PowerShell. With Ziva Godot MCP, Codex runs your Godot game, presses keys, looks at a screenshot, reads the errors and edits scenes and scripts. Ziva Godot MCP is free and needs no Ziva account and no API key. You use the ChatGPT plan you already have.

## Set up Godot MCP with Codex on Windows

1. Install Node.js 22.16 or newer from https://nodejs.org.
2. Install Codex with `npm.cmd install -g @openai/codex`, run `codex.cmd` once and sign in with ChatGPT.
3. Commit or back up your Godot project, then close Godot.
4. Open the project folder in Explorer, type `powershell` in the address bar and press Enter.
5. Run `npx.cmd -y ziva-godot-mcp setup codex`, read what it will change and type `yes`.
6. When you see `Done`, start Codex in the same folder with `codex.cmd`.

Ziva Godot MCP downloads about 210 MB, adds its plugin to `addons/ziva_agent`, opens Godot and adds itself to Codex. You don't edit `config.toml`.

## Set up Godot MCP with Codex on Linux or Mac

Open a terminal in the folder with `project.godot` and run `npx -y ziva-godot-mcp setup codex`. Type `yes`, wait for `Done` and start `codex` in the same folder.

## Check that Codex sees Godot

`codex mcp list` should show `ziva-godot-mcp` as `enabled`. Then ask Codex:

> Use ziva-godot-mcp to run my main scene for two seconds. Tell me what the last frame shows and list any script errors. Don't edit anything yet.

Ziva Godot MCP opens Godot if it is closed. Codex asks before it runs your game or changes something. Choose **Allow for this session** to answer once.

## When it doesn't work

- **"npx.ps1 cannot be loaded because running scripts is disabled on this system":** type `npx.cmd` instead of `npx`, and `codex.cmd` instead of `codex`. You don't need to change your Windows settings.
- **Codex has no Godot tools:** start Codex in the folder where you ran setup. Each Godot project needs its own setup.
- **"Godot exited (1)" on Linux:** you set it up with version 1.0.0. Run `npx -y ziva-godot-mcp@latest setup codex` again.
- **Setup lists several Godot programs:** add `--godot "C:\path\to\Godot.exe"`, or `--download` to let setup fetch Godot 4.8.
- **C# projects:** Ziva Godot MCP stops at setup, because it supports GDScript projects only.

## What we tested

On 31 December 2026, setup of Ziva Godot MCP 1.0.0 took 56 seconds on Windows 11 with a fast connection, and Codex listed the server as enabled. Codex then ran a sample game on that Windows PC, found out why the score stayed at 0, changed one line and played again until the score was 3. In that last test Codex itself ran on a Linux PC and controlled Godot on the Windows PC.

## Do you need an MCP server for this?

Not for writing code. Codex can edit Godot's text files and run `godot --headless` from your project folder on its own. Add Ziva Godot MCP when Codex should press keys in the game and look at the result.

More: [screenshots of the running game](screenshot-of-running-godot-game.md), [let it test your game](run-and-test-godot-game.md), [all settings and removal](../README.md)
