Output assets/readme/smoke-demo.gif

Set Shell "powershell"
Set FontSize 16
Set Width 1060
Set Height 450
Set Padding 22
Set Margin 12
Set MarginFill "#0C110F"
Set BorderRadius 12
Set WindowBar Colorful
Set Framerate 15
Set TypingSpeed 40ms
Set PlaybackSpeed 1.0

Hide
Type "function prompt { 'PS blind-apex> ' }; cls"
Enter
Sleep 2s
Show

Sleep 400ms
Type "npm.cmd run typecheck; npm.cmd run lint; npm.cmd test"
Sleep 250ms
Enter
Wait+Screen@30s /19 passed/
Sleep 2.5s
