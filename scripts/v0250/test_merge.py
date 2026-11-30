"""Synthetic aggregation fixtures only. Run with python -B scripts/v0250/test_merge.py."""
import csv
import json
import tempfile
import unittest
from pathlib import Path
from merge import merge


class MergeTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.data=[]

    def event(self,player,kind,session=None,params=None,version="0.25.0",scope="internal"):
        i=len(self.data)
        event=dict(eventId=str(i),playerId=player,type=kind,time=f"2026-01-01T00:00:{i:02d}Z",
                   pageId=player,scope=scope,gameVersion=version,sessionId=session,params=params or {})
        if session:event.update(levelId="test-fixture",levelVersion=1)
        self.data.append(event)

    def save(self,name,items):
        path=self.root/name
        if path.suffix==".csv":
            keys=sorted(set().union(*(r.keys() for r in items)))
            with path.open("w",encoding="utf-8-sig",newline="") as out:
                w=csv.DictWriter(out,fieldnames=keys);w.writeheader()
                w.writerows({**e,"params":json.dumps(e["params"])} for e in items)
        else:path.write_text(json.dumps({"format":"animal-catcher-local-events","events":items}),encoding="utf-8")
        return path

    def test_denominators_sessions_and_overlap(self):
        for p in ["a","b","c"]:self.event(p,"game_launch")
        for i in range(1,6):self.event("a","tutorial_complete",params={"lesson":f"T0{i}"})
        self.event("a","level_enter","1")
        self.event("a","challenge_settled","1",{"result":"lost","elapsedMs":500})
        self.event("a","level_enter","2")
        self.event("a","challenge_settled","2",{"result":"won","elapsedMs":1500})
        self.event("a","game_exit");self.event("b","level_enter","1")
        self.event("b","level_win","1")
        self.event("b","level_enter","2");self.event("c","game_launch",scope="preview")
        report=merge([self.save("one.json",self.data),self.save("two.csv",self.data[:3])])
        self.assertEqual((report["duplicates"],report["ignoredPreviewOrHistory"]),(3,1))
        cohort=report["cohorts"][0];row=cohort["levels"][0]
        self.assertEqual((cohort["players"],cohort["tutorialCompleted"],cohort["closedPageSessions"]),(3,1,1))
        self.assertEqual(cohort["meanGameMs"],12000)
        self.assertEqual((row["reachRate"],row["firstWinRate"],row["eventualWinRate"]),(0.666667,0.5,1))
        self.assertEqual((row["meanAttempts"],row["meanChallengeMs"],row["withoutRecordedOutcome"]),(2,1000,1))

    def test_conflicting_copies_are_rejected(self):
        self.event("a","game_launch")
        with self.assertRaisesRegex(ValueError,"conflicting"):
            merge([self.save("one.json",self.data),self.save("two.json",[{**self.data[0],"type":"game_exit"}])])

    def test_versions_scopes_and_unknown_legacy_level_versions(self):
        self.event("a","level_enter","1",version=None)
        self.data[-1]["levelVersion"]=None
        self.event("a","level_enter","2",version=None)
        self.event("a","game_launch",scope="official")
        self.event("a","game_launch")
        rows=merge([self.save("old.json",self.data)])["cohorts"]
        self.assertEqual(len(rows),3)
        self.assertEqual(len(next(x for x in rows if x["gameVersion"]=="legacy-unknown")["levels"]),2)

if __name__=="__main__":
    unittest.main(verbosity=2)
