'use strict';
window.NafsClassroomGame={mount({host,data,api,current,message}){
 if(!host||!data.gameAvailable)return;
 host.innerHTML='<section class="panel guided-game"><span class="eyebrow">تدريب موجه قبل التطبيق</span><h2>تحدي المهارات</h2><p>جرّب البطاقات وافهم تفسير الإجابة، ثم أكمل أسئلة التكليف. هذا التدريب لا يغيّر درجتك الأصلية، وستظهر إجابات تكليف الدعم باعتبارها بمساعدة بعد فتحه.</p><button type="button" class="primary" data-start-guided>ابدأ تحدي البطاقات</button><p role="status" data-game-status></p><div data-game-host></div></section>';
 const status=host.querySelector('[data-game-status]'),button=host.querySelector('[data-start-guided]');
 if(data.gameCompleted)status.textContent='أكملت هذا التدريب سابقًا. يمكنك مراجعته، ثم إكمال أسئلة التكليف.';
 let completed=false;
 const sync=async()=>{if(completed)return;try{await api('/student/game/complete',{method:'POST',data:{},student:true});if(!current()||!host.isConnected)return;completed=true;data.gameCompleted=true;status.textContent='حُفظ إكمال تحدي البطاقات. أكمل أسئلة التكليف أدناه، ثم سلّم إجاباتك.';}catch(e){if(!current()||!host.isConnected)return;status.textContent=e.message;const retry=document.createElement('button');retry.type='button';retry.textContent='إعادة حفظ إكمال التدريب';retry.onclick=()=>{retry.remove();sync();};status.append(retry);}};
 button.onclick=async()=>{button.disabled=true;status.textContent='جارٍ تجهيز بطاقات التدريب…';try{const result=await api('/student/game/start',{method:'POST',data:{},student:true});if(!current()||!host.isConnected)return;data.gameOpened=true;status.textContent='هذا تدريب موجه؛ لا تُضاف نتيجته إلى درجة الاختبار الأصلي.';button.hidden=true;window.NafsRemediation.mountGame(host.querySelector('[data-game-host]'),{questions:result.questions,onComplete:sync});}catch(e){if(current()&&host.isConnected){status.textContent=e.message;button.disabled=false;}}};
}};
