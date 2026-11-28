# 独立素材质量工具

这些工具只读取素材库和 `packages/operations/animals.json`，写入质量报告；不修改关卡、游戏引擎、正式图鉴素材、玩家存档或美术 PNG。

运行环境：Python 3.12，Pillow 12.1.1、NumPy 2.4.2（本轮实测版本）。在项目根目录运行：

```powershell
python -m pip install -r art-tools/requirements.txt
python art-tools/run_quality_tests.py
python art-tools/validate_library.py
```

独立拷贝时可传入 `--root <素材库目录> --database <原动物资料JSON>`。默认优先读取工程的动物资料；独立素材压缩包无该路径时读取 `source-data/animals.json` 的原文件字节快照，未修改其中任何资料。校验成功退出码为0；硬性质量失败为1；输入/程序运行错误为2。JSON和UTF-8 BOM CSV输出到素材库根目录，测试执行原文和机器报告写入 `art-tools/reports/`。

## 检查及边界

每张PNG独立解码，检查真实文件格式、尺寸、透明背景、无半透明边缘、有效像素及实际颜色。S/M/L分别要求22/26/28像素、300—400/400—500/500—600有效像素；三版及展示图要求六色，剪影要求单色。展示图与剪影的alpha矩阵必须完全相同。透明像素的隐藏RGB不影响重复检测。

每个调色板计算全部15对CIEDE2000。最小值低于20为失败；20—30仅为尚未达到尽量30的提示。颜色占有效像素低于3%为建议性警告，不会伪称硬性失败。报告保留未四舍五入的数值，界面可以显示小数。CSV含100种动物映射，其中第一阶段92条pending明确属于等待确认后的生产范围，不计为缺失文件。

校验器比对源资料中的动物ID、名字、类别和编号，不自行生成或调整它们。第一阶段必须恰好完成指定的8种动物。相同规格的不同动物若解码后像素完全相同会失败；只有轮廓相同会提示人工复查。metadata已声明的尺寸、计数及色差会与真实PNG交叉核对。

自动化不能判断动物辨识度、肢体完整性、细节是否合理、是否以无意义色块凑数，也不能证明S/M/L经过独立轮廓设计。它不证明关卡可解，不能代替实际编辑器导入及策划美术确认。

## 色彩计算来源

`color_science.py`是独立Python实现。sRGB先解码到线性RGB，再使用D65参考白 `[0.95047, 1, 1.08883]` 转换到CIELAB；**不是CSS lab()使用的D50**。CIEDE2000的kL/kC/kH均为1，处理了零色度和色相跨360度。

- [Sharma、Wu、Dalal：CIEDE2000作者主页](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/)及其[34对标准测试数据](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt)。论文：*The CIEDE2000 Color-Difference Formula: Implementation Notes, Supplementary Test Data, and Mathematical Observations*，2005，DOI 10.1002/col.20070。
- 数据于2026-11-28通过浏览工具读取作者的完整34行并以空格规范化存入 `test-data/ciede2000testdata.txt`。不是随机生成的“预期值”。每对独立测试，误差容许0.00005，与官方四位小数精度对应。作者Matlab代码仅用于核对公式，未复制进交付物。
- [W3C CSS Color 4转换说明](https://www.w3.org/TR/css-color-4/#color-conversion-code)说明sRGB线性化及XYZ/Lab转换流程；本项目选定D65以比较原生sRGB素材。
- Machado、Oliveira、Fernandes，*A Physiologically-based Model for Simulation of Color Vision Deficiency*，2009，DOI 10.1109/TVCG.2009.113。[作者原始补充页面](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html)本次访问超时，三组满强度矩阵已与[Colorspacious作者发布的实现和来源记录](https://github.com/njsmith/colorspacious/blob/master/colorspacious/cvd.py)逐数核对。

## 灰度及色觉模拟

`simulate_vision(PIL.Image, mode)`支持 `grayscale`、`protanopia`、`deuteranopia`、`tritanopia`。先线性化再应用Machado满强度矩阵，裁切sRGB色域后重新编码；灰度为线性相对亮度。所有预览保留源alpha和尺寸。它们仅供辅助人工检查，不作为关卡素材，不要求输出仍为六色，也不代表每一位色觉缺陷使用者的实际视觉。普通视力ΔE00≥20不意味着各种色觉缺陷下也≥20。

推荐输出位置为每动物目录 `previews/large-{grayscale,protanopia,deuteranopia,tritanopia}.png`。建议先查看轮廓，再观察相邻大色块在四种模式下是否合并；任何不易辨识区域应记录，而不是用自动通过标签代替人工判断。

## Python API

```python
from color_science import lab, delta_e2000, palette_metrics, simulate_vision
value = delta_e2000(lab('#172B4D'), lab('#FFF0C2'))
metrics = palette_metrics(['#172B4D','#FFF0C2','#F07828','#914BC3','#1CC3AD','#F16687'])
# metrics: palette, minDeltaE00, pairwiseDeltaE00[{a,b,deltaE00}],
#          passesMinimum20, meetsStretch30
```

`validate_library.inspect_png(path, variant)`直接返回 `(统计对象, RGBA数组或None)`，供生产脚本读取真实像素后生成metadata；返回统计包含 `palette[{hex,count,percentage}]`、`effectivePixels`、`minDeltaE00`、`semiTransparentPixels`、SHA-256及错误/提示列表。质量报告仍会再次独立读取PNG进行校验。
