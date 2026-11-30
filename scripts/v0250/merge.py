"""Merge local AnalyticsService JSON/CSV exports. No network or third-party dependencies."""
import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path


def rate(n, d):
    return round(n / d, 6) if d else None


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        if path.suffix.lower()==".json":
            data=json.load(f)
            if data.get("format")!="animal-catcher-local-events" or not isinstance(data.get("events"),list):
                raise ValueError(f"{path.name}: expected an event export")
            yield from data["events"]
        elif path.suffix.lower()==".csv":
            reader=csv.DictReader(f)
            if not {"eventId","scope","time","playerId","type","params"}<=set(reader.fieldnames or []):
                raise ValueError(f"{path.name}: expected event CSV columns")
            for row in reader:
                row["params"]=json.loads(row["params"])
                yield row
        else:
            raise ValueError(f"{path.name}: expected JSON or CSV")


def normalize(row):
    for key in ("eventId","playerId","type","time","scope"):
        if not isinstance(row.get(key),str) or not row[key]:
            raise ValueError("Incomplete event identity")
    if row["scope"] not in ("official","internal","preview","history"):
        raise ValueError("Unknown storage scope")
    result={k:row.get(k) or None for k in ("eventId","playerId","scope","gameVersion","pageId","type","levelId","sessionId")}
    result["levelVersion"]=int(row["levelVersion"]) if row.get("levelVersion") else None
    stamp=datetime.fromisoformat(row["time"].replace("Z","+00:00"))
    if stamp.tzinfo is None: raise ValueError("Missing time zone")
    result["ms"]=round(stamp.timestamp()*1000)
    result["params"]=row["params"]
    if not isinstance(result["params"],dict):raise ValueError("Malformed event parameters")
    return result


def summarize(events):
    players={e["playerId"] for e in events}
    lessons=defaultdict(set);pages=defaultdict(dict);attempts={};ends={};wins=set()
    for e in sorted(events,key=lambda r:(r["ms"],r["eventId"])):
        p,t,d=e["playerId"],e["type"],e["params"]
        if t=="tutorial_complete":lessons[p].add(d["lesson"])
        if e["pageId"] and t in ("game_launch","game_exit"):pages[p,e["pageId"]][t]=e["ms"]
        sid=p,e["sessionId"]
        if not e["sessionId"] or not e["levelId"]:continue
        if t=="level_enter":attempts.setdefault(sid,(e["levelId"],e["levelVersion"],e["ms"]))
        if t=="challenge_settled":ends[sid]=(d["result"],d["elapsedMs"])
        if t=="level_win":wins.add(sid)
    grouped=defaultdict(lambda:defaultdict(list))
    for sid,(level,version,ms) in attempts.items():
        grouped[level,version][sid[0]].append((ms,sid))
    levels=[]
    for (level,version),people in sorted(grouped.items(),key=lambda item:(item[0][0], item[0][1] or 0)):
        first=won=tries=unfinished=0;durations=[]
        for attempts_by_player in people.values():
            attempts_by_player.sort()
            results=[]
            for _,sid in attempts_by_player:
                result,elapsed=ends.get(sid,("won" if sid in wins else None,None))
                results.append(result)
                if result is None:unfinished+=1
                if elapsed is not None:durations.append(elapsed)
            tries+=len(results);first+=results[0]=="won";won+="won" in results
        levels.append(dict(levelId=level,levelVersion=version,reached=len(people),reachRate=rate(len(people),len(players)),
            firstWins=first,firstWinRate=rate(first,len(people)),eventualWins=won,eventualWinRate=rate(won,len(people)),
            attempts=tries,withoutRecordedOutcome=unfinished,meanAttempts=rate(tries,len(people)),settledWithDuration=len(durations),meanChallengeMs=rate(sum(durations),len(durations))))
    spans=[r["game_exit"]-r["game_launch"] for r in pages.values() if "game_exit" in r and "game_launch" in r and r["game_exit"]>=r["game_launch"]]
    completed=sum({"T01","T02","T03","T04","T05"}<=items for items in lessons.values())
    return dict(players=len(players),tutorialCompleted=completed,tutorialCompletionRate=rate(completed,len(players)),
                closedPageSessions=len(spans),pageSessionsWithoutCompleteSpan=len(pages)-len(spans),meanGameMs=rate(sum(spans),len(spans)),levels=levels)


def merge(paths):
    unique={};duplicates=0;ignored=0
    for path in paths:
        for raw in rows(path):
            e=normalize(raw)
            if e["scope"] not in ("internal","official"):ignored+=1;continue
            key=e["scope"],e["playerId"],e["eventId"]
            if key in unique:
                if unique[key]!=e:raise ValueError(f"{path.name}: conflicting copies of the same event")
                duplicates+=1
            else:unique[key]=e
    cohorts=defaultdict(list)
    for e in unique.values():cohorts[e["gameVersion"] or "legacy-unknown",e["scope"]].append(e)
    return dict(format="animal-catcher-offline-summary",version=1,files=len(paths),uniqueEvents=len(unique),
                duplicates=duplicates,ignoredPreviewOrHistory=ignored,cohorts=[dict(gameVersion=v,scope=s,**summarize(events)) for (v,s),events in sorted(cohorts.items())])


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files",nargs="+",type=Path)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    items=[f for p in args.files for f in (sorted(p.iterdir()) if p.is_dir() else [p]) if f.suffix.lower() in (".json",".csv") and f!=args.output]
    report=merge(items)
    text=json.dumps(report,ensure_ascii=False,indent=2)
    if args.output:args.output.write_text(text+"\n",encoding="utf-8")
    else:print(text)
