// Automatic sync scheduling: debounce rapid edits and keep a minimum gap between runs.
export function createSyncScheduler({run,now=()=>Date.now(),setTimer=(callback,delay)=>setTimeout(callback,delay),clearTimer=id=>clearTimeout(id),debounceMs=2000,minIntervalMs=30000}={}){
  let timer=null,timerDue=0,lastAttemptAt=-Infinity;
  function cancel(){
    if(timer!==null){clearTimer(timer);timer=null;}
    timerDue=0;
  }
  function schedule(delay=debounceMs){
    const due=Math.max(now()+Math.max(0,delay),lastAttemptAt+minIntervalMs);
    if(timer!==null){
      if(timerDue===due)return due;
      clearTimer(timer);timer=null;
    }
    timerDue=due;
    timer=setTimer(()=>{timer=null;timerDue=0;run();},Math.max(0,due-now()));
    return due;
  }
  function markAttempt(){lastAttemptAt=now();}
  function pending(){return timer!==null;}
  return {schedule,markAttempt,cancel,pending};
}
