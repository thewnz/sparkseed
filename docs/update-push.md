# 推送更新（维护者说明）

Sparkseed 的更新检查、推送和安装包下载全部由 `https://47.111.94.122/sparkseed/` 提供，客户端不再访问 GitHub。桌面端和移动端在运行期间保持一条推送连接，维护者发布新清单后，在线客户端会立即检查更新。

| 地址 | 用途 |
| --- | --- |
| `https://47.111.94.122/sparkseed/updates.json` | 带签名的更新清单 |
| `https://47.111.94.122/sparkseed/events` | 实时推送通道（SSE） |
| `https://47.111.94.122/sparkseed/download` | 下载页面 |
| `https://47.111.94.122/sparkseed/releases/<版本>/<文件名>` | 安装包 |
| `https://47.111.94.122/sparkseed/health` | 服务状态 |

## 准备发布环境

发布需要两样东西，都放在仓库之外：

1. 能免密登录服务器的 SSH 密钥。登录用户需要是 `root`，或拥有免密 `sudo`。
2. 更新签名私钥，默认位于 `~/.sparkseed/update-signing-key.pem`。请妥善备份。丢失后需要更换客户端内置公钥并重新发版。

在 `~/.sparkseed/update-publish.json` 中写入连接信息：

```json
{
  "ssh": "admin@47.111.94.122",
  "sshKey": "C:/Users/你的用户名/.ssh/sparkseed_update",
  "sshPort": 22
}
```

也可以用环境变量覆盖：`SPARKSEED_UPDATE_SSH`、`SPARKSEED_UPDATE_SSH_KEY`、`SPARKSEED_UPDATE_SSH_PORT`、`SPARKSEED_UPDATE_SIGNING_KEY`、`SPARKSEED_UPDATE_CONFIG`。

## 推送一个版本

把安装包放进 `安装包/Sparkseed-<版本>/` 和 `安装包/Sparkseed-Mobile-<版本>/`，然后在仓库根目录执行：

```bash
# 根据本机安装包生成 updates.json
npm run manifest:updates

# 只检查清单、签名和安装包，不连接服务器
npm run publish:update -- --dry-run

# 上传安装包，再签名并发布 updates.json
npm run publish:update

# 普通推送：用户可以安装、稍后提醒或跳过
npm run publish:update -- --push pushed --push-message "修复了文献翻译偶尔中断的问题，建议更新。"

# 必须更新：用户不能跳过，只能安装或一小时后再提醒
npm run publish:update -- --push required --push-message "这个版本修复了重要问题，请尽快更新。"

# 只要求低于 0.8.0 的用户必须更新，其他用户按普通推送处理
npm run publish:update -- --push required --min-version 0.8.0 --push-message "请更新到最新版本。"

# 只推送给桌面端（或 mobile）
npm run publish:update -- --push pushed --platforms desktop --push-message "桌面端修复。"

# 撤回推送
npm run publish:update -- --push none

# 查看服务器状态，或发送一条不会触发更新的测试信号
npm run publish:update -- --status
npm run publish:update -- --test
```

`--push` 只作用于本次发布，不会改写本地的 `updates.json`。发布比服务器上更低的版本会被拒绝，确需回退时加 `--force`。

`npm run publish:update` 会先通过 SSH 上传安装包并核对 SHA-256，全部上传成功后才发布清单。服务器上已有相同文件时会跳过上传。安装包在其他目录时，用 `--artifacts-dir <目录>` 指定。

GitHub Actions 只负责构建和存档安装包，不会向用户推送更新。macOS 安装包需要先从 Actions 产物下载到 `安装包/Sparkseed-<版本>/`，再生成清单。

## 字段

```json
"push": {
  "level": "pushed",
  "message": "显示给用户的一句话",
  "id": "20261228120000",
  "minVersion": "0.8.0",
  "platforms": ["desktop", "mobile"]
}
```

- `level`：`pushed` 或 `required`。
- `message`：提醒里显示的说明，最多 400 字。请用面向研究者的平实中文。
- `id`：每次执行命令都会生成新的 `id`。再次推送同一版本会重新提醒之前跳过或推迟的用户。
- `minVersion`：可选。仅对 `required` 生效，已达到该版本的用户按普通推送处理。
- `platforms`：可选。不填表示两端都推送。

## 安全措施

- 所有通信使用 HTTPS。
- 清单在维护者本机用 ECDSA P-256 签名。客户端用内置公钥验签，未签名、被篡改或比之前更旧的清单都会被拒绝。
- 推送通道只发送“有变化”的信号。客户端收到后会重新获取并验签清单。
- 对外接口只读。发布只能通过 SSH 登录服务器后，经服务器本机的私有套接字完成，服务器也会再次验签。
- 桌面端下载安装包时校验 SHA-256，启动安装前再校验一次。移动端会拒绝缺少或格式错误的校验值，下载交给系统浏览器完成。

## 更新来源

- 客户端只接受更新服务器上的清单和安装包。签名清单里的安装包如果指向其他地址，会被拒绝。
- 更新服务器暂时无法访问时，客户端会在下一次检查时重试。
- 旧版本里保存的 GitHub 更新地址会自动换回内置的更新服务器。

## 客户端行为

- 推送连接断开后会逐步延长等待时间再重连，最长约 5 分钟。移动端退到后台时断开连接，回到前台后重新连接。
- 客户端仍大约每 30 分钟检查一次。窗口重新获得焦点、电脑从睡眠中唤醒或手机回到前台时，如果距离上次检查已超过 10 分钟，也会再检查一次。
- 没有 `push` 字段的新版本仍会照常提醒。
- 「稍后」会在 24 小时后再次提醒；必须更新为 1 小时。
- 「跳过此版本」只对当前这次推送生效，用户仍可在「偏好设置 → 通用与数据 → 版本与更新」里安装或恢复提醒。
- 必须更新不会强制关闭应用或锁定界面，避免打断研究者正在进行的工作。
- 桌面端会同时发出系统通知。
- 用户关闭「自动接收更新提醒」后，不会再连接推送通道，也不会自动检查。使用自定义更新来源时不连接推送通道。

## 服务器维护

服务端代码和配置样例在 `scripts/update-origin/`。上传到服务器前请把换行转换为 LF。

| 项目 | 位置 |
| --- | --- |
| 服务 | `sparkseed-update.service`，监听 `127.0.0.1:3030` |
| 程序 | `/opt/sparkseed-update/server.mjs` |
| 当前清单 | `/var/lib/sparkseed-update/updates.json` |
| 管理套接字 | `/run/sparkseed-update/admin.sock` |
| 安装包 | `/var/www/sparkseed-releases/<版本>/` |
| nginx | 443 站点配置中的 `location ^~ /sparkseed/releases/` 和 `location ^~ /sparkseed/` |

```bash
systemctl status sparkseed-update
journalctl -u sparkseed-update -n 50
```

服务器只保留当前版本和上一个版本的安装包，发布后自动清理更早的版本。磁盘剩余空间不足 2 GB 时拒绝上传。

修改 nginx 前先备份 `/etc/nginx`，`nginx -t` 通过后再 reload。不要改动同一台服务器上的其他站点。
