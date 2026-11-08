// Offline addendum: preserve original reports and recheck their actual answer text.
import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {presentationChecks} from "./quality-fixtures.mjs";
const files=process.argv.slice(2);
assert(files.length>0&&files.length<=10,"Provide 1–10 report filenames from artifacts/ai-quality-tests.");
assert(files.every(file=>/^20\d{2}-\d{2}-\d{2}T[0-9.-]+Z\.json$/.test(file)),"Use generated report filenames, without directory paths.");
const directory=new URL("../artifacts/ai-quality-tests/",import.meta.url);
const review={reviewVersion:1,checkedAt:new Date().toISOString(),basis:"Original frozen scenario/source checks plus presentation checks on saved answer text; no inference calls.",reports:[]};
for(const file of files) {
  const original=JSON.parse(await readFile(new URL(file,directory),"utf8"));
  assert(original.syntheticOnly===true&&Array.isArray(original.cases),"Only fixed fictional quality reports can be reviewed.");
  const cases=original.cases.map(sample=>{
    if(!sample.answer) return {id:sample.id,rerank:sample.rerank,originalStatus:sample.status,status:sample.status};
    const checks={...sample.checks,...presentationChecks({text:sample.answer})};
    return {id:sample.id,rerank:sample.rerank,originalStatus:sample.status,status:Object.values(checks).every(Boolean)?sample.status:"quality_failed",checks};
  });
  review.reports.push({file,suiteVersion:original.suiteVersion,originalStatus:original.status,cases});
}
const samples=review.reports.flatMap(report=>report.cases);
review.summary={passed:samples.filter(item=>item.status==="passed").length,qualityFailed:samples.filter(item=>item.status==="quality_failed").length,unavailable:samples.filter(item=>item.status==="unavailable").length,appFailed:samples.filter(item=>item.status==="app_failed").length};
review.status=review.summary.unavailable||review.summary.appFailed?"incomplete":review.summary.qualityFailed?"quality_failed":"passed";
await mkdir(directory,{recursive:true});
const output=new URL("review-"+review.checkedAt.replaceAll(":","-")+".json",directory);
await writeFile(output,JSON.stringify(review,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(review.summary)); console.log("Saved offline review: "+fileURLToPath(output));
if(review.status!=="passed")process.exitCode=1;
