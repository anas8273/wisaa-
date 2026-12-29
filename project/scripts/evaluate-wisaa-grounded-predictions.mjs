import fs from 'node:fs/promises';
import path from 'node:path';
import {evaluateHeldOutPredictions,hash} from './curriculum-dataset-tools.mjs';
const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
if(!args.gold||!args.predictions||!args.out)throw Error('Use --gold held-out-evaluation.jsonl --predictions predictions.jsonl --out report.json [--sources registry-export.json] [--baseline baseline-predictions.jsonl]');
const inputs=[];async function read(filename,jsonl){const text=await fs.readFile(filename,'utf8');inputs.push({file:path.resolve(filename),sha256:hash(text)});return jsonl?text.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)):JSON.parse(text);}
const gold=await read(args.gold,true),predictions=await read(args.predictions,true),rawSources=args.sources?await read(args.sources,false):[],sources=Array.isArray(rawSources)?rawSources:rawSources.sources;
const report=evaluateHeldOutPredictions({gold,predictions,sources});
if(args.baseline){const baseline=evaluateHeldOutPredictions({gold,predictions:await read(args.baseline,true),sources});report.baseline=baseline;report.answerAccuracyDelta=report.answerAccuracy!==null&&baseline.answerAccuracy!==null?report.answerAccuracy-baseline.answerAccuracy:null;report.quotationRateDelta=report.quotationRate!==null&&baseline.quotationRate!==null?report.quotationRate-baseline.quotationRate:null;}
report.inputs=inputs;await fs.mkdir(path.dirname(path.resolve(args.out)),{recursive:true});await fs.writeFile(args.out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({out:path.resolve(args.out),status:report.status,gold:report.goldCount,answerAccuracy:report.answerAccuracy,quotationRate:report.quotationRate}));
