# How Claude Code takes a screenshot of your running Godot game

To let Claude Code take a screenshot of your running Godot game, run `npx -y ziva-godot-mcp setup claude` in your project folder. Claude Code then starts the game through Ziva Godot MCP, holds the keys it needs and gets the last frame back as a picture, together with the errors. Ziva Godot MCP is free and needs no Ziva account for screenshots. It works the same in Codex.

## Set it up

Close Godot, open a terminal in the folder with `project.godot` and run `npx -y ziva-godot-mcp setup claude`. Type `yes`, wait for `Done`, then start `claude` in the same folder. In Windows PowerShell, type `npx.cmd`. For Codex, end it with `codex`.

## Ask for a screenshot

> Run my main scene, hold the right arrow key for half a second and tell me what the game looks like after that.

This is a frame Claude Code got back from the sample game:

![A frame of a running Godot game that Ziva Godot MCP returned to Claude Code: the first star is gone, but the score still says 0](screenshot-from-claude-code.png)

Claude Code calls the tool `run_scene` of Ziva Godot MCP. For the picture above it sent:

```json
{
  "scene_path": "res://main.tscn",
  "duration_ms": 1500,
  "inputs": [{ "action": "ui_right", "at_ms": 300, "hold_ms": 600 }]
}
```

## Good to know

- Ziva Godot MCP returns one picture per run: the last frame. For a later moment, ask for a longer run. For several moments, ask for several runs.
- Claude Code starts the game itself. Ziva Godot MCP doesn't take pictures of a game you started and are playing by hand.
- For a picture of the Godot editor instead of the game, ask for `get_screenshot`.
- The picture can be smaller than your game window, so small text can be hard to read.

## Without an MCP server

Godot can save pictures on its own, and Claude Code can open them. This needs no installation:

```sh
godot --path . --write-movie shot.png --quit-after 60
```

This opens the game window, saves 60 pictures (`shot00000000.png` and so on) and closes. Leave out `--headless`: with it, Godot has no picture to save. The game runs without key presses, so this shows the start of a scene and not what happens after a move.

More: [let it test your game](run-and-test-godot-game.md), [connect Codex](connect-codex-to-godot.md), [all settings and removal](../README.md)
