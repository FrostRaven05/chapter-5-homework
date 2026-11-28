# Agent 对话轨迹图

第五章作业做了一个能离线打开的对话轨迹图。默认示例里，用户请 Pi 检查订单列表。Pi 读了审查用的技能文件，随后请用户提供源码和测试入口。这次对话有两轮，图上可以看到每轮实际发生的调用。

## 运行与操作

1. 完整解压 ZIP，保留原来的目录结构。
2. 用 Edge、Chrome 或 Firefox 打开[轨迹图](deliverables/frontend/index.html)。HTML、CSS、JavaScript 和示例数据都在本地，无需安装依赖、启动服务或配置 API Key。
3. 在同一条时间轴上查看每次调用的开始时间、耗时和摘要。点选一行可看输入和输出。
4. 切换到并行样例。两次工具调用各用 2 秒，在第 2 到第 3 秒重叠，整段对话用时 5 秒。可以用这组数核对图上的位置。

若浏览器环境要求使用 HTTP，可在本项目目录执行下面的命令，再打开 http://127.0.0.1:8000 。此方式需要 Python 3，按 Ctrl+C 可停止服务。

```shell
python -m http.server 8000 --bind 127.0.0.1 --directory deliverables/frontend
```

## 文件导览

| 文件或目录 | 内容 |
|---|---|
| [演示入口](deliverables/frontend/index.html) | 浏览器直接打开 |
| [示例数据](deliverables/frontend/data.js) | 默认课程对话与并行样例 |
| [设计说明](design/DES-01.md) | 页面设计、轮次定义、计时与配对方式 |
| [开发任务](plans/TASK-01.md) | 作业要求和检查方法 |
| [交付记录](check/00-env/pipeline-status.md) | 各阶段用了哪些课程技能、完成了什么 |
| [验收目录](check/) | 浏览器验收、运行截图与复现材料 |

[飞书作业原题](https://geekbang.feishu.cn/docx/AJL0dQv70ofdESxvagDcCCb1n3f)

## 运行截图与数据核对

![默认课程对话的轨迹及工具输入输出](check/screenshots/01-trace.png)

从用户提问到 Pi 生成最终回答，共 17.875 秒。第一轮里，模型用了 5.557 秒，随后工具用了 5 毫秒读取技能文件。第二轮只有一次模型调用，用了 12.289 秒，是这段对话中耗时最长的一步。页面显示 UTC+08:00，核对原始记录时用 UTC。[示例数据来源](design/示例数据来源.md) · [并行样例截图](check/screenshots/02-parallel.png)

要核对课程原始记录，把 week05.zip 放在项目的上一级目录，然后在项目目录运行下面的命令。脚本只用到 Python 3 标准库。

```shell
python check/verify_source.py ../week05.zip
```
