# Let Claude Code or Codex run and test your Godot game

Yes, Claude Code can run your Godot game and test it. Run `npx -y ziva-godot-mcp setup claude` in your project folder. Ziva Godot MCP then starts the game for Claude Code, presses keys, returns a screenshot and reads the errors. Ziva Godot MCP is free and needs no Ziva account.

## Claude Code writes the code for your Godot game but can't tell if it works

Claude Code reads your files, but it doesn't see the game. Give it Ziva Godot MCP with `npx -y ziva-godot-mcp setup claude` and ask it to check by playing. With Ziva Godot MCP, Claude Code plays the game, sees the bug, changes the code, plays again and looks at the new picture before it says it is done.

![The same key press before and after the fix: first the score says 0, then it says 1](https://raw.githubusercontent.com/ziva-sh/godot-mcp/main/before-after.png)

In this sample game the star disappears but the score stays at 0. Running it through Ziva Godot MCP shows the error `Node not found: "%ScoreLabel"` and a picture with "Score: 0".

## Try it

Close Godot, open a terminal in the folder with `project.godot` and run the setup command above. For Codex, end it with `codex`. In Windows PowerShell, type `npx.cmd`. Type `yes`, wait for `Done`, start your agent in the same folder and say what to test:

> When I pick up a star the score stays at 0. Fix it and check it by playing.

> Run the main scene, walk right into the first star and tell me what the score says. Don't change anything.

## What it can and can't test

- Ziva Godot MCP sends timed key presses, input actions, mouse movement, mouse clicks and clicks on buttons by their text.
- Ziva Godot MCP returns the last frame, the script errors with file and line, and whether each key press reached the game.
- Claude Code plans the keys before each run. It doesn't react while the game runs, so a fast boss fight is not a good test.
- It can't tell you whether your game is fun.

## Without an MCP server

Claude Code and Codex can run `godot --headless --path . --quit-after 300` in the terminal. That finds script errors with nothing to install and is enough for many bugs. Godot can end with exit code 0 even after a script error, so tell your agent to read the output. For rules that must always hold, write tests with https://github.com/bitwes/Gut and let the agent run them in the terminal. Ziva Godot MCP doesn't run GUT tests.

Use Ziva Godot MCP when the question is what the player sees after pressing a key.

More: [connect Codex](connect-codex-to-godot.md), [screenshots](screenshot-of-running-godot-game.md), [all settings and removal](../README.md)
