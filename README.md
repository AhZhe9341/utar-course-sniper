# UTAR Course Registration Sniper (V1.9)

A fast, lightweight Tampermonkey user script for the UTAR Course Registration System (`unitreg.utar.edu.my`). It automates entering `Register Course`, searching course codes, matching exact `L/T/P` slots, skipping full/unavailable courses, and submitting your priority queue—while keeping full manual control over login, CAPTCHA, and safety.

专为 UTAR 选课系统打造的轻量级油猴半自动抢课助手。支持自动进入 `Register Course`、填码搜课、精确匹配 `L/T/P` 班次、满员秒跳过并提交队列；不自动登录/过验证码，也绝不误触退课。

---

## One-Click Install / 一键安装

[![Install with Tampermonkey](https://img.shields.io/badge/Install-Tampermonkey-00485B?style=for-the-badge&logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/AhZhe9341/utar-course-sniper/main/utar-course-sniper.user.js)

1. Install the **[Tampermonkey](https://www.tampermonkey.net/)** extension in Chrome or Edge.
2. Click the **Install** button above (or open `utar-course-sniper.user.js` → click **Raw**).
3. Click **Install** in the Tampermonkey tab.
4. *(Chrome/Edge)* If the floating panel does not appear, go to `chrome://extensions/` → **Tampermonkey** → **Details** → enable **Allow User Scripts**, then refresh the page.

> **中文步骤：** 安装 Tampermonkey 扩展 → 点击上方安装按钮（或打开 `utar-course-sniper.user.js` 点 **Raw**）→ 点击安装。若刷新 UTAR 页面未显示悬浮窗，请在浏览器扩展详情页开启 **Allow User Scripts（允许运行用户脚本）** 后刷新。

---

## Key Features (V1.9) / 核心功能

* **Fast Cross-Page Automation / 跨页极速流转:** Boots on `document-end`, automatically clicks `Register Course` from the main registration page, fills the course code, clicks `View`, ticks matching `L/T/P` checkboxes, clicks `Add`, and advances to the next course.
* **Course Titles & Slot Diagnostics / 课名显示与满员诊断:** Extracts and displays course titles directly under each course code (hover for full title) and distinguishes `0 avail`, `full/closed`, and `not found` when skipping.
* **Drag-and-Drop Priority Reorder / 直接拖拽调序:** Drag any course row up or down (or focus a row and press `↑` / `↓`) to change registration priority; order persists in `localStorage`.
* **In-Page TTAP Timetable Editor / 网页内编辑课表:** Click **Edit** to paste TTAP timetable text directly with live course/slot validation (`Ctrl + Enter` to save, `Esc` to cancel).
* **Draggable HUD & Auto-Dock Hide / 可拖动面板与一键隐藏:** Drag the header to reposition anywhere inside the viewport (double-click header to reset). Clicking **Hide** collapses the panel into a compact top-right pill (`Sniper ▾`) while keeping **STOP** accessible during runs.
* **Pre-Registration Preview Check / 开放前预览页自检:** Run **Preview Check** on `Course Timetable Preview` (`masterScheduleSurvey.jsp`) to verify all target slots highlight green before registration opens.

---

## Quick Start / 快速使用

1. **Import Timetable / 导入课表:** Open any UTAR registration page, click **Edit**, paste your TTAP timetable text, and click **Save Timetable**.
2. **Set Priority / 排列优先级:** Drag high-demand courses to the top of the list.
3. **Preview Check / 预览核对:** Go to **Course Timetable Preview** and click **Preview Check** to confirm all target slots match.
4. **Start Registration / 开抢:** Log in manually (including CAPTCHA), stay on **My Course Registration**, refresh when the window opens, and click **Start**.

---

## Panel Controls / 面板按钮说明

| Control / Status | Description / 说明 |
| :--- | :--- |
| **`Start`** | Starts or resumes the registration queue from the current course. / 从当前进度启动或续跑。 |
| **`STOP`** | Immediately halts automation and restores native browser dialogs. / 立即急停并恢复浏览器原生弹窗。 |
| **`Edit`** | Opens the in-page TTAP timetable editor (locked while running). / 打开网页内课表编辑框（运行中锁定）。 |
| **`Reset`** | Resets queue progress back to `Pending` (requires 2nd click `Confirm?` when progress exists). / 重置进度（有进度时需二次点击确认防误触）。 |
| **`Hide` / `Sniper ▾`** | Minimizes to the top-right corner; shows live progress or outcome summary. / 收起至右上角，显示进度或战果摘要。 |
| **`✓ Submitted`** | All target slots matched and `Add` was clicked (max 1 attempt per course). / 全部班次命中并已点击 `Add`（每科限 1 次）。 |
| **`✕ Manual`** | Slot full/disabled/missing or system alert triggered; skipped for manual Plan B. / 满员/不可选或系统弹窗，已跳过待手动处理。 |

---

## Safety & Dry Run / 安全机制与演练模式

* **No Auto-Login / No CAPTCHA Bypass:** You always log in manually.
* **No Auto-Drop:** Actively ignores drop tables and any checkbox/radio containing `drop`, `del`, or `remove`.
* **Single-Attempt Limit:** Each course is submitted at most once to prevent infinite loops.
* **Dry Run Mode:** To test without submitting, set `const DRY_RUN = true;` near the top of the script and save. Remember to switch it back to `false` (**LIVE**) before actual registration.

---

## Disclaimer / 免责声明

This script is a personal productivity tool for educational and convenience purposes. Use responsibly and always verify your final registered timetable on the official UTAR portal.
