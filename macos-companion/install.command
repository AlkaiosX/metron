#!/bin/bash
# User-level installation only. This script never starts activity collection.
set -euo pipefail
umask 077

if [[ "$(/usr/bin/uname -s)" != "Darwin" ]]; then
  printf '%s\n' 'Metron Activity requires macOS 12 or later.' >&2
  exit 1
fi
if [[ "$EUID" -eq 0 ]]; then
  printf '%s\n' 'Run this as your normal Mac user, without sudo.' >&2
  exit 1
fi
if [[ "$#" -gt 1 ]]; then
  printf '%s\n' 'Usage: bash install.command [32-character Chrome extension ID]' >&2
  exit 1
fi

extension_id="${1:-}"
if [[ -z "$extension_id" ]]; then
  printf '%s\n' 'Open chrome://extensions, enable Developer mode, and copy the Metron Mini ID.'
  read -r -p 'Metron Mini extension ID: ' extension_id
fi
if [[ ! "$extension_id" =~ ^[a-p]{32}$ ]]; then
  printf '%s\n' 'The extension ID must contain exactly 32 lowercase letters from a through p.' >&2
  exit 1
fi

if ! /usr/bin/xcrun --find swiftc >/dev/null 2>&1; then
  printf '%s\n' 'Apple Command Line Tools are required to compile the companion.' \
    'Run xcode-select --install, finish the Apple installer, then run this script again.' >&2
  exit 1
fi

script_dir="$(cd -- "$(/usr/bin/dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
# The smoke harness redirects only this explicit destination, never HOME. Its
# temporary Chrome directory is not discoverable by the user's browser.
support_dir="${METRON_ACTIVITY_TEST_SUPPORT_DIR:-$HOME/Library/Application Support}"
if [[ "$support_dir" != /* ]]; then
  printf '%s\n' 'The Metron Activity test destination must be an absolute path.' >&2
  exit 1
fi
install_dir="$support_dir/MetronActivity"
manifest_dir="$support_dir/Google/Chrome/NativeMessagingHosts"
manifest_path="$manifest_dir/com.metron.activity.json"
binary_path="$install_dir/metron-activity-host"
marker_path="$install_dir/.metron-activity-owner"
uninstall_path="$install_dir/uninstall.command"
owner_marker='com.metron.activity:v1'

for path in "$install_dir" "$manifest_dir" "$manifest_path" "$binary_path" "$marker_path" "$uninstall_path"; do
  if [[ -L "$path" ]]; then
    printf 'Refusing to replace a symbolic link: %s\n' "$path" >&2
    exit 1
  fi
done
if [[ -e "$install_dir" ]]; then
  if [[ ! -d "$install_dir" || ! -f "$marker_path" || "$(/bin/cat "$marker_path")" != "$owner_marker" ]]; then
    printf 'An unrecognized installation already exists at %s. No files were replaced.\n' "$install_dir" >&2
    exit 1
  fi
fi
for path in "$binary_path" "$marker_path" "$uninstall_path" "$manifest_path"; do
  if [[ -e "$path" && ! -f "$path" ]]; then
    printf 'Refusing to replace a non-file: %s\n' "$path" >&2
    exit 1
  fi
done
if [[ -e "$manifest_path" ]]; then
  existing_name="$(/usr/bin/plutil -extract name raw -o - "$manifest_path" 2>/dev/null || true)"
  existing_path="$(/usr/bin/plutil -extract path raw -o - "$manifest_path" 2>/dev/null || true)"
  if [[ ! -f "$marker_path" || "$existing_name" != 'com.metron.activity' || "$existing_path" != "$binary_path" ]]; then
    printf 'An unrecognized host manifest already exists at %s. No files were replaced.\n' "$manifest_path" >&2
    exit 1
  fi
fi

printf '%s\n' 'Compiling the Metron Activity companion locally.' \
  'It will be available only to the extension ID you entered.' \
  'Installation does not start recording or create a login/background service.'
build_dir="$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/metron-activity.XXXXXX")"
stage_dir=''
manifest_stage=''
cleanup() {
  /bin/rm -rf -- "$build_dir"
  if [[ -n "$stage_dir" ]]; then /bin/rm -rf -- "$stage_dir"; fi
  if [[ -n "$manifest_stage" ]]; then /bin/rm -f -- "$manifest_stage"; fi
}
trap cleanup EXIT

MACOSX_DEPLOYMENT_TARGET=12.0 /usr/bin/xcrun swiftc -swift-version 5 -O \
  -framework AppKit -framework CoreGraphics \
  "$script_dir/MetronActivityHost.swift" -o "$build_dir/metron-activity-host"
"$build_dir/metron-activity-host" --self-test

# plutil safely escapes any special characters in the user's home path.
cat > "$build_dir/manifest.json" <<JSON
{"name":"com.metron.activity","description":"Opt-in Metron foreground app samples","path":"","type":"stdio","allowed_origins":["chrome-extension://$extension_id/"]}
JSON
/usr/bin/plutil -replace path -string "$binary_path" "$build_dir/manifest.json"
/usr/bin/plutil -convert json "$build_dir/manifest.json"

/bin/mkdir -p "$install_dir" "$manifest_dir"
/bin/chmod 700 "$install_dir"
stage_dir="$(/usr/bin/mktemp -d "$install_dir/.install.XXXXXX")"
/usr/bin/install -m 700 "$build_dir/metron-activity-host" "$stage_dir/metron-activity-host"
/usr/bin/install -m 700 "$script_dir/uninstall.command" "$stage_dir/uninstall.command"
printf '%s\n' "$owner_marker" > "$stage_dir/.metron-activity-owner"
manifest_stage="$(/usr/bin/mktemp "$manifest_dir/.com.metron.activity.XXXXXX")"
/bin/cp "$build_dir/manifest.json" "$manifest_stage"
/bin/chmod 600 "$manifest_stage"

# Replace complete files, including on an upgrade. Never truncate a running host.
/bin/mv -f "$stage_dir/.metron-activity-owner" "$marker_path"
/bin/mv -f "$stage_dir/metron-activity-host" "$binary_path"
/bin/mv -f "$stage_dir/uninstall.command" "$uninstall_path"
/bin/mv -f "$manifest_stage" "$manifest_path"
manifest_stage=''

printf '\n%s\n' 'Metron Activity is installed for your user account.' \
  'Reload Metron Mini in chrome://extensions and reload your Metron tab.' \
  'Enable activity recording in the Metron Mini extension popup when you want to use it during focus blocks.' \
  'To uninstall later, turn off activity recording or quit Chrome, then run:'
printf '  bash "%s"\n' "$uninstall_path"
