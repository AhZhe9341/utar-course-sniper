# UTAR Course Registration Sniper (V1.9)

<p align="center">
  <b>UTAR 半自动抢课助手 · 零基础保姆级使用教程</b><br>
  A lightweight Tampermonkey helper for UTAR Course Registration (<code>unitreg.utar.edu.my</code>)
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/AhZhe9341/utar-course-sniper/main/utar-course-sniper.user.js">
    <img src="https://img.shields.io/badge/ONE--CLICK_INSTALL-Tampermonkey-00485B?style=for-the-badge&logo=tampermonkey&logoColor=white" alt="Install with Tampermonkey" />
  </a>
</p>

<p align="center">
  <a href="#中文保姆级教程">🇨🇳 中文零基础教程</a> &nbsp;|&nbsp;
  <a href="#english-beginner-guide">🇬🇧 English Beginner Guide</a>
</p>

---

## 🇨🇳 中文保姆级教程

> [!NOTE]
> **这个工具能做什么？安全吗？**
> 它只在你的浏览器里帮你自动点按钮：**进入 `Register Course` → 填科目代码 → 点 `View` → 勾选 `L/T/P` → 点 `Add` → 满员秒跳过下一门**。
> - **绝不**收集或保存你的账号密码，不自动登录，不过验证码。
> - **绝不**触碰退课（Drop）按钮，不会误删已选课程。
> - 随时可以点击红色 **`STOP`** 按钮立刻停止，拿回手动控制权。

### 第一步：安装油猴插件并开启权限（只需做一次）

1. 用电脑上的 **Chrome** 或 **Edge** 浏览器安装 **[Tampermonkey（篡改猴）](https://www.tampermonkey.net/)** 扩展（黑底两个白圆点图标）。
2. **开启用户脚本权限（最容易漏掉的一步）：**
   - **Chrome：** 在地址栏输入 `chrome://extensions/` 回车 → 找到 **Tampermonkey** → 点击 **详细信息 (Details)** → 打开 **允许运行用户脚本 (Allow User Scripts)**。
   - **Edge：** 在地址栏输入 `edge://extensions/` 回车 → 找到 **Tampermonkey** → 点击 **详细信息 (Details)** → 确保权限已开启。

> [!IMPORTANT]
> 如果不做第 2 步，打开 UTAR 网页时右上角**不会显示**黑色悬浮窗！

### 第二步：一键安装抢课脚本

1. 点击页面最上方的 **`ONE-CLICK INSTALL`** 按钮（或点开本仓库里的 `utar-course-sniper.user.js` 再点右上角 **`Raw`**）。
2. 浏览器会自动弹出 Tampermonkey 安装页，点击绿色的 **安装 (Install)** 即可。
   > 如果点开后只看到一堆英文代码，请检查第一步的插件是否已安装并启用，然后刷新页面重试。

### 第三步：导入 TTAP 课表 & 拖拽排顺序

1. 正常登录 UTAR 选课系统（`unitreg.utar.edu.my`），打开 **Course Timetable Preview** 或 **My Course Registration**，右上角会出现黑色悬浮窗 **`UTAR Sniper V1.9`**。
2. 点击悬浮窗里的 **`Edit`**，把你在 **TTAP** 排好的课表文字直接复制粘贴进去（每门课之间空一行）：

```text
UKMM1043
Basic Economics, Accounting & Management
    L(1) - KB213 [Physical]
    -
    -

UECS2233
Electronic Commerce
    L(1) - KB204 [Physical]
    -
    P(2) - KB607 [Physical]
```

3. 看到输入框下方显示绿色 **`✓ X course(s) · Y slot(s) ready`** 后，点击 **`Save Timetable`** 保存（快捷键：`Ctrl + Enter` 保存，`Esc` 取消）。
4. **调整抢课优先级：** 直接用鼠标**按住任意一门课上下拖动**，把最难抢的课放最前面，松手即自动保存（刷新网页不丢失）。

### 第四步：开放前彩排自检（强烈建议）

1. 切换到 **Course Timetable Preview** 页面。
2. 点击悬浮窗里的蓝色按钮 **`Preview Check`**。
3. 核对每一门课的结果：
   - 绿色 **`✓ Matched`** 且网页对应行变绿 → 班号完全正确，准备就绪。
   - 红色 **`✕ Missing`** → 你填的班号和学校开课表对不上，点 **`Edit`** 检查修改。

### 第五步：正式抢课当天怎么操作

1. **提前 5 分钟手动登录：** 自己完成账号密码和验证码登录，停留在 **My Course Registration** 页面。
2. **到点刷新：** 选课开放时按 **`F5`** 刷新，确认页面出现 **`Register Course`** 按钮。
3. **点击 `Start` 后松手：** 点一次绿色 **`Start`** 按钮，期间不要乱点页面。脚本会自动按顺序逐门填码、勾选并提交，遇到满员会自动跳过绝不卡死。
4. **手动收尾：** 全部跑完后，顶部会显示战果（如 `Done: 3 submitted, 1 manual`）。标红显示 **`✕ Manual`** 的科目就是满员没抢到，直接手动选 Plan B 即可。

### 面板按钮与状态速查

| 按钮 / 状态 | 作用说明 |
| :--- | :--- |
| **`Start`** | 启动或继续自动抢课。 |
| **`STOP`** | **紧急刹车！** 随时可点，立刻停止所有自动操作。 |
| **`Edit`** | 打开/关闭课表编辑框（抢课运行中自动锁定）。 |
| **`Reset`** | 把所有科目重置回 `Pending`；已有进度时需连续点两次（`Confirm?`）防止手滑清空。 |
| **`Hide` / `Sniper ▾`** | 一键收起到右上角变成小按钮不挡视线（运行中仍保留 `STOP`）。 |
| **拖动顶部标题栏** | 按住 `⋮⋮ UTAR Sniper V1.9` 可随意移动位置；**双击标题栏**自动复位回右上角。 |
| **`• Pending` / `▶ Running`** | 排队等待中 / 正在抢这一门（蓝色高亮）。 |
| **`✓ Submitted`** | 目标班次全命中，已点击 `Add` 提交（每门课最多自动尝试 1 次）。 |
| **`✕ Manual`** | 满员（`0 avail`）、关闭或系统弹窗报错，已跳过待手动处理。 |

### 常见问题（FAQ）

<details>
<summary><b>1. 装完脚本后打开 UTAR 页面，右上角什么都没有？</b></summary>
<br>
99% 是 Chrome 没有开启用户脚本权限。打开 <code>chrome://extensions/</code> → 找到 Tampermonkey → 点击 <b>详细信息</b> → 打开 <b>允许运行用户脚本 (Allow User Scripts)</b>，然后回 UTAR 页面按 <code>F5</code> 刷新。
</details>

<details>
<summary><b>2. 抢到一半网页卡死或出现 502 报错怎么办？</b></summary>
<br>
直接按 <code>F5</code> 刷新网页。如果脚本没有自动继续，再点一次 <b>Start</b> 就会接着没抢完的科目继续跑；如果想从头再来，点两次 <b>Reset</b> 再点 <b>Start</b>。
</details>

<details>
<summary><b>3. 怎么彻底关闭脚本改回纯手动？</b></summary>
<br>
点击悬浮窗里的红色 <b>STOP</b> 即可；或点击浏览器右上角的油猴图标，把 <code>UTAR Course Registration Sniper</code> 开关关闭后按 <code>F5</code> 刷新。
</details>

<details>
<summary><b>4. 换新学期需要重新安装吗？</b></summary>
<br>
不需要。直接点击悬浮窗里的 <b>Edit</b>，删掉旧课表，贴入新学期的 TTAP 课表再点 <b>Save Timetable</b> 即可。
</details>

---

## 🇬🇧 English Beginner Guide

> [!NOTE]
> **What does it do? Is it safe?**
> It runs locally in your browser to automate repetitive clicks: **click `Register Course` → enter course code → click `View` → tick exact `L/T/P` slots → click `Add` → skip full courses automatically**.
> - **No auto-login / No CAPTCHA bypass** — you always log in manually.
> - **No auto-drop** — actively ignores drop tables and delete checkboxes.
> - Click red **`STOP`** at any time to take over manually.

### Step 1: Install Tampermonkey & Enable Permissions (One-Time Setup)

1. Install **[Tampermonkey](https://www.tampermonkey.net/)** on **Chrome** or **Edge**.
2. **Enable User Scripts permission (Crucial!):**
   - **Chrome:** Open `chrome://extensions/` → **Tampermonkey** → **Details** → turn **ON** **Allow User Scripts**.
   - **Edge:** Open `edge://extensions/` → **Tampermonkey** → **Details** → ensure script permissions are enabled.

> [!IMPORTANT]
> Without Step 2, the floating panel will **not** appear on UTAR pages.

### Step 2: One-Click Install

1. Click the **`ONE-CLICK INSTALL`** button at the top of this page (or open `utar-course-sniper.user.js` → click **`Raw`**).
2. Click **Install** in the Tampermonkey tab that opens.

### Step 3: Paste Your TTAP Timetable & Reorder

1. Log in to `unitreg.utar.edu.my` and open **Course Timetable Preview** or **My Course Registration**. You will see **`UTAR Sniper V1.9`** in the top-right corner.
2. Click **`Edit`** and paste your TTAP timetable text (leave a blank line between courses):

```text
UKMM1043
Basic Economics, Accounting & Management
    L(1) - KB213 [Physical]
    -
    -

UECS2233
Electronic Commerce
    L(1) - KB204 [Physical]
    -
    P(2) - KB607 [Physical]
```

3. Once you see green **`✓ X course(s) · Y slot(s) ready`**, click **`Save Timetable`** (`Ctrl + Enter` to save, `Esc` to cancel).
4. **Set priority:** Drag any course row up or down (or focus a row and press `↑` / `↓`). Order saves automatically in `localStorage`.

### Step 4: Pre-Registration Check (Recommended)

1. Switch to **Course Timetable Preview** and click the blue **`Preview Check`** button.
2. Confirm every course shows green **`✓ Matched`** (and highlights green on the table). If any shows **`✕ Missing`**, click **`Edit`** to fix the slot number.

### Step 5: On Registration Day

1. **Log in 5 minutes early** (including CAPTCHA) and stay on **My Course Registration**.
2. Press **`F5`** when registration opens until the **`Register Course`** button appears.
3. Click the green **`Start`** button once and keep hands off. The script registers courses in order and skips full/closed slots immediately.
4. When finished, check the summary bar (e.g. `Done: 3 submitted, 1 manual`). Handle any red **`✕ Manual`** courses manually with your Plan B.

### Controls & Status Reference

| Control / Status | Description |
| :--- | :--- |
| **`Start`** | Starts or resumes the registration queue. |
| **`STOP`** | Emergency brake—halts automation immediately and restores native dialogs. |
| **`Edit`** | Opens the in-page TTAP timetable editor (locked while running). |
| **`Reset`** | Resets all courses to `Pending` (requires 2nd click `Confirm?` when progress exists). |
| **`Hide` / `Sniper ▾`** | Collapses to a compact top-right pill (keeps `STOP` accessible while running). |
| **Drag Header** | Drag `⋮⋮ UTAR Sniper V1.9` to move; **double-click** header to snap back to top-right. |
| **`✓ Submitted`** | All slots matched and `Add` was clicked (max 1 attempt per course). |
| **`✕ Manual`** | Full (`0 avail`), closed, or portal alert—skipped for manual Plan B. |

> [!TIP]
> **Want to practice without submitting?** Open the script in Tampermonkey, change `const DRY_RUN = false;` near the top to `true`, and save. Remember to switch it back to `false` (**LIVE**) before actual registration.

---

## Disclaimer / 免责声明

This script is a personal productivity tool for educational and convenience purposes. Always verify your final registered timetable on the official UTAR portal.
