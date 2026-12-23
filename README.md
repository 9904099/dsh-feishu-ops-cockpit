# dsh-feishu-ops-cockpit (V2)

面向 **DeepSeek Harness (DSH `>=0.3.0-rc.2 <0.4.0`)** 的 **AI 运维工单工作台 × 持续成长的驻场虚拟运维工程师插件**（详细架构对标与设计蓝图见 [docs/ARCHITECTURE_V2.md](docs/ARCHITECTURE_V2.md)）。

![AI 运维工单智能体 V2 全景架构与界面设计总览](docs/design/00-v2-design-overview.png)

> 单张高清图：
> [① V2 总体架构与进化飞轮](docs/design/01-architecture-flywheel.png) ·
> [② 初始化 4 步引导建档工作室](docs/design/02-guided-onboarding-ui.png) ·
> [③ 单屏三栏运维工单工作台](docs/design/03-ticket-workbench-ui.png) ·
> [④ 八维项目大脑与飞书双向卡片](docs/design/04-project-brain-patrol-ui.png)

V2 彻底放下传统“单机指标折线图 + 探针卡片堆砌”的历史包袱，对标现网成熟 AI SRE 智能体（TierZero、Resolve AI、Cleric、HolmesGPT）、现代 ChatOps 工单台（Linear Asks、Atlassian Assist、Incident.io）与经典企业运维体系（腾讯蓝鲸 BK-ITSM/CMDB/SOPS、PagerDuty + Rundeck），围绕 **「虚拟运维工程师角色 + 引导式项目建档 + 单屏三栏运维工单工作台 + 执行中知识归纳 + 7×24 持续运维守护」** 重新构建：

- **🧑‍💻 持续成长的驻场虚拟运维工程师角色（默认名「灵枢 / Atlas」，可自定义）**：
  - 拥有专属姓名、头衔、行事准则与真实的**成长等级体系（`Lv.1` → `Lv.5` · EXP 与成长里程碑时间线）**；
  - **初始化引导式创建项目**：首次进入（或点击 `+ 引导接入项目`）时，由虚拟工程师通过 **4 步对话 + 交互卡片引导**完成目标项目的驻场交接（支持自然语言一句话立项、**一键上机 L0 只读摸底扫描**、**粘贴文档或扫描本地目录消化吸收**、**绑定飞书入口与开启持续巡检**）；
  - **它了解项目的一切（八维项目全景大脑 · `Project Brain`）**：围绕每个项目持续维护 `业务架构档案 (OPS.md)`、`入口域名与接口`、`主机/容器与服务拓扑`、`部署/配置/日志路径`、`负责人与飞书需求会话`、`标准 SOP`、`运维红线禁忌` 与 `7×24 持续巡检规则`，实时评估 **0%~100% 项目熟悉度**并主动感知认知盲区。
- **🎫 单屏三栏「运维工单工作台」（严格 `100vh` 零整页滚动）**：
  - **左栏 · 多源工单分诊队列**：统一接入飞书（免公网扫码长连接 + 全量私聊同事与群聊勾选侦听）、监控告警 Webhook（按指纹防抖聚合，零告警风暴）、7×24 持续巡检预警与人工建单；自动识别工单类型（`故障/变更/请求/咨询/巡检`）、优先级并自动路由到归属项目；
  - **中栏 · 虚拟工程师协同处置画布**：支持任意自选多模态模型（含飞书报错截图原生看图）；人工核实接单（可选发送飞书《工单已受理》卡片）→ 自动携带 `<project_brain>` 只读取证并生成解决方案 → 支持 **「📨 向飞书需求方发确认项卡片」**（需求方点击按钮或回复文字自动回流本单）、**「⚡ 分步执行继续交互」**、**「🚀 确认执行并发送完结回执」**（支持需求方点击 **「✅ 已解决」** 验收或 **「🔄 仍需跟进」** 一键重开）及一键切入**项目独立工作目录 DSH 深度会话**；
  - **右栏 · 项目全景上下文与本单实时知识归纳**：实时展示当前项目的红线、推荐 SOP（一键套用）与拓扑资产；工单执行过程中新发现的域名跳转、配置/日志路径、新红线与新 SOP 实时进入 **「✨ 本单归纳」**，结单归档时一键确认合入项目全景记忆并同步更新项目独立目录下的 `OPS.md`！
- **🛡️ 持续运维进化飞轮 & 正交安全护栏**：
  - 任意工单的核验探测可一键沉淀为项目的 **7×24 持续巡检守护项**（HTTP 域名探活、沙箱指标水位、沙箱 L0 只读命令），异常越界时自动携带该项目上下文与匹配 SOP 防抖建单；
  - 底层严格执行隔离容器/VM 沙箱零信任 HMAC 鉴权、L0 只读直通 / L1–L2 一次性 V2 签名授权 / L3 硬拦截、防锁死双人四眼确认、敏感凭据零明文脱敏与不可篡改 SHA-256 哈希链审计。

---

## 一、 一键部署独立沙箱运维 Agent（在目标 VM 或容器宿主机执行）

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash
```

自定义端口、节点 ID、部署模式或密钥：

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash -s -- \
  --mode auto \
  --port 18790 \
  --bind 0.0.0.0 \
  --id vm-prod-01
```

卸载沙箱 Agent：

```bash
curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash -s -- --uninstall
```

---

## 二、 在 DeepSeek Harness (DSH) 中安装本插件

要求：DeepSeek Harness `>=0.3.0-rc.2 <0.4.0`（Node.js `>= 22`）。

### 方式 A：通过 DSH CLI 从 GitHub 一键安装（推荐）

```bash
dsh plugin --profile web add github:9904099/dsh-feishu-ops-cockpit
```

### 方式 B：在 DSH Web 界面安装

打开 DSH Web 界面左侧栏 **Plugins（插件）** → 点击 **Add plugin（添加插件）** → 输入 `github:9904099/dsh-feishu-ops-cockpit` 完成安装并启用。

### 方式 C：克隆源码本地验证安装

```bash
git clone https://github.com/9904099/dsh-feishu-ops-cockpit.git
cd dsh-feishu-ops-cockpit
npm ci
npm test
dsh plugin --profile web add "$(pwd)"
```

---

## 三、 驻场虚拟运维工程师初始化与持续运维流程

1. **首次进入 — 引导式创建目标运维项目**：
   - 点击 DSH 左侧栏 **「运维工单工作台」**，驻场虚拟运维工程师 **「灵枢」** 会自动开启 4 步驻场交接引导；
   - **Step 1 立项**：填写或直接用一句自然语言告诉虚拟工程师项目名称、环境、负责人与主域名；
   - **Step 2 上机摸底**：绑定第一步部署的沙箱节点，点击 **「🔍 上机只读摸底探查」** 自动识别 OS、组件栈、监听端口、目录与域名跳转链路，并自动建立初始巡检规则；
   - **Step 3 消化资料**：粘贴项目现有 README / 架构说明 / 操作禁忌（或扫描本地文档目录），由虚拟工程师拆解为拓扑资产、SOP 与红线；
   - **Step 4 绑定飞书与开启持续守护**：手机飞书扫码一键绑定机器人（自动开启免公网 WebSocket 长连接并枚举全部私聊同事与群聊），勾选归属该项目的会话，完成驻场交接！
2. **日常工单协同与持续进化**：
   - 已勾选飞书会话中的运维诉求（含截图）、告警 Webhook（`POST /webhooks/feishu-ops/alerts`，请求头 `X-Ops-Alert-Token`）或持续巡检异常自动生成项目工单；
   - 核实接单 → 虚拟工程师结合项目全景记忆取证并给出方案（可一键向飞书需求方发交互确认卡）→ 确认执行并回执完结 → 本单新发现的拓扑、路径、红线与 SOP 自动合入项目全景大脑！

---

## 四、 DSH 原生工具集与自动化回归测试

本插件向 DSH 会话注册了 9 个原生工具（定义见 [src/tools.js](src/tools.js)），包括 `ops_project_manage`（读取/导入/归纳项目八维全景大脑）、`ops_sandbox_diagnose`、`ops_cockpit_read`、`ops_cockpit_evolve`、`ops_memory_recall`、`ops_learning_record`、`ops_feishu_notify`、`ops_target_query` 与 `ops_audit_query`。

运行全量 20 项端到端自动化验证套件：

```bash
npm test
```
