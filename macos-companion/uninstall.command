#!/bin/bash
# Remove only this companion's owned files. Keep browser activity history.
set -euo pipefail

if [[ "$(/usr/bin/uname -s)" != "Darwin" ]]; then
  printf '%s\n' 'This uninstaller is for macOS.' >&2
  exit 1
fi
if [[ "$EUID" -eq 0 ]]; then
  printf '%s\n' 'Run this as your normal Mac user, without sudo.' >&2
  exit 1
fi
if [[ "$#" -gt 1 || ( "$#" -eq 1 && "$1" != '--yes' ) ]]; then
  printf '%s\n' 'Usage: bash uninstall.command [--yes]' >&2
  exit 1
fi

# Match the installer's explicit test destination; normal installs use HOME.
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

if [[ ! -e "$install_dir" && ! -L "$install_dir" && ! -e "$manifest_path" && ! -L "$manifest_path" ]]; then
  printf '%s\n' 'Metron Activity is not installed for this user.'
  exit 0
fi
for path in "$install_dir" "$manifest_dir" "$manifest_path" "$binary_path" "$marker_path" "$uninstall_path"; do
  if [[ -L "$path" ]]; then
    printf 'A symbolic link was found at %s. No files were removed.\n' "$path" >&2
    exit 1
  fi
done
if [[ ! -d "$install_dir" || ! -f "$marker_path" || "$(/bin/cat "$marker_path")" != "$owner_marker" ]]; then
  printf '%s\n' 'The companion ownership marker is missing or different. No files were removed.' >&2
  exit 1
fi
for path in "$binary_path" "$marker_path" "$uninstall_path" "$manifest_path"; do
  if [[ -e "$path" && ! -f "$path" ]]; then
    printf 'An unexpected non-file was found at %s. No files were removed.\n' "$path" >&2
    exit 1
  fi
done
if [[ -e "$manifest_path" ]]; then
  existing_name="$(/usr/bin/plutil -extract name raw -o - "$manifest_path" 2>/dev/null || true)"
  existing_path="$(/usr/bin/plutil -extract path raw -o - "$manifest_path" 2>/dev/null || true)"
  if [[ "$existing_name" != 'com.metron.activity' || "$existing_path" != "$binary_path" ]]; then
    printf '%s\n' 'The Chrome host manifest is different from this installation. No files were removed.' >&2
    exit 1
  fi
fi

printf '%s\n' 'Turn off activity recording in the Metron Mini extension popup, or quit Chrome, before uninstalling.' \
  'This removes the companion and its Chrome registration. Browser reports are kept.'
if [[ "${1:-}" != '--yes' ]]; then
  read -r -p 'Type REMOVE to uninstall: ' confirmation
  if [[ "$confirmation" != 'REMOVE' ]]; then
    printf '%s\n' 'Nothing was removed.'
    exit 0
  fi
fi

/bin/rm -f -- "$manifest_path" "$binary_path" "$uninstall_path" "$marker_path"
# rmdir succeeds only when nothing else is present. Never recursively delete an
# installation directory or the Chrome directory shared with other native hosts.
/bin/rmdir "$install_dir" 2>/dev/null || true
printf '%s\n' 'Metron Activity was uninstalled. No browser activity history was deleted.'
