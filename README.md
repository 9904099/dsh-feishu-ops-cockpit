# dsh-feishu-ops-cockpit

面向 **DeepSeek Harness (DSH `>=0.3.0-rc.2 <0.4.0`)** 的**飞书主动式沙箱运维机器人与自演进驾驶舱插件**。

本项目采用 **控制面（DSH 双端插件）+ 执行面（独立容器 / VM 沙箱运维 Agent）** 解耦架构，融合 DeepSeek Super-agent（准入矩阵、单写者 SQLite + 事务性 Outbox、人类注意力预算）与 DSec 沙盒隔离思想：

- **独立沙箱部署（VM / 容器均可）**：执行体 `sandbox-ops-agent` 零第三方编译依赖，可一键部署在独立云主机/KVM 虚拟机或只读加固 Docker 容器中，与 DSH 宿主机物理隔离；
- **Agent 自演进运维驾驶舱**：Agent 自己通过工具**读取驾驶舱态势（使用）**、在排障中发现监控盲区时**自主新增 L0 探针与可视化指标卡（定义与进化，`v1 → v2 → v3`）**，人类可随时**锁定卡片**或**一键回滚历史版本**；
- **飞书双向入驻与低打扰巡检**：支持飞书事件回调、群内 `@` 派单、交互式审批卡片、`/status` `/approve` `/reject` `/teach` 群指令及 Prometheus / Alertmanager 告警接入；健康巡检正常时 100% 静默零打扰；
- **结构化需求拆解与多轮澄清（Issue #4）**：模型优先输出包含 `environment` / `targets` / `intent` / `impact` / `missing` / `plan` / `risk` 的结构化需求单；严格区分“只读咨询（`inspect/confirm_ownership/provide_info` 零审批自动闭环）”与“变更执行”，遇到信息不全自动发送飞书澄清卡片（`awaiting_clarification`）并在用户回复后合并上下文续跑；
- **最小权限模型与防锁死 Lockout Guard（Issues #5 & #6）**：内置默认拒绝的 `Capability Allowlist`、环境/Namespace 作用域边界阻断、按消费者独立吊销的零明文 `SecretRef` 台账、绑定展示摘要哈希的一次性过期 `ApprovalGrant V2`；针对改自身凭据/收窄安全组/动核心流量网关等 5 类不可逆风险强制执行**备份先行（Backup-First）+ 独立逃生通道探活 + 异源双人四眼确认（Four-Eyes）+ 沙箱本地 Dead-Man's Switch 失联自动回滚**；
- **多步任务编排与阶段门禁（Issue #7）**：支持 `Task / Step` 有向状态机、持久化 Checkpoint 断点续跑与 `idempotency_key` 防重复副作用、人工中途接管/改参重算风险/跳过/逆序回滚，内置**凭据安全轮换（新增→联动灰度→探活→删旧）**与**域名/证书平滑切换**标准模板；
- **统一运维目标模型与全链路不可抵赖审计（Issues #8, #10, #11）**：内置环境/服务/域名/凭据对象与别名归一模型（`aliyunprod` → `prod-aliyun`）、工单候选事实抽取与冲突裁决、配置快照漂移检测；每次写操作采集前后状态快照生成结构化 Diff；全生命周期 10 类事件落入带 SQLite 防删改触发器的 SHA-256 哈希链 `ops_audit_events`，支持每日不可变 `.jsonl + .sha256` 归档交叉校验、全链路敏感凭据扫描脱敏与一键复盘材料导出（飞书 `/postmortem <ticketId>` 或驾驶舱一键导出）。
- **DSH 内人机交互学习成长闭环**：支持在 DSH 会话对话、驾驶舱学习页签、飞书 `/teach` 或高危审批驳回意见中教学纠偏，自动沉淀为**动态注入提示词的运维铁律**、**按症状召回的故障案例库**与**经人工审核转正的 SOP Runbook**。

---

## 一、 一键部署独立沙箱运维 Agent（在目标 VM 或容器宿主机执行）

在你需要被监控/运维的**独立虚拟机（VM）**或**容器宿主机**上，直接通过 `curl` 一键安装并启动隔离沙箱运维 Agent：

### 1. 默认自动检测模式（推荐）

脚本会自动检测环境：若存在运行中的 Docker 则优先构建并启动**只读加固容器沙箱**（`--read-only` + `--cap-drop ALL` + `no-new-privileges` + cgroups 限额）；否则在 Linux VM 上自动配置 **`systemd` 内核级沙盒服务**（`ProtectSystem=strict` + `PrivateTmp` + 非特权 `opsagent` 用户，需 Node.js `>= 22`）：

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash
```

### 2. 自定义端口、节点 ID、部署模式或密钥

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash -s -- \
  --mode auto \
  --port 18790 \
  --bind 0.0.0.0 \
  --id vm-prod-01
```

可选参数说明：
- `--mode <auto|docker|systemd|daemon>`：强制指定隔离部署形态（无 Docker 且无 systemd 的轻量测试容器可指定 `--mode daemon`）；
- `--port <port>`：监听端口（默认 `18790`）；
- `--bind <ip>`：绑定地址（跨机器连接填 `0.0.0.0` 或内网网卡 IP；同机测试填 `127.0.0.1`）；
- `--id <sandbox-id>`：节点唯一标识；
- `--secret <hmac-secret>`：自定义 HMAC 共享密钥（省略时自动生成 48 位高强度随机密钥并在终端打印）；
- `--deepseek-key <api-key>`：可选，为沙箱赋予独立的本地大模型诊断合成能力（不填则使用离线确定性 L0 探针诊断引擎，支持断网隔离沙箱）。

> 部署完成后，终端会直接打印 **`节点 ID`、`Endpoint URL` 和 `HMAC 共享密钥`**，复制备用即可。

### 3. 一键卸载沙箱 Agent

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash -s -- --uninstall
```

---

## 二、 在 DeepSeek Harness (DSH) 中安装本插件

要求：DeepSeek Harness 版本 `^0.3.0-rc.3`（Node.js `>= 24`）。

### 方式 A：通过 DSH CLI 从 GitHub 一键安装（推荐）

```bash
dsh plugin --profile web add github:9904099/dsh-feishu-ops-cockpit
```

### 方式 B：在 DSH Web 界面安装

1. 打开 DSH Web 界面左侧栏 **Plugins（插件）**；
2. 点击右上角 **Add plugin（添加插件）**；
3. 输入 `github:9904099/dsh-feishu-ops-cockpit`（或先 `git clone` 到本地后选择本地目录）完成安装并开启开关。

### 方式 C：克隆源码安装（适合二次开发与提 PR 测试）

```bash
git clone https://github.com/9904099/dsh-feishu-ops-cockpit.git
cd dsh-feishu-ops-cockpit

# 先跑一遍 14 阶段全量端到端自动化验证套件
npm test

# 将本地工作目录链接安装进 DSH Web Profile
dsh plugin --profile web add "$(pwd)"
```

---

## 三、 配对沙箱与入驻飞书快速上手

> 安全启动前提：Feishu 事件回调必须配置 `verificationToken` 与 `allowedOpenIds`（否则 Webhook 按 fail-closed 拒绝）；
> 沙箱进程必须提供非默认的 `SANDBOX_SHARED_SECRET`（否则拒绝启动）；告警 Webhook 必须配置 `alertWebhookSecret`。


安装启用后，DSH 左侧导航栏会出现 **「运维驾驶舱」**（英文界面为 **Ops cockpit**）入口：

1. **绑定独立沙箱节点**：
   - 打开 **「运维驾驶舱 → 沙箱与飞书配置」**；
   - 将第一步 `curl` 脚本输出的 `Endpoint URL`（如 `http://10.0.0.12:18790`）、隔离形态（`Container` / `VM`）与 `HMAC 共享密钥` 填入节点列表并点击保存；
   - 切回 **「自演进驾驶舱」** 页签，看到节点徽标变为绿色 **`在线`** 且实时指标卡刷新即表示零信任通道握手成功。
2. **接入飞书机器人**：
   - **企业自建应用双向交互模式**：在飞书开放平台填入 App ID、App Secret 与 Verification Token，将飞书事件订阅请求网址配置为：
     `https://<你的-DSH-公网域名>/webhooks/feishu-ops/events`
     （订阅 `im.message.receive_v1` 消息事件与卡片回传交互，即可在飞书群 `@机器人` 排障、点击按钮审批高危命令，或发送 `/status`、`/approve <id>`、`/reject <id> <纠偏意见>`、`/teach <运维铁律>`）。
   - **群内纯文本运维需求（四级短路过滤 + 模型优先识别）**：白名单发送人在白名单群里直接发「检查当前 CPU 异常」「捞取当前环境目录清单」之类的需求，无需 `@机器人`。网关先通过四级短路（已 `@`/私聊零分类开销直通 → 配置开关检查 → 0ms 寒暄/表情过滤 → 5 分钟缓存 + 小时预算上限的模型意图识别，不可用时回退内置规则）精准识别真实运维需求，非需求群闲聊即使在 `auto` 模式下也绝不误建工单或刷屏。可在配置页关闭「纯文本运维需求自动触发」。
   - **飞书原位流式进度卡与结构化排障卡片**：应用机器人模式下接单即发送「正在排障取证」进度卡片，并在多步只读取证过程中通过飞书 `PATCH /im/v1/messages/:message_id` **原位刷新步骤进度条与最新证据摘要**，收敛后原位升级为包含彩色严重级别副标题、双列核心元数据、`hr` 分区根因结论、精简 L0 取证轨迹、内联审批按钮与灰色 `note` 耗时/Token 遥测底栏的企业级卡片；完整命令输出自动归档至 `storages/ops-evidence/<ticketId>.json`。
   - **模型驱动的虚拟运维员工**：诊断工单时由模型读取需求、按需调用 L0 只读工具（`run_readonly_command` / `collect_sandbox_metrics` / `recall_ops_memory`）自主取证（完整透传推理模型 `replayState` 与稳定 `sessionId` 提升 Prompt KV Cache 命中率），再输出根因、严重级别与可选的受控处置建议 / 驾驶舱演进建议；高危命令仍走沙箱 L0–L3 防火墙与人工审批。模型不可用或失败时自动回退沙箱确定性引擎。
   - **驾驶舱自有 Token 与单工单归因账本**：`token_usage` 账本只记录本插件模型调用（需求识别 + 排障）的 provider 上报用量与积分，既支持单工单 Token/缓存读归因（展示在排障卡片底栏与驾驶舱工单列表），也按本地日聚合展示在驾驶舱面板、飞书 `/status` 卡片和 `ops_cockpit_read` 输出里，不混入整个 DSH 的其它会话。
   - **免建应用快速推送模式**：直接填入飞书群「自定义机器人 Webhook URL」与签名密钥，点击页面右上角 **「发送飞书测试卡片」** 即可验证。
3. **接入 Prometheus / Alertmanager / Grafana 主动告警（可选）**：
   - 告警推送 Webhook：`POST https://<你的-DSH-地址>/webhooks/feishu-ops/alerts`
   - 请求头携带：`X-Ops-Alert-Token: <配置页设置的告警 Token>`
   - 建议初期保持默认 **`observe`（观察模式）**：告警触发后只在驾驶舱记录 `would_accept` 供灰度审计而不打扰飞书群；验证无误后切换为 **`auto` 模式**开启全自动沙箱初筛与驾驶舱自演进。

---

## 四、 Agent 工具集与开发贡献（PR 指南）

本插件向 DSH 会话注册了 8 个原生工具（定义见 [`src/tools.js`](src/tools.js)）：

| 工具名 | 作用 |
| :--- | :--- |
| `ops_cockpit_read` | 读取当前驾驶舱布局、多沙箱实时指标快照、演进历史、活跃编排任务与哈希链状态 |
| `ops_cockpit_evolve` | Agent 自主新增/更新监控卡片、绑定沙箱 L0 探针、调整告警阈值（尊重人工锁） |
| `ops_sandbox_diagnose` | 在隔离沙箱执行 L0 只读取证、触发沙箱自主诊断，或将 L1/L2 命令送入人工审批队列 |
| `ops_memory_recall` | 按故障症状检索人类教导的运维铁律、历史纠偏案例与已验证 SOP Runbook |
| `ops_learning_record` | 将 DSH 会话中的人类复盘纠偏沉淀为环境铁律、案例教训或候选 SOP 草稿 |
| `ops_feishu_notify` | 向飞书群发送结构化运维交互卡片 |
| `ops_target_query` | 查询统一运维目标与环境模型（别名归一、负责人/依赖查询、配置快照漂移、提交候选资产事实） |
| `ops_audit_query` | 只读检索全生命周期 SHA-256 哈希链审计事件、校验链完整性、查询多步编排与一键导出事后复盘报告 |

### 提交 PR 前本地自测

仓库已内置 GitHub Actions CI（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)），提交 PR 前可在本地运行：

```bash
npm test
```

该测试会自动拉起真实的隔离 `sandbox-ops-agent` 子进程，完整校验零信任签名、L0–L3 防火墙、飞书事件握手、`observe/auto` 准入切换、驾驶舱 `v1 → v2 → v3` 自进化与回滚、高危命令加密审批与人机纠偏记忆召回。欢迎在其他环境实测后提 Issue 或 PR！
