#!/bin/sh
setxkbmap -layout us,ara -option grp:alt_shift_toggle
xset s off -dpms s noblank
xsetroot -solid '#0b4f43'
exec openbox-session
