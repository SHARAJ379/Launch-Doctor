# Launch Doctor README demo. Regenerate from the repo root with:
#   npm run build && vhs assets/demo.tape
# Needs vhs (https://github.com/charmbracelet/vhs), ttyd and ffmpeg on PATH,
# PowerShell and Node 20+. The demo data is the built-in sample app (`--demo`)
# and the small clean app in assets/demo-app. Nothing real is scanned.
#
# The hidden setup below defines `launch-doctor` as the locally built CLI,
# shows only the top of each report so the grade stays on screen, and forces
# UTF-8 so the box characters render.

Output assets/demo.gif

Set Shell "powershell"
Set FontSize 15
Set Width 1500
Set Height 820
Set Padding 20
Set Theme "Catppuccin Mocha"
Set TypingSpeed 35ms
Set PlaybackSpeed 1.5
Set CursorBlink false

Hide
Type `function prompt { '$ ' }; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $env:FORCE_COLOR = '1'; function launch-doctor { node dist/src/cli.js @args 2>$null | Select-Object -First 36 }; Clear-Host`
Enter
Sleep 1s
Show

# 1. An app with the usual weekend-project mistakes
Type "launch-doctor --demo"
Enter
Sleep 11s

# 2. The same kind of app, with the mistakes fixed
Hide
Type "Clear-Host"
Enter
Sleep 300ms
Show
Type "launch-doctor assets/demo-app --offline --no-file"
Enter
Sleep 11s
