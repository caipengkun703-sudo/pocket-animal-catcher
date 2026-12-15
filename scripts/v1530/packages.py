"""Offline file-level inventory of the two WeChat review builds; no SDK, cloud or uploads."""
import argparse
import csv
import hashlib
import json
from collections import defaultdict
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
DATA = Path("D:/AnimalCatcher")
CUBE = "assets/rc2/cube.webp.bin"
OLD_MANIFEST_HASH = "0cfe65cb0af695737e24525c1e6a6daff19ff3a91af2534cee4a1a3dacc14419"
INDEX_HASH = "7b94f497c466577cf20ffcebba87aafdeb65cd9f9f9634c8f75bd0c007447cf4"
MEDIA = (".bin", ".png", ".mp3")
NAMES = {
    "portrait": "高清图鉴原画", "shadow": "图鉴剪影", "island": "分类浮岛",
    "mascot": "品牌角色及动画图集", "scene": "分类横幅", "ui": "其他界面与图标",
    "bgm": "背景音乐", "sfx": "游戏音效", "code": "主逻辑与内嵌关卡",
    "entry": "分包入口", "config": "程序及导入配置", "unused": "未引用纹理",
}
SUSPECT = {"warning", "danger"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(condition, note):
    if not condition:
        raise ValueError(note)


def read_json(path):
    return json.loads(path.read_bytes())


def gallery_catalog(path):
    check(sha(path.read_bytes()) == INDEX_HASH, "图鉴运行时注册表摘要发生变化")
    info = read_json(path)
    check(len(info["byAnimalId"]) == 210 and len(info["islands"]) == 7, "图鉴或浮岛数量不符")
    catalog = {}

    def register(record, kind):
        name = record["path"] + ".bin"
        check(name not in catalog, "图鉴重复路径 " + name)
        catalog[name] = (kind, record["bytes"], record["sha256"])

    for animal in info["byAnimalId"].values():
        register(animal["collection"], "portrait")
        register(animal["silhouette"], "shadow")
    for record in info["islands"].values():
        register(record, "island")
    return catalog


def classify(name, js, catalog):
    """Follow the bundled resource names, including dynamically assembled paths."""
    if name in catalog:
        check(name[:-4] in js, "缺少图鉴路径 " + name)
        return catalog[name][0], "图鉴或浮岛注册表"
    if name == CUBE:
        check("cube" not in js, "构建中仍有 cube 引用，须复核")
        return "unused", "未引用，Stage5.3 不再打包"
    if name.endswith(".webp.bin"):
        path = name[:-4]
        if path in js:
            check("/mascots/" in path or "/animation/" in path or path.endswith("/chick-B.webp"), name)
            return "mascot", "角色注册表"
        key = PurePosixPath(path).stem
        check("assets/rc2/" in js and '"'+key+'"' in js, "未匹配运行时纹理 " + name)
        if "/scenes/" in path:
            check("scenes/" in js, name)
            return "scene", "分类路径拼接"
        return "ui", "界面图标路径拼接"
    if name == "assets/ui/game-club-home.png":
        check(name in js, name)
        return "ui", "游戏圈入口"
    if name == "assets/audio/home.mp3":
        check(name in js, name)
        return "bgm", "首页与关卡共用"
    if name.startswith("assets/audio/sfx/") and name.endswith(".mp3"):
        cue = PurePosixPath(name).stem.split("-")[0]
        check("assets/audio/sfx/" in js and '"'+cue+'"' in js, name)
        return "sfx", "已注册，未见主流程显式触发" if cue in SUSPECT else "事件映射与变体"
    if name in ("project.config.json", "game.json"):
        return "config", "工程配置"
    if name == "game.js":
        return "code", "小游戏主入口"
    if name.endswith("/game.js"):
        return "entry", "各分包独立入口"
    raise ValueError("构建中出现尚未分类的文件 " + name)


def inspect_build(path, catalog, textures, manifest, baseline):
    config = read_json(path / "game.json")
    roots = {x["root"].rstrip("/") + "/": x["name"] for x in config["subpackages"]}
    check(len(roots) == len(set(roots.values())) == 9, "分包根目录有误")
    js = (path / "game.js").read_text("utf-8")
    files, by_digest = {}, defaultdict(list)
    for p in sorted(path.rglob("*")):
        if not p.is_file() or p.name == "project.private.config.json":
            continue
        name = p.relative_to(path).as_posix()
        data = p.read_bytes()
        digest = sha(data)
        if baseline or name.endswith(MEDIA):
            check(manifest.get(name) == digest, "与已验收清单不符 " + name)
        if name in catalog:
            check((len(data), digest) == catalog[name][1:], name)
        if name in textures:
            check(digest == textures[name], "纹理源摘要不符 " + name)
        if name.endswith(".bin"):
            check(data[:4] == b"RIFF" and data[8:12] == b"WEBP", "纹理格式异常 " + name)
        kind, reference = classify(name, js, catalog)
        pkg = next((v for k, v in roots.items() if name.startswith(k)), "main")
        files[name] = dict(package=pkg, directory=PurePosixPath(name).parent.as_posix(),
                           kind=kind, reference=reference, bytes=len(data), sha256=digest)
        by_digest[digest].append(name)
    expected = set(manifest) if baseline else set(manifest) - {CUBE}
    check(set(files) == expected, f"缺少或多出文件 {sorted(set(files) ^ expected)}")
    check(catalog.keys() <= files.keys(), "缺少已登记图鉴或浮岛")
    check(all(k + "game.js" in files for k in roots), "缺少分包入口")
    duplicates = [{"sha256": h, "paths": items, "bytesEach": files[items[0]]["bytes"]}
                  for h, items in by_digest.items() if len(items) > 1]
    check(all(all(files[k]["kind"] == "entry" for k in d["paths"]) for d in duplicates),
          "主包或分包存在重复内容，需复核")
    return files, duplicates


def compare(before, after):
    def delta(old, new):
        return dict(beforeCount=len(old), afterCount=len(new), beforeBytes=sum(old),
                    afterBytes=sum(new), deltaBytes=sum(new) - sum(old))

    def collect(group=None):
        result = defaultdict(lambda: [[], []])
        for i, data in enumerate((before, after)):
            for item in data.values():
                result[item[group] if group else "all"][i].append(item["bytes"])
        return {k: delta(*result[k]) for k in sorted(result)}

    return {"total": collect()["all"], **{g: collect(g) for g in ("package", "kind", "directory")}}


def markdown_table(items, labels=None):
    rows = ["| 项目 | 原件数 | 现件数 | 5.2 字节 | 5.3 字节 | 变化字节 |",
            "|---|---:|---:|---:|---:|---:|"]
    for key, value in items.items():
        label = (labels or {}).get(key, key)
        rows.append(f"| {label} | {value['beforeCount']} | {value['afterCount']} | "
                    f"{value['beforeBytes']:,} | {value['afterBytes']:,} | {value['deltaBytes']:+,} |")
    return "\n".join(rows)


def report(out, before, after, stats, duplicates):
    rows = []
    for path, old in sorted(before.items()):
        new = after.get(path, {})
        rows.append(dict(path=path, package=old["package"], kind=old["kind"],
                         directory=old["directory"], reference=old["reference"],
                         beforeBytes=old["bytes"], afterBytes=new.get("bytes", 0),
                         deltaBytes=new.get("bytes", 0) - old["bytes"],
                         beforeSha256=old["sha256"], afterSha256=new.get("sha256", "")))
    retained = [x for x in rows if x["path"].endswith(MEDIA) and x["afterSha256"]]
    pending = [x for x in retained if "未见" in x["reference"]]
    check(all(x["beforeSha256"] == x["afterSha256"] for x in retained), "存在资源变化")
    out.mkdir(parents=True, exist_ok=True)
    with (out / "packages.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    data = dict(**stats, categoryNames=NAMES, duplicates=duplicates, files=rows,
                unchangedMediaCount=len(retained), scope="wechat-review raw bytes, excluding project.private.config.json",
                baselineManifestSha256=OLD_MANIFEST_HASH, artRegistrySha256=INDEX_HASH)
    (out / "packages.json").write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    main = stats["package"]["main"]
    total = stats["total"]
    packages = {"主包": main, **{k:v for k,v in stats["package"].items() if k != "main"}, "合计": total}
    kinds = {k:stats["kind"][k] for k in NAMES}
    text = f"""# PERF-001　微信独立验收包逐文件对照

比较 Stage5.2 与 Stage5.3 的 wechat-review。读取 game.json 中的分包根目录，按文件实际字节相加，计入 project.config.json，排除开发者工具生成的 project.private.config.json。表中变化等于本次减上次。所有数值均为本地导入目录大小，微信开发者工具的编译、压缩和上传计量另行核对。

## 包体

本次主包 {main['afterBytes']/1048576:.3f} MiB，全部 {total['afterBytes']/1048576:.3f} MiB，减少 {-total['deltaBytes']:,} 字节。分包目录和 game.json 一致。主包包含首屏资源、逻辑、内嵌关卡、共享音频和部分图鉴，主包大小不能直接代表首屏解码量。

{markdown_table(packages)}

## 资源分类

{markdown_table(kinds, NAMES)}

七座浮岛和四张分类横幅分开统计。图鉴及浮岛沿用原有运行时 WebP，封装为 .bin。首页及游戏共用一首背景音乐。主逻辑用重复数据结构共用构造函数的方式精简，game.js 减少 {-kinds['code']['deltaBytes']:,} 字节。project.config.json 中验收名称和说明随版本更新。

## 重复、废弃及引用检查

- 两版按全文件 SHA-256 交叉检查。图片、音乐和音效均无重复副本。相同文件仅为九个分包各自的 14 字节 game.js 入口，合计 126 字节，分别保留。
- 原包未匹配到 cube 纹理的运行时引用，本轮仅移除 {CUBE} 的打包项，节省 {before[CUBE]['bytes']:,} 字节，不动美术源文件。旧战斗音乐、旧首页背景及被原生游戏圈图标替代的 club.webp 均未进入这两份验收包。
- 图鉴、浮岛及品牌角色按路径注册。其余 UI、横幅和音效按运行时拼接规则核对名称、路径前缀与事件。warning.mp3、danger.mp3 共 {sum(i['afterBytes'] for i in pending):,} 字节，已在音效映射及旧回归测试中注册，静态检索未见本次主流程直接触发，保留待确认。静态匹配不代表每个资源都已在真机解码播放。
- 以 Stage5.2 验收包 wechat-files.sha256 核对 {len(before)} 个文件。保留的 {len(retained)} 个媒体文件逐项一致。另按运行时图鉴注册表复核 210 张原画、210 张剪影和 7 座浮岛各自的字节数及 SHA-256。没有新压缩或重采样。
- 历史文件清单 SHA-256 为 {OLD_MANIFEST_HASH}。运行时图鉴注册表 SHA-256 为 {INDEX_HASH}。
- packages.csv 记录每个相对路径、归属、静态引用依据、两版摘要及字节差。packages.json 另含分类、分包、目录和重复文件分组。

## 按直接所在目录统计

每个文件只计入其直接父目录，点号代表根目录。

{markdown_table(stats['directory'])}
"""
    (out / "packages.md").write_text(text, encoding="utf-8")
    print(json.dumps(dict(total=total, main=main, retainedMedia=len(retained), gameJs=after["game.js"]), ensure_ascii=False))


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--before", type=Path, default=DATA / "v120-stage5.2-review/wechat-review")
    args.add_argument("--after", type=Path, default=DATA / "v120-stage5.3-review/wechat-review")
    args.add_argument("--out", type=Path)
    args.add_argument("--manifest", type=Path)
    opts = args.parse_args()
    source = (opts.manifest or opts.before.parent / "reports/wechat-files.sha256").read_bytes()
    check(sha(source) == OLD_MANIFEST_HASH, "Stage5.2 原始文件清单哈希不符")
    manifest = {path: digest for digest, path in (s.split("  ", 1) for s in source.decode("utf-8-sig").splitlines())}
    catalog = gallery_catalog(ROOT / "campaign/v120-stage52-art/index.json")
    textures = {r["output"]+".bin":r["sha256"] for r in read_json(ROOT / "wechat-minigame/art/rc2/files.json")}
    before, dup1 = inspect_build(opts.before, catalog, textures, manifest, True)
    after, dup2 = inspect_build(opts.after, catalog, textures, manifest, False)
    changed = [name for name in before if before[name] != after.get(name)]
    check(set(changed) == {CUBE, "game.js", "project.config.json"}, "需核对变更清单 " + str(changed))
    check(dup1 == dup2 and len(dup1) == 1 and len(dup1[0]["paths"]) == 9 and dup1[0]["bytesEach"] == 14,
          "重复文件分组异常")
    report(opts.out or opts.after.parent / "reports", before, after, compare(before, after), {"before":dup1,"after":dup2})


if __name__ == "__main__":
    main()
