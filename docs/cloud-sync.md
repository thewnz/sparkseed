# 账户与云端互联

局域网同步对所有用户开放，不需要登录。云端互联只对注册用户开放，登录同一个账户的设备会自动找到彼此。旧的配对码连接已经停用，`/v1/*` 接口统一返回 410。

## 使用

1. 打开「偏好设置 → 账户」，用邮箱验证码登录。首次登录会自动注册。
2. 打开「偏好设置 → 通用与数据 → 云端互联」，点「开启云端互联」。
3. 在另一台设备上登录同一个账户，并同样开启云端互联。

两台设备同时打开 Sparkseed 时才会同步。同步采用合并方式，只补充缺少的内容。

## 服务器保存什么

服务器只保存账户运行必需的信息：

- 邮箱：用 HMAC 索引查找，原文用 AES-256-GCM 加密保存。
- 昵称、协议同意记录、登录设备。登录凭据只保存哈希。
- 每日使用量：登录次数、同步次数、传输流量，保留 90 天。功能使用次数默认关闭，由用户主动开启。
- 安全日志：事件、账户编号、时间和 IP，保留约 6 个月。
- 匿名使用统计：随机安装编号的 HMAC、系统类型、软件版本和功能次数，不与账户关联。每日汇总保留 400 天。

灵感、笔记和文献不会写入服务器磁盘。内容在两台设备之间用 ECDH P-256 协商密钥，再用 AES-256-GCM 加密，服务器只在内存中转发密文。设备会记住对方的公钥，公钥变化时停止同步。

## 部署

- 程序：`/opt/sparkseed-sync/` 下的 `server.mjs`、`providers.mjs` 和 `stats.mjs`，来自 `scripts/sync-relay/`。
- 服务：`sparkseed-sync.service`，监听 `127.0.0.1:3040`。
- 入口：`https://47.111.94.122/sparkseed-sync/`，nginx 配置见 `scripts/sync-relay/nginx-location.conf`。
- 数据：`/var/lib/sparkseed-sync/`。请备份 `secret.key`，丢失后已有账户无法再登录。
- 配置：`/etc/sparkseed-sync/config.json`，属主 `root:sparkseed-sync`，权限 `640`。

```json
{
  "operator": { "name": "运营者姓名或单位名称", "contact": "联系邮箱" },
  "email": {
    "user": "发件邮箱地址",
    "password": "邮箱授权码"
  },
  "emailDailyCap": 200,
  "monthlyBytes": 2147483648
}
```

没有填写 `operator.name` 和 `operator.contact` 时，登录入口保持关闭。修改配置后执行 `systemctl restart sparkseed-sync`。

## 开通邮箱登录

1. 准备一个专门发信的邮箱，例如 QQ 邮箱或 163 邮箱。
2. 在邮箱设置中开启 SMTP 服务，并生成授权码。
3. 把邮箱地址和授权码填入 `email.user` 和 `email.password`。

常见邮箱的发信服务器会自动识别。Gmail 等境外邮箱可能无法从国内服务器连接。其他邮箱请另填 `email.host`，默认使用 465 端口的加密连接；需要 587 端口时写成 `smtp.example.com:587`。验证码 10 分钟有效，60 秒后可重发，每个邮箱每天最多 10 次。个人邮箱每天的发信量有限，用户增多后建议换成专门的邮件推送服务。

## 合规要点

- 登录是可选的。本机功能和局域网同步不要求登录。
- 用户协议和隐私政策默认不勾选，用户主动同意后才会发送验证码。
- 隐私政策会显示运营者名称和联系方式，说明收集的信息、用途、第三方服务、保存期限和用户权利。
- 用户可以在账户页查看、导出个人信息，修改资料，关闭统计，退出设备和注销账户。
- 账户服务面向年满 14 周岁的用户。
- 安全日志保留不少于 6 个月。
- 修改协议内容时，同步更新 `scripts/sync-relay/server.mjs`、`desktop/account-client.mjs` 和 `src/account-policy.mjs` 中的协议版本号。

正式对外运营前，建议由熟悉个人信息保护的专业人士复核协议文本。

## 运维

```bash
# 查看汇总使用量，不含个人信息
sudo STATE_DIRECTORY=/var/lib/sparkseed-sync /opt/node22/bin/node /opt/sparkseed-sync/server.mjs stats
journalctl -u sparkseed-sync -n 50
```

- 限制：单次传输 20 MB，每个账户最多 8 台登录设备，每月默认 2 GB 流量，登录 60 天未使用后失效。
- `SPARKSEED_SYNC_MODE`：`open` 允许注册，`closed` 只允许已有账户登录，`off` 暂停服务。`control.json` 中的设置优先。
- 客户端可以通过 `registerCloudSyncProvider()` 接入付费授权。

账户流程参考了 [Casdoor](https://github.com/casdoor/casdoor) 和 [Logto](https://github.com/logto-io/logto) 的验证码登录和会话管理设计。
