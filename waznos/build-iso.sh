#!/bin/bash
# يبني ISO نظام وزن. الاستعمال (root): waznos/build-iso.sh <مجلد linux-unpacked> <ملف.iso> [النسخة]
set -euo pipefail
APP=$(realpath "$1"); OUT=$(realpath -m "$2"); VER=${3:-dev}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=${WORK:-/tmp/waznos}
SUITE=noble
MIRROR=http://archive.ubuntu.com/ubuntu
rm -rf "$WORK"; mkdir -p "$WORK"; cd "$WORK"

apt-get update -qq
apt-get install -y -qq debootstrap squashfs-tools xorriso grub-pc-bin grub-efi-amd64-bin grub-efi-amd64-signed shim-signed mtools dosfstools >/dev/null

debootstrap --arch=amd64 --variant=minbase "$SUITE" chroot "$MIRROR"
mount --bind /dev chroot/dev; mount --bind /run chroot/run
mount -t proc proc chroot/proc; mount -t sysfs sys chroot/sys; mount -t devpts devpts chroot/dev/pts
trap 'umount -lf chroot/dev/pts chroot/proc chroot/sys chroot/dev chroot/run 2>/dev/null || true' EXIT

cat > chroot/etc/apt/sources.list <<SRC
deb $MIRROR $SUITE main restricted universe multiverse
deb $MIRROR $SUITE-updates main restricted universe multiverse
deb http://security.ubuntu.com/ubuntu $SUITE-security main restricted universe multiverse
SRC
echo wazn > chroot/etc/hostname

# RustDesk (الدعم عن بعد): آخر نسخة .deb
RD=$(curl -fsSL https://api.github.com/repos/rustdesk/rustdesk/releases/latest | python3 -c 'import json,sys; print(next((a["browser_download_url"] for a in json.load(sys.stdin)["assets"] if a["name"].endswith("-x86_64.deb")), ""))' 2>/dev/null || true)
[ -n "$RD" ] && curl -fsSL -o chroot/tmp/rustdesk.deb "$RD" || echo "rustdesk download skipped"
cat > chroot/tmp/inside.sh <<'IN'
set -e
export DEBIAN_FRONTEND=noninteractive LC_ALL=C
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  systemd-sysv dbus dbus-x11 sudo locales tzdata ca-certificates kmod udev \
  linux-image-generic linux-firmware intel-microcode amd64-microcode casper initramfs-tools zstd \
  network-manager wpasupplicant iw wireless-regdb modemmanager \
  xserver-xorg-core xserver-xorg-legacy xserver-xorg-video-all xserver-xorg-input-all xinput unclutter-xfixes xinit x11-xserver-utils x11-xkb-utils \
  openbox udiskie feh plymouth plymouth-themes at-spi2-core adwaita-icon-theme hicolor-icon-theme gnome-themes-extra \
  fonts-noto-core fonts-dejavu-core \
  cups cups-filters printer-driver-all system-config-printer python3 \
  ipp-usb avahi-daemon cups-browsed foomatic-db-compressed-ppds openprinting-ppds \
  libnss3 libgtk-3-0t64 libasound2t64 libgbm1 libxss1 libnotify4 libsecret-1-0 libdrm2 libxkbfile1 xdg-utils \
  pkexec polkitd policykit-1-gnome alsa-utils \
  squashfs-tools dosfstools e2fsprogs gdisk parted efibootmgr grub2-common grub-pc-bin grub-efi-amd64-bin grub-efi-amd64-signed shim-signed \
  systemd-timesyncd x11-xserver-utils
# الدعم عن بعد (RustDesk): إذا ما نزل منكمّل بدونو
if [ -f /tmp/rustdesk.deb ]; then apt-get install -y -qq /tmp/rustdesk.deb || echo "rustdesk skipped"; fi
locale-gen en_US.UTF-8 ar_SY.UTF-8 >/dev/null
update-locale LANG=en_US.UTF-8
ln -sf /usr/share/zoneinfo/Asia/Damascus /etc/localtime
apt-get clean
rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*
IN
chroot chroot bash /tmp/inside.sh

# البرنامج
mkdir -p chroot/opt/wazn
cp -a "$APP"/. chroot/opt/wazn/
chown root:root chroot/opt/wazn/chrome-sandbox && chmod 4755 chroot/opt/wazn/chrome-sandbox
ln -sf /opt/wazn/wazn chroot/usr/local/bin/wazn

# ملفات النظام والمستخدم
cp -a "$HERE/files"/. chroot/
mkdir -p chroot/etc/skel && cp -a "$HERE/skel"/. chroot/etc/skel/
chmod +x chroot/etc/skel/.xinitrc chroot/usr/local/bin/* 2>/dev/null || true
chown root:root chroot/etc/sudoers.d/wazn-update && chmod 440 chroot/etc/sudoers.d/wazn-update
echo "$VER" > chroot/etc/wazn-os-version
chroot chroot systemctl enable wazn-machine-id.service >/dev/null
chroot chroot systemctl enable NetworkManager >/dev/null 2>&1 || true
chroot chroot systemctl enable cups >/dev/null 2>&1 || true
chroot chroot systemctl enable wazn-printers.service avahi-daemon ipp-usb >/dev/null 2>&1 || true
chroot chroot systemctl enable systemd-timesyncd wazn-brightness.service >/dev/null 2>&1 || true
# RustDesk بيشتغل بس لما الزبون يكبس «دعم عن بعد»
chroot chroot systemctl disable rustdesk >/dev/null 2>&1 || true
chmod 755 chroot/usr/lib/cups/filter/rastertowazn
# شاشة الإقلاع: شعار وزن بدل الكتابة
chroot chroot update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth /usr/share/plymouth/themes/wazn/wazn.plymouth 300 >/dev/null
chroot chroot update-alternatives --set default.plymouth /usr/share/plymouth/themes/wazn/wazn.plymouth
chroot chroot update-initramfs -u -k all >/dev/null

umount -lf chroot/dev/pts chroot/proc chroot/sys chroot/dev chroot/run; trap - EXIT

# ISO
mkdir -p iso/casper iso/boot/grub iso/EFI/boot iso/.disk
cp chroot/boot/vmlinuz-* iso/casper/vmlinuz
cp chroot/boot/initrd.img-* iso/casper/initrd
echo "Wazn OS $VER - amd64 ($(date +%Y%m%d))" > iso/.disk/info
touch iso/.disk/base_installable
chroot chroot dpkg-query -W --showformat='${Package} ${Version}\n' > iso/casper/filesystem.manifest 2>/dev/null || true
mksquashfs chroot iso/casper/filesystem.squashfs -comp zstd -Xcompression-level 19 -e boot -noappend -quiet
du -sx --block-size=1 chroot | cut -f1 > iso/casper/filesystem.size
cp "$HERE/grub.cfg" iso/boot/grub/grub.cfg

# UEFI (Secure Boot): shim من Ubuntu ← grub الموقّع (نسخة الـCD بتدوّر على /.disk/info)
cp /usr/lib/shim/shimx64.efi.signed.latest iso/EFI/boot/bootx64.efi 2>/dev/null || cp /usr/lib/shim/shimx64.efi.signed iso/EFI/boot/bootx64.efi
cp /usr/lib/shim/mmx64.efi iso/EFI/boot/mmx64.efi
cp /usr/lib/grub/x86_64-efi-signed/gcdx64.efi.signed iso/EFI/boot/grubx64.efi
dd if=/dev/zero of=efiboot.img bs=1M count=10 status=none
mkfs.vfat -n WAZNEFI efiboot.img >/dev/null
mmd -i efiboot.img ::/EFI ::/EFI/boot
mcopy -i efiboot.img iso/EFI/boot/bootx64.efi iso/EFI/boot/mmx64.efi iso/EFI/boot/grubx64.efi ::/EFI/boot/

# BIOS
grub-mkimage -O i386-pc -p /boot/grub -o core.img biosdisk iso9660 part_msdos part_gpt normal configfile linux search search_label search_fs_file echo test ls all_video gfxterm font
cat /usr/lib/grub/i386-pc/cdboot.img core.img > iso/boot/grub/bios.img
cp -r /usr/lib/grub/i386-pc iso/boot/grub/
cp /usr/share/grub/unicode.pf2 iso/boot/grub/ 2>/dev/null || true

xorriso -as mkisofs -r -V "WAZNOS" -J -joliet-long -l -iso-level 3 \
  --grub2-mbr /usr/lib/grub/i386-pc/boot_hybrid.img -partition_offset 16 --mbr-force-bootable \
  -append_partition 2 28732ac11ff8d211ba4b00a0c93ec93b efiboot.img -appended_part_as_gpt \
  -c /boot.catalog \
  -b /boot/grub/bios.img -no-emul-boot -boot-load-size 4 -boot-info-table --grub2-boot-info \
  -eltorito-alt-boot -e '--interval:appended_partition_2:::' -no-emul-boot \
  -o "$OUT" iso
ls -la "$OUT"
