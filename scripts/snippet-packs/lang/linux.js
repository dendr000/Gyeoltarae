// Copyright (c) dendr000. MIT License.

// Linux 상용구 — 리눅스 명령(셸 기본 명령은 Bash 폴더에 있으므로 겹치지 않게 그 밖의 것), 설정 파일·로그 이름, 시그널,
// 환경 변수, systemd 유닛 항목, 자주 쓰는 명령 묶음. 코드블록 이름은 `Linux`(문법표는 Bash 와 같다).
// 틀 줄임말은 `lx` 로 시작한다(Bash 틀은 `sh`).
import { languagePack, t, words } from './common.js'

const FILES = words(`
  vdir dircolors rename shred truncate fallocate split csplit nl od hexdump xxd strings rev tac fmt fold expand
  unexpand column look pr numfmt sdiff patch iconv dos2unix unix2dos install mktemp mkfifo mknod namei findmnt
  lsattr chattr getfacl setfacl getfattr setfattr chcon restorecon sync dd cpio ar pax rar unrar 7z zcat zless zgrep
  zdiff bzcat xzcat unxz lzma unlzma zstd unzstd lz4 pigz pbzip2 sha1sum sha512sum sha224sum sha384sum cksum b2sum
  shasum rg ag ack gawk mawk perl ed ex colordiff vimdiff dialog whiptail shuf tsort factor
`)

const SYSTEM = words(`
  lscpu lspci lsusb lsmod modinfo insmod rmmod modprobe depmod lshw dmidecode hwinfo inxi sensors smartctl hdparm
  blkid lsscsi lsipc ipcs ipcrm vmstat iostat mpstat sar pidstat iotop iftop nethogs nload atop glances dstat nmon
  slabtop pmap pstree pgrep pidof fuser lslocks lsns nproc arch hostnamectl timedatectl localectl loginctl machinectl
  busctl bootctl coredumpctl systemd-analyze systemd-run resolvectl networkctl sysctl ldconfig ldd readelf objdump nm
  strip addr2line gdb valgrind perf
`)

const NETWORK = words(`
  nmcli nmtui iwconfig iwlist iw rfkill ethtool mii-tool arp arping route nstat tcpdump tshark nmap iptables
  ip6tables nft ufw firewall-cmd fail2ban-client ssh-keyscan ssh-copy-id ssh-agent ssh-add sshd mosh autossh socat
  ncat netcat host whois mtr tracepath ipcalc dhclient hostid
`)

const USERS = words(`
  useradd userdel usermod groupadd groupdel groupmod gpasswd passwd chage chpasswd newgrp groups last lastb lastlog
  w users finger visudo vipw vigr pwck grpck adduser deluser addgroup delgroup login logname sg runuser setcap getcap
  capsh chroot unshare nsenter setsid sudoedit
`)

const PACKAGES = words(`
  apt-cache apt-file aptitude dpkg-reconfigure dpkg-query add-apt-repository update-alternatives yum-config-manager
  rpmbuild rpm2cpio zypper emerge apk flatpak snapd chkconfig update-rc.d rc-service rc-update
`)

const STORAGE = words(`
  parted gdisk sgdisk cfdisk sfdisk mkswap swapon swapoff mke2fs mkfs.ext4 mkfs.xfs mkfs.btrfs mkfs.vfat tune2fs
  resize2fs e2fsck xfs_repair xfs_growfs xfs_info btrfs zfs zpool pvcreate vgcreate lvcreate lvextend lvreduce
  lvremove pvs vgs lvs pvdisplay vgdisplay lvdisplay mdadm cryptsetup losetup kpartx quotacheck quotaon edquota
  repquota nfsstat exportfs showmount smbclient
`)

const RUNTIME = words(`
  ionice taskset chrt cpulimit timeout flock lockfile batch anacron logrotate rsyslogd logger screen tmux byobu stty
  tput tty script scriptreplay wall write mesg xdg-open notify-send xclip xsel grub-mkconfig update-grub grub-install
  mkinitcpio dracut update-initramfs
`)

// 설정 파일·폴더·로그 이름. 경로 맨 앞의 `/` 는 코드에서 늘 치는 글자라 제목에 넣지 않는다.
const PATHS = words(`
  etc usr var tmp proc sys dev boot opt srv mnt media lib lib64 sbin run lost+found
  fstab hosts resolv.conf sshd_config ssh_config sudoers nsswitch.conf sysctl.conf limits.conf rc.local profile bashrc
  bash_profile zshrc authorized_keys known_hosts id_rsa id_ed25519 crontab.d logrotate.d sudoers.d systemd
  syslog messages auth.log secure kern.log boot.log wtmp btmp
`)

const SIGNALS = words(`
  SIGHUP SIGINT SIGQUIT SIGKILL SIGTERM SIGSTOP SIGCONT SIGUSR1 SIGUSR2 SIGCHLD SIGPIPE SIGALRM
`)

const ENVIRONMENT = words(`
  LD_LIBRARY_PATH LD_PRELOAD XDG_CONFIG_HOME XDG_DATA_HOME XDG_RUNTIME_DIR DISPLAY SSH_AUTH_SOCK http_proxy
  https_proxy no_proxy LC_ALL LANGUAGE TZ MANPATH PS2 PROMPT_COMMAND HISTSIZE HISTFILE HISTCONTROL
`)

// systemd 유닛 파일 항목과 대상(target) 이름.
const UNIT = words(`
  ExecStart ExecStop ExecReload ExecStartPre ExecStartPost After Before Requires Wants WantedBy Type Restart
  RestartSec User Group WorkingDirectory Environment EnvironmentFile PrivateTmp ProtectSystem NoNewPrivileges
  LimitNOFILE multi-user.target network-online.target graphical.target default.target
`)

const TEMPLATES = [
  t('lxls', 'ls -lah {#}'),
  t('lxdu', 'du -sh {#}* | sort -h'),
  t('lxdf', 'df -hT{#}'),
  t('lxfree', 'free -h{#}'),
  t('lxps', 'ps aux | grep -v grep | grep "{#}"'),
  t('lxkill', 'kill -15 {#}'),
  t('lxport', 'sudo ss -tulpn | grep ":{#}"'),
  t('lxtail', 'sudo tail -f /var/log/{#}'),
  t('lxjournal', 'sudo journalctl -u {#} -f'),
  t('lxstatus', 'sudo systemctl status {#}'),
  t('lxenable', 'sudo systemctl enable --now {#}'),
  t('lxrestart', 'sudo systemctl restart {#}'),
  t('lxreload', 'sudo systemctl daemon-reload{#}'),
  t('lxunit', '[Unit]', 'Description={#}', 'After=network-online.target', 'Wants=network-online.target', '', '[Service]', 'Type=simple', 'User=', 'WorkingDirectory=', 'ExecStart=', 'Restart=on-failure', 'RestartSec=5', '', '[Install]', 'WantedBy=multi-user.target'),
  t('lxtimer', '[Unit]', 'Description={#}', '', '[Timer]', 'OnCalendar=daily', 'Persistent=true', '', '[Install]', 'WantedBy=timers.target'),
  t('lxcron', '# 분 시 일 월 요일', '{#} * * * * /path/to/command >> /var/log/cron-job.log 2>&1'),
  t('lxlogrotate', '/var/log/{#}*.log {', '    weekly', '    rotate 4', '    compress', '    missingok', '    notifempty', '}'),
  t('lxssh', 'Host {#}', '    HostName ', '    User ', '    Port 22', '    IdentityFile ~/.ssh/id_ed25519'),
  t('lxsshkey', 'ssh-keygen -t ed25519 -C "{#}"'),
  t('lxsshcopy', 'ssh-copy-id -i ~/.ssh/id_ed25519.pub {#}@host'),
  t('lxsudoers', '{#} ALL=(ALL:ALL) NOPASSWD: ALL'),
  t('lxfstab', 'UUID={#} /mnt/data ext4 defaults,nofail 0 2'),
  t('lxuser', 'sudo useradd -m -s /bin/bash {#}', 'sudo passwd '),
  t('lxgroup', 'sudo usermod -aG {#} $USER'),
  t('lxown', 'sudo chown -R {#}:group /path'),
  t('lxperm', 'chmod 755 {#}'),
  t('lxdd', 'sudo dd if={#} of=/dev/sdX bs=4M status=progress conv=fsync'),
  t('lxmount', 'sudo mount /dev/{#} /mnt'),
  t('lxlsblk', 'lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT{#}'),
  t('lxswap', 'sudo fallocate -l {#}G /swapfile', 'sudo chmod 600 /swapfile', 'sudo mkswap /swapfile', 'sudo swapon /swapfile'),
  t('lxlvm', 'sudo pvcreate /dev/{#}', 'sudo vgcreate vg0 /dev/', 'sudo lvcreate -n lv0 -l 100%FREE vg0'),
  t('lxapt', 'sudo apt update && sudo apt upgrade -y{#}'),
  t('lxaptin', 'sudo apt install -y {#}'),
  t('lxdnf', 'sudo dnf install -y {#}'),
  t('lxufw', 'sudo ufw allow {#}/tcp'),
  t('lxiptables', 'sudo iptables -A INPUT -p tcp --dport {#} -j ACCEPT'),
  t('lxfirewalld', 'sudo firewall-cmd --permanent --add-port={#}/tcp', 'sudo firewall-cmd --reload'),
  t('lxip', 'ip -br addr show{#}'),
  t('lxhostname', 'sudo hostnamectl set-hostname {#}'),
  t('lxtz', 'sudo timedatectl set-timezone {#}Asia/Seoul'),
  t('lxtcpdump', 'sudo tcpdump -i any -nn port {#}'),
  t('lxnohup', 'nohup {#} > output.log 2>&1 &'),
  t('lxtmux', 'tmux new -s {#}'),
  t('lxscreen', 'screen -S {#}'),
  t('lxsysctl', 'sudo sysctl -w {#}=1'),
  t('lxlimit', '{#} soft nofile 65535', '* hard nofile 65535'),
  t('lxtar', 'tar -czvf {#}.tar.gz /path'),
  t('lxrsync', 'rsync -avzP {#} user@host:/path/'),
  t('lxfind', 'find {#} -type f -mtime -7 -size +100M'),
  t('lxgrep', 'grep -rIn --include="*.log" "{#}" /var/log'),
  t('lxcurl', 'curl -fsSL {#} -o output'),
  t('lxsu', 'sudo -iu {#}'),
]

export const LINUX_PACK = languagePack({
  folder: 'Linux',
  description: 'Linux — 시스템·네트워크·사용자·저장장치 명령, 설정 파일·로그 이름, 시그널, systemd 항목, 틀',
  keywords: [
    ...FILES, ...SYSTEM, ...NETWORK, ...USERS, ...PACKAGES, ...STORAGE, ...RUNTIME, ...PATHS, ...SIGNALS, ...ENVIRONMENT, ...UNIT,
  ],
  templates: TEMPLATES,
  first: [
    'lxls', 'lxapt', 'lxaptin', 'lxstatus', 'lxrestart', 'lxjournal', 'lxport', 'lxtail', 'lxunit', 'lxssh', 'lxperm', 'lxown',
    'useradd', 'usermod', 'passwd', 'visudo', 'systemd-analyze', 'journalctl', 'tcpdump', 'iptables', 'ufw', 'nmcli', 'lsblk', 'lscpu', 'lspci', 'lsusb',
    'dmidecode', 'parted', 'mkfs.ext4', 'tmux', 'screen', 'timeout', 'pgrep', 'pstree', 'sysctl', 'hostnamectl', 'timedatectl', 'fstab', 'sshd_config', 'sudoers',
  ],
})
