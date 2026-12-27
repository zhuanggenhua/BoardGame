#!/usr/bin/env bash
# 每次写入独立目录，完整校验成功后只保留本次快照。
set -euo pipefail
export LC_ALL=C
default_remote="r2-boardgame:boardgame-assets/weekly-server-backups"
if [[ "${1:-}" == --install ]]; then
    target=/home/admin/storage/assets/control/backup-server-assets.sh
    [[ -f "$target" && ! -L "$target" ]] || exit 64
    if ! cmp -s "$0" "$target"; then
        # 不覆盖服务器上的未知版本。
        [[ "$(sha256sum "$target" | cut -d' ' -f1)" == 0e51253564639b92f609ef553bb4e810b6a9f647aa57d6f6b8ca4c17a8b31721 ]] || {
            echo "Unexpected server script version, stopped" >&2
            exit 65
        }
        install -m 755 "$0" "$target.new.$$"
        mv -T "$target.new.$$" "$target"
    fi
    cmp "$0" "$target"
    exec bash "$target"
fi

assets_root="${BG_ASSET_BACKUP_ROOT:-/home/admin/storage/assets}"
backup_remote="${BG_ASSET_BACKUP_REMOTE:-$default_remote}"
snapshot_root="${assets_root}/weekly-backup-staging"
run_id="$(date -u +%Y%m%dT%H%M%SZ)-$$"
snapshot="${snapshot_root}/${run_id}"
week_id="$(TZ=Asia/Shanghai date +%G-W%V)"

mkdir -p "${snapshot_root}"
exec 8>"${assets_root}/weekly-backup.lock"
flock -n 8 || { echo "Backup already running" >&2; exit 75; }

cleanup() {
    # 只移除本次新建的快照目录；硬链接解除不删除正式release中的对象。
    case "${snapshot}" in
        "${snapshot_root}/"*) rm -rf -- "${snapshot}" ;;
        *) exit 64 ;;
    esac
}
trap cleanup EXIT

(
    # 只在取不可变发布快照时持锁；网络备份期间不阻塞素材上传。
    flock -x 9
    source_release="$(readlink -f "${assets_root}/current")"
    [[ -d "$source_release" && -s "$source_release/.boardgame-asset-index.json" ]]
    [[ -n "$(find "$source_release" -type f ! -name '.*' -size +0c -print -quit)" ]]
    mkdir "${snapshot}"
    cp -al "${source_release}/." "${snapshot}/"
    # 索引元数据单独复制，避免后续发布改写硬链接索引。
    for metadata in .boardgame-asset-index.json .boardgame-publish-manifest.json .active-release.json; do
        if [[ -f "${source_release}/${metadata}" ]]; then
            cp --remove-destination "${source_release}/${metadata}" "${snapshot}/${metadata}"
        fi
    done
    printf 'sourceRelease=%s\nbackupWeek=%s\n' "${source_release}" "${week_id}" >"${snapshot}/.weekly-backup-info"
) 9>"${assets_root}/publish.lock"

new_name="${week_id}-${run_id}"
destination="${backup_remote}/${new_name}"
echo "assetWeeklyBackup=start destination=$destination"
rclone copy "${snapshot}/" "$destination" \
    --transfers 4 --retries 3 --log-level INFO
rclone check "$snapshot/" "$destination" --download --checkers 4

# 只清理固定生产路径的旧周目录，保留所有其他前缀。
if [[ "$backup_remote" == "$default_remote" ]]; then
    weeks="$(rclone lsf "$backup_remote/" --dirs-only)"
    grep -Fxq "$new_name/" <<< "$weeks"
    week_pattern='^20[0-9]{2}-W(0[1-9]|[1-4][0-9]|5[0-3])(-[0-9]{8}T[0-9]{6}Z-[0-9]+)?/$'
    while IFS= read -r folder; do
        [[ "$folder" =~ $week_pattern && "$folder" != "$new_name/" ]] || continue
        old="${backup_remote}/${folder%/}"
        if [[ "${folder:0:8}" > "$week_id" ]]; then
            echo "Unexpected future backup: $folder" >&2
            exit 65
        fi
        if [[ "${#folder}" == 9 ]]; then
            info="$(rclone cat "$old/.weekly-backup-info")"
            grep -Fxq "backupWeek=${folder:0:8}" <<< "$info"
        fi
        echo "Removing $old"
        rclone purge "$old"
    done <<< "$weeks"
    remaining="$(rclone lsf "$backup_remote/" --dirs-only)"
    [[ "$(grep -E "$week_pattern" <<< "$remaining")" == "$new_name/" ]]
    rclone size "$destination"
fi
echo "assetWeeklyBackup=completed week=${week_id}"
# END weekly backup
