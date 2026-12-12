#!/bin/sh
setxkbmap -layout us,ara -option grp:alt_shift_toggle
xset s off -dpms s noblank
xsetroot -solid '#0b4f43'
feh --no-fehbg --bg-fill /usr/share/plymouth/themes/wazn/splash.png 2>/dev/null
exec openbox-session
