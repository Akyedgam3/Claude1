#!/bin/sh
# بيشتغل بعد تركيب تحديث نظام وزن (wazn-os-update، root): قواعد udev الجديدة (منافذ COM للشاشة الرقمية والطابعات)،
# وتعريف الطابعات المشبوكة (wazn-printers).
chmod 755 /usr/lib/cups/filter/rastertowazn 2>/dev/null || true
chown root:root /usr/lib/cups/filter/rastertowazn 2>/dev/null || true
udevadm control --reload-rules 2>/dev/null || true
udevadm trigger --subsystem-match=tty 2>/dev/null || true
systemctl daemon-reload 2>/dev/null || true
systemctl enable wazn-printers.service 2>/dev/null || true
systemctl restart cups 2>/dev/null || true
systemctl start --no-block wazn-printers.service 2>/dev/null || true
# من waznos-11: التنصيب عالقرص، الوقت والإضاءة
chmod 755 /usr/local/bin/wazn-install /usr/local/bin/wazn-sys 2>/dev/null || true
chown root:root /etc/sudoers.d/wazn-update && chmod 440 /etc/sudoers.d/wazn-update 2>/dev/null || true
systemctl enable wazn-brightness.service 2>/dev/null || true
systemctl enable systemd-timesyncd 2>/dev/null || true
