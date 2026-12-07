"""Verify production/test separation and numerical evidence from this RC's own build."""
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/"docs/v100-rc"
BASE="3c647e9"

def read(p):
    return json.loads(p.read_bytes())

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def git(*args):
    return subprocess.check_output(["git","-C",str(ROOT),*args]).decode("utf8")

def main():
    prod=ROOT/"wechat-minigame/dist"
    binary=prod/"game.js"
    script=binary.read_text(encoding="utf8")
    testing=(ROOT/"wechat-minigame/dist-test/game.js").read_text(encoding="utf8")
    ids=read(ROOT/"wechat-minigame/ad-units.production.json")
    assert len(ids)==6 and len(set(ids.values()))==3
    assert all(i in script and i not in testing for i in ids.values())
    assert not re.search(r'vconsole|模拟失败|仅供开发验收|test-0262:|任意关卡解锁|自动通关|createBannerAd|createInterstitialAd|createSplashAd|-----BEGIN .*PRIVATE KEY-----',script,re.I)
    assert "test-0262:" in testing
    assert "看视频" in script and "库存不足时可看视频获取" not in script
    assert "1.0.0" in script and "createRewardedVideoAd" in script
    assert not (prod/"game.js.map").exists()
    assert all(not any(s in p.parts for s in ["editor","backend","node_modules","docs",".git"]) for p in prod.rglob("*"))
    info=read(OUT/"verified-build.json")
    assert info["gameJsSha256"]==sha(binary)
    assert read(OUT/"interaction/interaction.json")["passed"]
    for evidence in ["interaction/interaction.json","practice/practice-browser/report.json","stability/canvas-stability.json","home/interaction.json"]:
        data=read(OUT/evidence)
        assert data["binary"]["sha256"]==sha(binary),evidence
    prev=read(OUT/"regression/baseline-levels.json")
    final=read(OUT/"regression/final-levels.json")
    assert final==prev and len(final["officialLevels"])==125
    roots=["campaign","assets","packages/core","packages/visible-bonds","packages/economy","wechat-minigame/music","wechat-minigame/art","wechat-minigame/content","wechat-minigame/ad-units.production.json"]
    assert git("diff",BASE,"--name-only","--",*roots).strip()==""
    testfiles=git("ls-tree","-r","--name-only",BASE,"tests","wechat-minigame/tests").splitlines()
    assert all((ROOT/path).is_file() for path in testfiles)
    suites={}
    for f in ["baseline-all","baseline-wechat","final-all","final-wechat"]:
        log=(OUT/(f+".log")).read_text(encoding="utf-8-sig")
        totals={k:int(re.search(r"(?m)^.*?\b"+k+r" (\d+)\s*$",log).group(1)) for k in ["tests","pass","fail","skipped","cancelled"]}
        assert totals["tests"]==totals["pass"] and not any(totals[k] for k in ["fail","skipped","cancelled"])
        suites[f]=totals
    summary={"gameJsSha256":sha(binary),"formalFiles":info["files"],"formalRealPlacements":3,"developmentRealPlacements":0,"regulatedProductionExclusionsPassed":True,"unchangedSourceRoots":roots,"historicalTestFilesPresent":len(testfiles),"suites":suites,"proofs":125,"physicalDevices": "See 真机记录.md"}
    (OUT/"release-isolation.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf8")

if __name__=="__main__":
    main()
