import test from "node:test";
import assert from "node:assert/strict";
import {createSyncScheduler} from "../src/sync-scheduler.js";

function harness(options={}){
  let now=0,nextId=1;
  const timers=new Map(),runs=[];
  let scheduler;
  const advance=ms=>{
    now+=ms;
    for(;;){
      let next=null;
      for(const [id,timer] of timers)if(timer.at<=now&&(!next||timer.at<next.timer.at))next={id,timer};
      if(!next)break;
      timers.delete(next.id);next.timer.run();
    }
  };
  scheduler=createSyncScheduler({
    run:()=>{runs.push(now);scheduler.markAttempt();},
    now:()=>now,
    setTimer:(fn,delay)=>{const id=nextId++;timers.set(id,{at:now+delay,run:fn});return id;},
    clearTimer:id=>timers.delete(id),
    debounceMs:2000,
    minIntervalMs:30000,
    ...options,
  });
  return {scheduler,advance,runs,timers};
}

test("自动同步会合并短时间内的多次修改，并从上次同步起保持最小间隔",()=>{
  const {scheduler,advance,runs}=harness();
  assert.equal(scheduler.schedule(),2000);
  advance(1000);
  assert.equal(scheduler.schedule(),3000);
  advance(1999);
  assert.deepEqual(runs,[]);
  advance(1);
  assert.deepEqual(runs,[3000]);
  assert.equal(scheduler.schedule(),33000);
  advance(5000);
  assert.equal(scheduler.schedule(),33000);
  advance(24000);
  assert.equal(scheduler.schedule(),34000);
  advance(1999);
  assert.deepEqual(runs,[3000]);
  advance(1);
  assert.deepEqual(runs,[3000,34000]);
});

test("手动同步可以取消待执行定时并重置自动同步的最早时间",()=>{
  const {scheduler,advance,runs,timers}=harness();
  scheduler.markAttempt();
  assert.equal(scheduler.schedule(),30000);
  assert.equal(scheduler.pending(),true);
  scheduler.cancel();
  assert.equal(scheduler.pending(),false);
  assert.equal(timers.size,0);
  advance(30000);
  assert.deepEqual(runs,[]);
  advance(10000);
  assert.equal(scheduler.schedule(100),40100);
  advance(100);
  assert.deepEqual(runs,[40100]);
});

test("反复调用不会堆积定时器，重复的同一时间点只保留一个",()=>{
  const {scheduler,advance,runs,timers}=harness();
  scheduler.markAttempt();
  advance(30000);
  assert.equal(scheduler.schedule(),32000);
  for(let i=0;i<5;i++)assert.equal(scheduler.schedule(),32000);
  assert.equal(timers.size,1);
  advance(2000);
  assert.deepEqual(runs,[32000]);
  assert.equal(timers.size,0);
});
