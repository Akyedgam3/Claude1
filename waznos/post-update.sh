#!/bin/sh
# بيشتغل بعد تركيب تحديث نظام وزن (wazn-os-update، root): قواعد udev الجديدة (منافذ COM للشاشة الرقمية)
udevadm control --reload-rules 2>/dev/null || true
udevadm trigger --subsystem-match=tty 2>/dev/null || true
