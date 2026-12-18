import {webcrypto} from 'node:crypto';
import {untimedAssessmentNames} from './untimed-assessment-checks.mjs';
import vm from 'node:vm';
import {parse} from 'acorn';

const node=()=>({hidden:false,textContent:'',innerHTML:'',style:{},dataset:{},classList:{add(){},toggle(){}},setAttribute(){},focus(){},scrollIntoView(){}});
export function timedPracticeHarness(code,banks,{state,wall=1_790_000_000_000,commit}={}){
 const tree=parse(code,{ecmaVersion:'latest'}),script=tree.body.find(item=>item.expression?.callee?.type==='ArrowFunctionExpression');
 const statements=script.expression.callee.body.body;
 const snippet=item=>code.slice(item.start,item.end);
 function declaration(name){
  for(const item of statements){
   if(item.type==='FunctionDeclaration'&&item.id?.name===name)return snippet(item);
   const value=item.declarations?.find(decl=>decl.id.name===name);
   if(value)return 'var '+snippet(value)+';';
  }
  throw Error('Missing learner declaration '+name);
 }
 const listener=statements.find(item=>item.expression?.callee?.object?.name==='area'&&item.expression.arguments?.[0]?.value==='click');
 const rendering=statements.find(item=>item.expression?.left?.property?.name==='renderLearning');
 let steady=0,timer=0;
 const timers=new Map(),windowEvents={},documentEvents={},saved=[],messages=[];
 class TestDate extends Date{static now(){return wall;}}
 const nodes=new Map();
 const answerSelector='#answerForm',minutesSelector='#timedPracticeMinutes';
 const resultPanel='[data-timed-submit-panel]';
 const area={...node(),querySelector:()=>node()};
 const find=selector=>{
  if(!nodes.has(selector))nodes.set(selector,{...node(),hidden:selector===resultPanel,value:selector===minutesSelector?'30':''});
  return nodes.get(selector);
 };
 const document={addEventListener:(event,fn)=>documentEvents[event]=fn};
 const window={addEventListener:(event,fn)=>windowEvents[event]=fn,scrollTo(){},NafsMetrics:{record(){}}};
 const c=vm.createContext({
  Date:TestDate,performance:{now:()=>steady},crypto:webcrypto,Math,bank:null,learn:null,learningBaseline:null,
  area,document,window,$:find,$$:selector=>selector==='.answer-option'?Array.from({length:4},(_,i)=>({...node(),querySelector:()=>({value:i})})):[],
  ar:String,esc:String,numberSpan:String,icon:()=>'',gradeIds:['g3','g6','g9'],grades:{g3:'الثالث',g6:'السادس',g9:'الثالث المتوسط'},
  resources:[],letters:['أ','ب','ج','د'],subjectIcons:{},gradePicker:()=>'',subjectPicker:()=>'',bankError:false,
  practiceScreen:'setup',setupMode:'practice',practicePathExpanded:false,coachId:null,lastResult:null,view:'practice',
  setTimeout(fn){timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id),
  go(next){c.view=next;c.renderLearning();},updateSidebar(){},home(){},toast:message=>messages.push(message),
  learningStore:{write:operation=>{saved.push(structuredClone(operation.local));return commit?.(operation,c)??Promise.resolve(true);}},
 });
 const names=['initial','labels','subjectNames','copyLearning','balancedStudentAssessment','mergeBanks','questionById','safeText','validateLearning','historyFor','latest','gradeQuestions','available','wrongQuestions','groupStats','selectQuestions','reserveExposure','reserveAssistance','save','start','startTargeted','firstUnanswered','record','finish','answerKey','sessionKey','mergeRows','mergeLearning','isAssessment','roundLabel','optionOrder','renderQuestion','selectPath','titleBlock','sessionBanner','practicePathPicker','practiceSetup','requestMode','practiceConfirmation','openSetup','resumeRound','renderResult','sessionGroups','resultFollowup','questionCount'];
 if(statements.some(item=>item.id?.name==='observeTimedPractice'))names.push('timedPracticeMinutes','timedPracticeClock','timedPracticeTimer','timedDeadline','normalizeTimedPractice','timedPracticeNow','timedRoundIsVisible','settleTimedPractice','timedPracticeText','observeTimedPractice','renderTimedPracticeSetup','openTimedPractice','showTimedPracticeSubmission','timedPracticeResultNote');
 if(statements.some(item=>item.id?.name==='reviewedOptionNotes'))names.push('reviewedOptionEvidence','reviewedOptionNotes');
 names.push(...untimedAssessmentNames(code));
 if(statements.some(item=>item.id?.name==='normalizeSectionedPractice')){
  const sectionedVariables=statements.flatMap(item=>(item.declarations||[]).map(decl=>decl.id.name).filter(name=>name?.startsWith('sectioned')));
  names.push(...sectionedVariables,...statements.filter(item=>item.type==='FunctionDeclaration'&&/(?:Sectioned|sectioned)/.test(item.id.name)).map(item=>item.id.name));
 }
 const observers=statements.filter(item=>item.expression?.callee?.property?.name==='addEventListener'&&snippet(item).includes('observeTimedPractice('));
 vm.runInContext([...names.map(declaration),...observers.map(snippet),snippet(rendering)].join('\n'),c);
 c.renderLearning=window.renderLearning;
 c.bank=c.mergeBanks(...banks);
 c.learn=state?c.validateLearning(state):c.initial();
 c.learningBaseline=structuredClone(c.learn);
 const click=vm.runInContext('('+snippet(listener.expression.arguments[1])+')',c);
 return {
  c,area,find,saved,messages,windowEvents,documentEvents,
  advance(ms,{wallDelta=ms}={}){wall+=wallDelta;steady+=ms;},
  tickTimers(){for(const [id,fn] of [...timers]){if(timers.delete(id))fn();}},
  async action(action){await this.control('button[data-do]',{do:action});},
  async control(selector,dataset){await click({target:{closest:()=>({dataset,closest:()=>area,matches:s=>s===selector})}});},
  choose(choice){find(answerSelector).onchange({target:{value:String(choice)}});},
  reset(grade='g3',subject='math'){c.learn={...c.initial(),grade,subject};c.learningBaseline=structuredClone(c.learn);c.practiceScreen='setup';nodes.clear();saved.length=0;},
 };
}

