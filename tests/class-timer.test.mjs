import {test} from "node:test";
import assert from "node:assert/strict";
import {countdownFinished,defaultClassTimer,timerSeconds,updateClassTimer} from "../public/class-timer-state.mjs";

test("a countdown completes at zero and resets for another activity",()=>{
  const configured=updateClassTimer(defaultClassTimer(),{action:"configure",minutes:.1},0);
  const started=updateClassTimer(configured,{action:"start"},1000);
  assert.equal(timerSeconds(started,6999),1);
  assert.equal(countdownFinished(started,6999),false);
  assert.equal(timerSeconds(started,7000),0);
  assert.equal(countdownFinished(started,7000),true);
  const restarted=updateClassTimer(started,{action:"start"},8000);
  assert.equal(timerSeconds(restarted,8000),6);
  assert.equal(countdownFinished(restarted,8000),false);
  const reset=updateClassTimer(started,{action:"reset"},9000);
  assert.equal(countdownFinished(reset,9000),false);
});

test("pausing stops completion and a stopwatch never finishes",()=>{
  const configured=updateClassTimer(defaultClassTimer(),{action:"configure",minutes:.1},0);
  const started=updateClassTimer(configured,{action:"start"},1000);
  const paused=updateClassTimer(started,{action:"pause"},3000);
  assert.equal(timerSeconds(paused,8000),4);
  assert.equal(countdownFinished(paused,8000),false);
  const stopwatch=updateClassTimer(started,{action:"configure",mode:"Stopwatch"},3000);
  const running=updateClassTimer(stopwatch,{action:"start"},4000);
  assert.equal(timerSeconds(running,15000),11);
  assert.equal(countdownFinished(running,15000),false);
});
