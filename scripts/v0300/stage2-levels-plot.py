"""Plot the frozen experience tiers and two independently measured metrics."""
import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.ticker import PercentFormatter, MultipleLocator

root = Path(__file__).resolve().parents[2]
folder = root / "docs" / "v0300-stage2" / "difficulty"
rows = json.loads((folder / "summary.json").read_text(encoding="utf-8"))["curve"]
font = next((name for name in ("Microsoft YaHei", "Noto Sans CJK SC", "SimHei", "PingFang SC")
             if any(f.name == name for f in font_manager.fontManager.ttflist)), None)
if font:
    plt.rcParams["font.sans-serif"] = [font]
plt.rcParams["axes.unicode_minus"] = False
orders = [r["order"] for r in rows]
fig, (upper, lower) = plt.subplots(2, 1, figsize=(13.8, 8), sharex=True, layout="constrained")
fig.suptitle("动物园章节 · 25 关难度与策略通关率", fontsize=20, fontweight="bold")
upper.plot(orders, [r["tier"] for r in rows], "--", color="#a16325", label="策划档位")
upper.plot(orders, [r["scoreV1"] for r in rows], "o-", color="#206858", label="实测 V1 分数", markersize=4)
samples = [r for r in rows if r["sample"]]
upper.scatter([r["order"] for r in samples], [r["scoreV1"] for r in samples], marker="D", s=55, color="#192957", label="已验收样例", zorder=5)
upper.set_ylabel("档位 / 分数")
upper.legend(ncol=3)
lower.plot(orders, [r["releaseRate"] for r in rows], "o-", color="#237ca3", label="优先释放槽位", markersize=4)
lower.plot(orders, [r["lookaheadRate"] for r in rows], "s-", color="#ae5a87", label="三步前瞻", markersize=3)
lower.yaxis.set_major_formatter(PercentFormatter(1))
lower.set_ylabel("独立复核通关率")
lower.set_xlabel("正式关卡编号")
lower.xaxis.set_major_locator(MultipleLocator(1))
lower.legend(ncol=2)
for axis in (upper, lower):
    axis.set_xlim(100.5,125.5)
    axis.grid(axis="y", alpha=.23)
    axis.spines["top"].set_visible(False)
    axis.spines["right"].set_visible(False)
fig.savefig(folder / "difficulty-curve.png", dpi=145, bbox_inches="tight")
plt.close(fig)
